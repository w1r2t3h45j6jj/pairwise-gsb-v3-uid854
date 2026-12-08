"""SQLite persistence layer for 拾页.

The schema is intentionally small and relational:

* excerpts       – one row per reading excerpt (soft deletion via deleted_at)
* tags           – case-insensitive unique tag names (name_key is casefolded)
* excerpt_tags   – many-to-many join table with a composite primary key
"""

from __future__ import annotations

import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable


class LibraryError(Exception):
    """Base error carrying an HTTP status and a stable machine-readable code."""

    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, field: str | None = None):
        super().__init__(message)
        self.message = message
        self.field = field


class ValidationError(LibraryError):
    status_code = 400
    code = "validation_error"


class NotFoundError(LibraryError):
    status_code = 404
    code = "not_found"


class ConflictError(LibraryError):
    status_code = 409
    code = "conflict"


SCHEMA = """
CREATE TABLE IF NOT EXISTS excerpts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    content     TEXT NOT NULL,
    source      TEXT NOT NULL,
    author      TEXT NOT NULL DEFAULT '',
    location    TEXT NOT NULL DEFAULT '',
    thoughts    TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    deleted_at  TEXT
);

CREATE TABLE IF NOT EXISTS tags (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    name_key    TEXT NOT NULL UNIQUE,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS excerpt_tags (
    excerpt_id  INTEGER NOT NULL REFERENCES excerpts(id) ON DELETE CASCADE,
    tag_id      INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (excerpt_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_excerpts_active_created
    ON excerpts (deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_excerpts_deleted
    ON excerpts (deleted_at DESC);
CREATE INDEX IF NOT EXISTS idx_excerpt_tags_tag
    ON excerpt_tags (tag_id);
"""

MAX_TAGS_PER_EXCERPT = 20
MAX_TAG_LENGTH = 40


def utc_now() -> str:
    """Return a sortable, second-precision UTC timestamp."""

    return (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def _collapse_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _tag_key(name: str) -> str:
    return name.casefold()


def _escape_like(value: str) -> str:
    # '!' is used as the ESCAPE character so a literal % or _ can be searched.
    return value.replace("!", "!!").replace("%", "!%").replace("_", "!_")


class Library:
    """A thin, transaction-safe data access layer over a local SQLite file."""

    def __init__(self, path: str | Path):
        raw_path = str(path)
        if raw_path == ":memory:":
            self.path = raw_path
        else:
            resolved = Path(raw_path).expanduser().resolve()
            resolved.parent.mkdir(parents=True, exist_ok=True)
            self.path = str(resolved)
        self._initialise()

    # ------------------------------------------------------------------ setup

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.path, timeout=15)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 5000")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def _initialise(self) -> None:
        with self._connect() as connection:
            if self.path != ":memory:":
                connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(SCHEMA)

    # --------------------------------------------------------------- excerpts

    def list_excerpts(
        self,
        search: str = "",
        tag_id: int | None = None,
        source: str = "",
    ) -> list[dict[str, Any]]:
        where = ["e.deleted_at IS NULL"]
        params: list[Any] = []

        search = (search or "").strip()
        if search:
            pattern = f"%{_escape_like(search)}%"
            where.append(
                "(e.content LIKE ? ESCAPE '!' "
                "OR e.source LIKE ? ESCAPE '!' "
                "OR e.thoughts LIKE ? ESCAPE '!')"
            )
            params.extend([pattern, pattern, pattern])

        if tag_id is not None:
            where.append(
                "EXISTS ("
                "SELECT 1 FROM excerpt_tags et "
                "WHERE et.excerpt_id = e.id AND et.tag_id = ?"
                ")"
            )
            params.append(tag_id)

        source = (source or "").strip()
        if source:
            where.append("e.source = ? COLLATE NOCASE")
            params.append(source)

        sql = (
            "SELECT e.* FROM excerpts e "
            f"WHERE {' AND '.join(where)} "
            "ORDER BY e.created_at DESC, e.id DESC"
        )
        with self._connect() as connection:
            rows = connection.execute(sql, params).fetchall()
            return self._rows_to_excerpts(connection, rows)

    def get_excerpt(self, excerpt_id: int, include_deleted: bool = False):
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            if row is None:
                return None
            if row["deleted_at"] is not None and not include_deleted:
                return None
            return self._row_to_excerpt(connection, row)

    def create_excerpt(self, payload: dict[str, Any]) -> dict[str, Any]:
        content, source, author, location, thoughts, tags = self._validate_excerpt(
            payload
        )
        now = utc_now()
        with self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO excerpts
                    (content, source, author, location, thoughts,
                     created_at, updated_at, deleted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                """,
                (content, source, author, location, thoughts, now, now),
            )
            excerpt_id = int(cursor.lastrowid)
            self._sync_tags(connection, excerpt_id, tags, now)
            row = connection.execute(
                "SELECT * FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            return self._row_to_excerpt(connection, row)

    def update_excerpt(
        self, excerpt_id: int, payload: dict[str, Any]
    ) -> dict[str, Any]:
        content, source, author, location, thoughts, tags = self._validate_excerpt(
            payload
        )
        now = utc_now()
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM excerpts WHERE id = ? AND deleted_at IS NULL",
                (excerpt_id,),
            ).fetchone()
            if existing is None:
                raise NotFoundError("摘录不存在，或已被删除。")

            connection.execute(
                """
                UPDATE excerpts
                   SET content = ?, source = ?, author = ?, location = ?,
                       thoughts = ?, updated_at = ?
                 WHERE id = ?
                """,
                (content, source, author, location, thoughts, now, excerpt_id),
            )
            self._sync_tags(connection, excerpt_id, tags, now)
            row = connection.execute(
                "SELECT * FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            return self._row_to_excerpt(connection, row)

    def soft_delete(self, excerpt_id: int) -> dict[str, Any]:
        now = utc_now()
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError("摘录不存在。")
            if row["deleted_at"] is not None:
                raise ConflictError("这条摘录已经在回收站中了。")
            connection.execute(
                "UPDATE excerpts SET deleted_at = ?, updated_at = ? WHERE id = ?",
                (now, now, excerpt_id),
            )
        return {"id": excerpt_id, "deletedAt": now}

    def restore_excerpt(self, excerpt_id: int) -> dict[str, Any]:
        now = utc_now()
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError("摘录不存在。")
            if row["deleted_at"] is None:
                raise ConflictError("这条摘录并没有被删除。")
            connection.execute(
                "UPDATE excerpts SET deleted_at = NULL, updated_at = ? WHERE id = ?",
                (now, excerpt_id),
            )
            restored = connection.execute(
                "SELECT * FROM excerpts WHERE id = ?", (excerpt_id,)
            ).fetchone()
            return self._row_to_excerpt(connection, restored)

    def list_trash(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT e.* FROM excerpts e
                 WHERE e.deleted_at IS NOT NULL
                 ORDER BY e.deleted_at DESC, e.id DESC
                """
            ).fetchall()
            return self._rows_to_excerpts(connection, rows)

    # ------------------------------------------------------------------- tags

    def list_tags(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT t.id, t.name, COUNT(DISTINCT e.id) AS usage_count
                  FROM tags t
                  JOIN excerpt_tags et ON et.tag_id = t.id
                  JOIN excerpts e
                    ON e.id = et.excerpt_id AND e.deleted_at IS NULL
                 GROUP BY t.id, t.name
                 ORDER BY usage_count DESC, t.name COLLATE NOCASE ASC, t.id ASC
                """
            ).fetchall()
            return [
                {
                    "id": int(row["id"]),
                    "name": row["name"],
                    "usageCount": int(row["usage_count"]),
                }
                for row in rows
            ]

    def rename_tag(self, tag_id: int, value: Any) -> dict[str, Any]:
        name = self._clean_tag_name(value)
        key = _tag_key(name)
        with self._connect() as connection:
            current = connection.execute(
                "SELECT * FROM tags WHERE id = ?", (tag_id,)
            ).fetchone()
            if current is None:
                raise NotFoundError("标签不存在。")

            conflict = connection.execute(
                "SELECT id, name FROM tags WHERE name_key = ? AND id <> ?",
                (key, tag_id),
            ).fetchone()
            if conflict is not None:
                raise ConflictError(
                    f"已存在标签「{conflict['name']}」，如需整理请使用合并功能。"
                )

            try:
                connection.execute(
                    "UPDATE tags SET name = ?, name_key = ? WHERE id = ?",
                    (name, key, tag_id),
                )
            except sqlite3.IntegrityError as error:
                raise ConflictError("标签名称已存在，请换一个名称。") from error

            return self._tag_with_count(connection, tag_id)

    def merge_tags(self, source_id: int, target_id: int) -> dict[str, Any]:
        if source_id == target_id:
            raise ValidationError("不能把标签合并到它自己。", "targetId")
        with self._connect() as connection:
            source = connection.execute(
                "SELECT * FROM tags WHERE id = ?", (source_id,)
            ).fetchone()
            target = connection.execute(
                "SELECT * FROM tags WHERE id = ?", (target_id,)
            ).fetchone()
            if source is None:
                raise NotFoundError("要合并的标签不存在。")
            if target is None:
                raise NotFoundError("目标标签不存在。")

            # The INSERT OR IGNORE + composite primary key makes the migration
            # idempotent: excerpts already linked to the target are untouched.
            connection.execute(
                """
                INSERT OR IGNORE INTO excerpt_tags (excerpt_id, tag_id)
                SELECT excerpt_id, ? FROM excerpt_tags WHERE tag_id = ?
                """,
                (target_id, source_id),
            )
            connection.execute(
                "DELETE FROM excerpt_tags WHERE tag_id = ?", (source_id,)
            )
            connection.execute("DELETE FROM tags WHERE id = ?", (source_id,))
            return self._tag_with_count(connection, target_id)

    def list_sources(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT source, COUNT(*) AS usage_count
                  FROM excerpts
                 WHERE deleted_at IS NULL
                 GROUP BY source
                 ORDER BY usage_count DESC, source COLLATE NOCASE ASC
                """
            ).fetchall()
            return [
                {"name": row["source"], "usageCount": int(row["usage_count"])}
                for row in rows
            ]

    # ------------------------------------------------------------------ stats

    def stats(self) -> dict[str, Any]:
        cutoff = (
            datetime.now(timezone.utc) - timedelta(days=7)
        ).replace(microsecond=0).isoformat().replace("+00:00", "Z")

        with self._connect() as connection:
            total = int(
                connection.execute(
                    "SELECT COUNT(*) FROM excerpts WHERE deleted_at IS NULL"
                ).fetchone()[0]
            )
            sources = int(
                connection.execute(
                    """
                    SELECT COUNT(DISTINCT source) FROM excerpts
                     WHERE deleted_at IS NULL
                    """
                ).fetchone()[0]
            )
            tag_count = int(
                connection.execute(
                    """
                    SELECT COUNT(DISTINCT et.tag_id)
                      FROM excerpt_tags et
                      JOIN excerpts e
                        ON e.id = et.excerpt_id AND e.deleted_at IS NULL
                    """
                ).fetchone()[0]
            )
            recent = int(
                connection.execute(
                    """
                    SELECT COUNT(*) FROM excerpts
                     WHERE deleted_at IS NULL AND created_at >= ?
                    """,
                    (cutoff,),
                ).fetchone()[0]
            )
            top_rows = connection.execute(
                """
                SELECT t.id, t.name, COUNT(DISTINCT e.id) AS usage_count
                  FROM tags t
                  JOIN excerpt_tags et ON et.tag_id = t.id
                  JOIN excerpts e
                    ON e.id = et.excerpt_id AND e.deleted_at IS NULL
                 GROUP BY t.id, t.name
                 ORDER BY usage_count DESC, t.name COLLATE NOCASE ASC, t.id ASC
                 LIMIT 3
                """
            ).fetchall()

        return {
            "total": total,
            "sources": sources,
            "tags": tag_count,
            "recent7": recent,
            "topTags": [
                {
                    "id": int(row["id"]),
                    "name": row["name"],
                    "usageCount": int(row["usage_count"]),
                }
                for row in top_rows
            ],
        }

    # --------------------------------------------------------------- helpers

    def _validate_excerpt(
        self, payload: dict[str, Any]
    ) -> tuple[str, str, str, str, str, list[str]]:
        if not isinstance(payload, dict):
            raise ValidationError("请求内容格式不正确。")

        content = self._clean_text(
            payload, "content", "摘录正文", required=True, max_length=100_000
        )
        source = self._clean_text(
            payload,
            "source",
            "资料来源",
            required=True,
            max_length=200,
            single_line=True,
        )
        author = self._clean_text(
            payload, "author", "作者", max_length=100, single_line=True
        )
        location = self._clean_text(
            payload, "location", "阅读位置", max_length=100, single_line=True
        )
        thoughts = self._clean_text(
            payload, "thoughts", "阅读感想", max_length=20_000
        )
        tags = self._parse_tags(payload.get("tags"))
        return content, source, author, location, thoughts, tags

    @staticmethod
    def _clean_text(
        payload: dict[str, Any],
        key: str,
        label: str,
        *,
        required: bool = False,
        max_length: int = 10_000,
        single_line: bool = False,
    ) -> str:
        raw = payload.get(key, "")
        if raw is None:
            raw = ""
        if not isinstance(raw, str):
            raise ValidationError(f"{label}格式不正确。", key)
        value = raw.strip()
        if single_line:
            value = _collapse_whitespace(value)
        if required and not value:
            raise ValidationError(f"请填写{label}。", key)
        if len(value) > max_length:
            raise ValidationError(f"{label}不能超过 {max_length} 个字符。", key)
        return value

    @staticmethod
    def _clean_tag_name(value: Any) -> str:
        if not isinstance(value, str):
            raise ValidationError("标签名称格式不正确。", "name")
        name = _collapse_whitespace(value)
        if not name:
            raise ValidationError("标签名称不能为空。", "name")
        if len(name) > MAX_TAG_LENGTH:
            raise ValidationError(
                f"标签名称不能超过 {MAX_TAG_LENGTH} 个字符。", "name"
            )
        if "," in name or "，" in name:
            raise ValidationError("标签名称不能包含逗号。", "name")
        return name

    def _parse_tags(self, raw: Any) -> list[str]:
        if raw is None:
            return []
        if isinstance(raw, str):
            chunks: Iterable[Any] = [raw]
        elif isinstance(raw, (list, tuple)):
            chunks = raw
        else:
            raise ValidationError("标签格式不正确。", "tags")

        tags: list[str] = []
        seen: set[str] = set()
        for chunk in chunks:
            if chunk is None:
                continue
            if not isinstance(chunk, str):
                raise ValidationError("标签格式不正确。", "tags")
            for piece in re.split(r"[,，]", chunk):
                name = _collapse_whitespace(piece)
                if not name:
                    continue
                if len(name) > MAX_TAG_LENGTH:
                    raise ValidationError(
                        f"单个标签不能超过 {MAX_TAG_LENGTH} 个字符。", "tags"
                    )
                key = _tag_key(name)
                if key not in seen:
                    seen.add(key)
                    tags.append(name)
        if len(tags) > MAX_TAGS_PER_EXCERPT:
            raise ValidationError(
                f"每条摘录最多添加 {MAX_TAGS_PER_EXCERPT} 个标签。", "tags"
            )
        return tags

    def _sync_tags(
        self,
        connection: sqlite3.Connection,
        excerpt_id: int,
        tags: list[str],
        now: str,
    ) -> None:
        connection.execute(
            "DELETE FROM excerpt_tags WHERE excerpt_id = ?", (excerpt_id,)
        )
        for name in tags:
            key = _tag_key(name)
            connection.execute(
                """
                INSERT INTO tags (name, name_key, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(name_key) DO NOTHING
                """,
                (name, key, now),
            )
            tag = connection.execute(
                "SELECT id FROM tags WHERE name_key = ?", (key,)
            ).fetchone()
            if tag is not None:
                connection.execute(
                    "INSERT OR IGNORE INTO excerpt_tags (excerpt_id, tag_id) "
                    "VALUES (?, ?)",
                    (excerpt_id, tag["id"]),
                )

    def _tag_with_count(
        self, connection: sqlite3.Connection, tag_id: int
    ) -> dict[str, Any]:
        row = connection.execute(
            """
            SELECT t.id, t.name, COUNT(DISTINCT e.id) AS usage_count
              FROM tags t
              LEFT JOIN excerpt_tags et ON et.tag_id = t.id
              LEFT JOIN excerpts e
                ON e.id = et.excerpt_id AND e.deleted_at IS NULL
             WHERE t.id = ?
             GROUP BY t.id, t.name
            """,
            (tag_id,),
        ).fetchone()
        if row is None:
            raise NotFoundError("标签不存在。")
        return {
            "id": int(row["id"]),
            "name": row["name"],
            "usageCount": int(row["usage_count"]),
        }

    def _tags_for_ids(
        self, connection: sqlite3.Connection, ids: list[int]
    ) -> dict[int, list[dict[str, Any]]]:
        if not ids:
            return {}
        placeholders = ",".join("?" for _ in ids)
        rows = connection.execute(
            f"""
            SELECT et.excerpt_id, t.id, t.name
              FROM excerpt_tags et
              JOIN tags t ON t.id = et.tag_id
             WHERE et.excerpt_id IN ({placeholders})
             ORDER BY t.name COLLATE NOCASE ASC, t.id ASC
            """,
            ids,
        ).fetchall()
        grouped: dict[int, list[dict[str, Any]]] = {excerpt_id: [] for excerpt_id in ids}
        for row in rows:
            grouped[int(row["excerpt_id"])].append(
                {"id": int(row["id"]), "name": row["name"]}
            )
        return grouped

    def _row_to_excerpt(
        self, connection: sqlite3.Connection, row: sqlite3.Row
    ) -> dict[str, Any]:
        tags = self._tags_for_ids(connection, [int(row["id"])])
        return {
            "id": int(row["id"]),
            "content": row["content"],
            "source": row["source"],
            "author": row["author"],
            "location": row["location"],
            "thoughts": row["thoughts"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
            "deletedAt": row["deleted_at"],
            "tags": tags[int(row["id"])],
        }

    def _rows_to_excerpts(
        self, connection: sqlite3.Connection, rows: Iterable[sqlite3.Row]
    ) -> list[dict[str, Any]]:
        rows = list(rows)
        ids = [int(row["id"]) for row in rows]
        tag_map = self._tags_for_ids(connection, ids)
        return [
            {
                "id": int(row["id"]),
                "content": row["content"],
                "source": row["source"],
                "author": row["author"],
                "location": row["location"],
                "thoughts": row["thoughts"],
                "createdAt": row["created_at"],
                "updatedAt": row["updated_at"],
                "deletedAt": row["deleted_at"],
                "tags": tag_map[int(row["id"])],
            }
            for row in rows
        ]
