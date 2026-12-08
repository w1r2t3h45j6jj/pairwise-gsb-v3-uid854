#!/usr/bin/env python3
"""拾页 · 本地阅读摘录管理应用。

仅依赖 Python 标准库。启动后访问 http://127.0.0.1:8000 即可使用。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
import traceback
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, unquote, urlsplit

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DEFAULT_DB_PATH = Path(os.environ.get("READING_DB_PATH", BASE_DIR / "data" / "reading.db"))
MAX_REQUEST_BYTES = 2 * 1024 * 1024

SCHEMA = """
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS excerpts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    body        TEXT NOT NULL,
    source      TEXT NOT NULL,
    author      TEXT NOT NULL DEFAULT '',
    location    TEXT NOT NULL DEFAULT '',
    reflection  TEXT NOT NULL DEFAULT '',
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
    ON excerpts(deleted_at, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_excerpt_tags_tag
    ON excerpt_tags(tag_id, excerpt_id);
"""

STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
}


class ApiError(Exception):
    """A user-facing API error."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def local_now_label() -> str:
    return datetime.now().astimezone().strftime("%Y-%m-%d %H:%M")


def display_time(value: str | None) -> str:
    if not value:
        return ""
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone().strftime("%Y-%m-%d %H:%M")
    except (ValueError, TypeError):
        return value


@contextmanager
def get_db(db_path: Path) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(db_path), timeout=8)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 8000")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path) -> None:
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with get_db(db_path) as conn:
        conn.executescript(SCHEMA)


def normalize_tags(raw: Any) -> list[str]:
    """Parse comma-separated tags and remove case-insensitive duplicates."""
    if raw is None or raw == "":
        return []
    if isinstance(raw, str):
        pieces = re.split(r"[,，]", raw)
    elif isinstance(raw, list):
        pieces = raw
    else:
        raise ApiError(400, "标签格式不正确。")

    tags: list[str] = []
    seen: set[str] = set()
    for piece in pieces:
        if not isinstance(piece, str):
            raise ApiError(400, "标签格式不正确。")
        name = piece.strip()
        if not name:
            continue
        if len(name) > 80:
            raise ApiError(400, "单个标签不能超过 80 个字符。")
        key = name.casefold()
        if key not in seen:
            seen.add(key)
            tags.append(name)
    if len(tags) > 50:
        raise ApiError(400, "一条摘录最多添加 50 个标签。")
    return tags


def validate_excerpt(payload: Any) -> tuple[dict[str, str], list[str]]:
    if not isinstance(payload, dict):
        raise ApiError(400, "请求内容格式不正确。")

    def text_field(name: str, label: str, *, required: bool = False, limit: int = 100_000) -> str:
        value = payload.get(name, "")
        if value is None:
            value = ""
        if not isinstance(value, str):
            raise ApiError(400, f"{label}格式不正确。")
        value = value.replace("\r\n", "\n").replace("\r", "\n").strip()
        if required and not value:
            raise ApiError(400, f"请填写{label}。")
        if len(value) > limit:
            raise ApiError(400, f"{label}内容过长（最多 {limit} 个字符）。")
        return value

    fields = {
        "body": text_field("body", "摘录正文", required=True, limit=200_000),
        "source": text_field("source", "资料来源", required=True, limit=500),
        "author": text_field("author", "作者信息", limit=300),
        "location": text_field("location", "阅读位置", limit=300),
        "reflection": text_field("reflection", "阅读感想", limit=100_000),
    }
    return fields, normalize_tags(payload.get("tags", ""))


def get_or_create_tag(conn: sqlite3.Connection, name: str, now: str) -> int:
    key = name.casefold()
    row = conn.execute("SELECT id FROM tags WHERE name_key = ?", (key,)).fetchone()
    if row:
        return int(row["id"])
    conn.execute(
        "INSERT OR IGNORE INTO tags (name, name_key, created_at) VALUES (?, ?, ?)",
        (name, key, now),
    )
    row = conn.execute("SELECT id FROM tags WHERE name_key = ?", (key,)).fetchone()
    if not row:  # pragma: no cover - only possible under severe database corruption
        raise ApiError(500, "标签保存失败。")
    return int(row["id"])


def set_excerpt_tags(conn: sqlite3.Connection, excerpt_id: int, tag_names: list[str], now: str) -> None:
    conn.execute("DELETE FROM excerpt_tags WHERE excerpt_id = ?", (excerpt_id,))
    tag_ids: list[int] = []
    seen: set[int] = set()
    for name in tag_names:
        tag_id = get_or_create_tag(conn, name, now)
        if tag_id not in seen:
            seen.add(tag_id)
            tag_ids.append(tag_id)
    for tag_id in tag_ids:
        conn.execute(
            "INSERT OR IGNORE INTO excerpt_tags (excerpt_id, tag_id) VALUES (?, ?)",
            (excerpt_id, tag_id),
        )


def tags_for_excerpts(conn: sqlite3.Connection, excerpt_ids: list[int]) -> dict[int, list[dict[str, Any]]]:
    if not excerpt_ids:
        return {}
    result: dict[int, list[dict[str, Any]]] = {excerpt_id: [] for excerpt_id in excerpt_ids}
    # Chunk the lookups so large personal libraries never hit SQLite's variable limit.
    for start in range(0, len(excerpt_ids), 500):
        chunk = excerpt_ids[start:start + 500]
        placeholders = ",".join("?" for _ in chunk)
        rows = conn.execute(
            f"""
            SELECT et.excerpt_id, t.id, t.name
            FROM excerpt_tags et
            JOIN tags t ON t.id = et.tag_id
            WHERE et.excerpt_id IN ({placeholders})
            ORDER BY t.name_key ASC, t.id ASC
            """,
            chunk,
        ).fetchall()
        for row in rows:
            result[int(row["excerpt_id"])].append({"id": int(row["id"]), "name": row["name"]})
    return result


def serialize_excerpt(row: sqlite3.Row, tags: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "body": row["body"],
        "source": row["source"],
        "author": row["author"],
        "location": row["location"],
        "reflection": row["reflection"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "deleted_at": row["deleted_at"],
        "tags": tags,
    }


def serialize_rows(conn: sqlite3.Connection, rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    ids = [int(row["id"]) for row in rows]
    tag_map = tags_for_excerpts(conn, ids)
    return [serialize_excerpt(row, tag_map.get(int(row["id"]), [])) for row in rows]


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_excerpts(conn: sqlite3.Connection, query: str = "", tag_id: int | None = None) -> list[dict[str, Any]]:
    where = ["e.deleted_at IS NULL"]
    params: list[Any] = []
    query = query.strip()
    if query:
        needle = f"%{escape_like(query)}%"
        where.append(
            "(e.body LIKE ? ESCAPE '\\' OR e.source LIKE ? ESCAPE '\\' OR e.reflection LIKE ? ESCAPE '\\')"
        )
        params.extend([needle, needle, needle])
    if tag_id is not None:
        where.append("EXISTS (SELECT 1 FROM excerpt_tags et WHERE et.excerpt_id = e.id AND et.tag_id = ?)")
        params.append(tag_id)
    rows = conn.execute(
        f"""
        SELECT e.* FROM excerpts e
        WHERE {' AND '.join(where)}
        ORDER BY e.created_at DESC, e.id DESC
        """,
        params,
    ).fetchall()
    return serialize_rows(conn, rows)


def list_trash(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT e.* FROM excerpts e
        WHERE e.deleted_at IS NOT NULL
        ORDER BY e.deleted_at DESC, e.id DESC
        """
    ).fetchall()
    return serialize_rows(conn, rows)


def list_tags(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT t.id, t.name, COUNT(DISTINCT et.excerpt_id) AS usage_count
        FROM tags t
        JOIN excerpt_tags et ON et.tag_id = t.id
        JOIN excerpts e ON e.id = et.excerpt_id AND e.deleted_at IS NULL
        GROUP BY t.id, t.name
        HAVING COUNT(DISTINCT et.excerpt_id) > 0
        ORDER BY usage_count DESC, t.name_key ASC
        """
    ).fetchall()
    return [{"id": int(row["id"]), "name": row["name"], "count": int(row["usage_count"])} for row in rows]


def get_stats(conn: sqlite3.Connection) -> dict[str, Any]:
    total = int(conn.execute("SELECT COUNT(*) FROM excerpts WHERE deleted_at IS NULL").fetchone()[0])
    sources = int(
        conn.execute("SELECT COUNT(DISTINCT source) FROM excerpts WHERE deleted_at IS NULL").fetchone()[0]
    )
    tag_count = int(
        conn.execute(
            """
            SELECT COUNT(DISTINCT et.tag_id)
            FROM excerpt_tags et
            JOIN excerpts e ON e.id = et.excerpt_id
            WHERE e.deleted_at IS NULL
            """
        ).fetchone()[0]
    )
    cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).replace(microsecond=0).isoformat().replace(
        "+00:00", "Z"
    )
    recent = int(
        conn.execute(
            "SELECT COUNT(*) FROM excerpts WHERE deleted_at IS NULL AND created_at >= ?", (cutoff,)
        ).fetchone()[0]
    )
    top_tags = conn.execute(
        """
        SELECT t.id, t.name, COUNT(DISTINCT et.excerpt_id) AS usage_count
        FROM tags t
        JOIN excerpt_tags et ON et.tag_id = t.id
        JOIN excerpts e ON e.id = et.excerpt_id AND e.deleted_at IS NULL
        GROUP BY t.id, t.name
        HAVING COUNT(DISTINCT et.excerpt_id) > 0
        ORDER BY usage_count DESC, t.name_key ASC
        LIMIT 3
        """
    ).fetchall()
    return {
        "total": total,
        "sources": sources,
        "tags": tag_count,
        "recent": recent,
        "top_tags": [
            {"id": int(row["id"]), "name": row["name"], "count": int(row["usage_count"])}
            for row in top_tags
        ],
    }


def single_line(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def markdown_escape_label(value: str) -> str:
    return single_line(value).replace("`", "'")


def quote_block(text: str, label: str = "我的感想") -> list[str]:
    lines = [f"> **{label}**", ">"]
    for line in text.split("\n"):
        lines.append("> " + line if line else ">")
    return lines


def build_markdown_export(conn: sqlite3.Connection) -> str:
    rows = conn.execute(
        """
        SELECT e.* FROM excerpts e
        WHERE e.deleted_at IS NULL
        ORDER BY e.source COLLATE NOCASE ASC, e.created_at DESC, e.id DESC
        """
    ).fetchall()
    excerpts = serialize_rows(conn, rows)
    groups: dict[str, list[dict[str, Any]]] = {}
    for item in excerpts:
        groups.setdefault(item["source"], []).append(item)

    lines = [
        "# 阅读摘录",
        "",
        f"> 共 {len(excerpts)} 条摘录，来自 {len(groups)} 个来源 · 导出于 {local_now_label()}",
        "",
    ]
    if not excerpts:
        lines.extend(["暂无摘录。", ""])
        return "\n".join(lines).rstrip() + "\n"

    for source, source_excerpts in groups.items():
        lines.extend(["---", "", f"## {single_line(source)}", ""])
        for item in source_excerpts:
            lines.append(f"### 摘录 · {display_time(item['created_at'])}")
            lines.append("")
            meta: list[str] = []
            if item["author"]:
                meta.append(f"作者：{single_line(item['author'])}")
            if item["location"]:
                meta.append(f"阅读位置：{single_line(item['location'])}")
            if meta:
                lines.extend([f"*{' · '.join(meta)}*", ""])
            lines.extend([item["body"].strip(), ""])
            if item["reflection"]:
                lines.extend(quote_block(item["reflection"]))
                lines.append("")
            if item["tags"]:
                tag_text = " · ".join(f"`{markdown_escape_label(tag['name'])}`" for tag in item["tags"])
                lines.extend([f"**标签：** {tag_text}", ""])
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def build_text_export(item: dict[str, Any]) -> str:
    lines = [item["body"].strip(), ""]
    if item["reflection"]:
        lines.extend(quote_block(item["reflection"]))
        lines.append("")
    lines.extend(
        [
            f"来源：{single_line(item['source'])}",
            f"作者：{item['author'] or '—'}",
            f"阅读位置：{item['location'] or '—'}",
            f"标签：{'、'.join(tag['name'] for tag in item['tags']) or '—'}",
            f"创建时间：{display_time(item['created_at'])}",
        ]
    )
    return "\n".join(lines).rstrip() + "\n"


def get_excerpt(conn: sqlite3.Connection, excerpt_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM excerpts WHERE id = ?", (excerpt_id,)).fetchone()
    if not row:
        return None
    return serialize_excerpt(row, tags_for_excerpts(conn, [excerpt_id]).get(excerpt_id, []))


class ReadingHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], db_path: Path):
        self.db_path = Path(db_path)
        super().__init__(server_address, ReadingRequestHandler)


class ReadingRequestHandler(BaseHTTPRequestHandler):
    server_version = "ShiyeReading/1.0"
    protocol_version = "HTTP/1.1"

    @property
    def db_path(self) -> Path:
        return self.server.db_path  # type: ignore[attr-defined]

    # ---------- response helpers ----------

    def _send_bytes(
        self,
        status: int,
        content_type: str,
        payload: bytes,
        extra_headers: dict[str, str] | None = None,
        *,
        head_only: bool = False,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for key, value in extra_headers.items():
                self.send_header(key, value)
        self.end_headers()
        if not head_only:
            self.wfile.write(payload)

    def _send_json(self, status: int, data: Any, *, head_only: bool = False) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self._send_bytes(
            status,
            "application/json; charset=utf-8",
            payload,
            {"Cache-Control": "no-store"},
            head_only=head_only,
        )

    def _send_api_error(self, error: ApiError, *, head_only: bool = False) -> None:
        self._send_json(error.status, {"error": error.message}, head_only=head_only)

    def _send_text_file(
        self,
        content: str,
        content_type: str,
        filename_ascii: str,
        filename_utf8: str,
        *,
        head_only: bool = False,
    ) -> None:
        payload = content.encode("utf-8")
        ascii_name = re.sub(r"[^A-Za-z0-9._-]", "-", filename_ascii) or "download.txt"
        disposition = (
            f'attachment; filename="{ascii_name}"; '
            f"filename*=UTF-8''{quote(filename_utf8, safe='')}"
        )
        self._send_bytes(
            200,
            content_type,
            payload,
            {
                "Content-Disposition": disposition,
                "Cache-Control": "no-store",
            },
            head_only=head_only,
        )

    # ---------- request helpers ----------

    def _path(self) -> str:
        return unquote(urlsplit(self.path).path)

    def _query(self) -> dict[str, list[str]]:
        return parse_qs(urlsplit(self.path).query)

    def _json_body(self) -> Any:
        raw_length = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_length)
        except ValueError:
            raise ApiError(400, "请求长度不正确。")
        if length < 0 or length > MAX_REQUEST_BYTES:
            self.close_connection = True
            raise ApiError(413, "提交内容过大。")
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ApiError(400, "请求内容不是有效的 JSON。")

    @staticmethod
    def _parse_id(value: str) -> int:
        try:
            number = int(value)
        except (ValueError, TypeError):
            raise ApiError(404, "未找到该内容。")
        if number <= 0:
            raise ApiError(404, "未找到该内容。")
        return number

    # ---------- HTTP verbs ----------

    def do_GET(self) -> None:  # noqa: N802
        self._run(self._handle_get)

    def do_HEAD(self) -> None:  # noqa: N802
        self._run(self._handle_get, head_only=True)

    def do_POST(self) -> None:  # noqa: N802
        self._run(self._handle_post)

    def do_PUT(self) -> None:  # noqa: N802
        self._run(self._handle_put)

    def do_DELETE(self) -> None:  # noqa: N802
        self._run(self._handle_delete)

    def _run(self, handler, *, head_only: bool = False) -> None:
        try:
            handler(head_only=head_only)
        except ApiError as error:
            self._send_api_error(error, head_only=head_only)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:  # pragma: no cover - defensive top-level guard
            traceback.print_exc()
            try:
                self._send_json(500, {"error": "服务器内部错误，请稍后重试。"}, head_only=head_only)
            except (BrokenPipeError, ConnectionResetError):
                pass

    # ---------- GET ----------

    def _handle_get(self, *, head_only: bool = False) -> None:
        path = self._path()
        if path == "/api/health":
            self._send_json(200, {"status": "ok"}, head_only=head_only)
            return

        if path == "/api/excerpts":
            query = self._query().get("q", [""])[0]
            tag_raw = self._query().get("tag_id", [""])[0]
            tag_id = self._parse_id(tag_raw) if tag_raw else None
            with get_db(self.db_path) as conn:
                excerpts = list_excerpts(conn, query, tag_id)
            self._send_json(200, {"excerpts": excerpts, "total": len(excerpts)}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/excerpts/(\d+)", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            with get_db(self.db_path) as conn:
                excerpt = get_excerpt(conn, excerpt_id)
            if not excerpt:
                raise ApiError(404, "未找到该摘录。")
            self._send_json(200, {"excerpt": excerpt}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/excerpts/(\d+)/export\.txt", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            with get_db(self.db_path) as conn:
                excerpt = get_excerpt(conn, excerpt_id)
            if not excerpt:
                raise ApiError(404, "未找到该摘录。")
            if excerpt["deleted_at"]:
                raise ApiError(400, "回收站中的摘录不能导出，请先恢复。")
            self._send_text_file(
                build_text_export(excerpt),
                "text/plain; charset=utf-8",
                f"excerpt-{excerpt_id}.txt",
                f"摘录-{excerpt_id}.txt",
                head_only=head_only,
            )
            return

        if path == "/api/trash":
            with get_db(self.db_path) as conn:
                excerpts = list_trash(conn)
            self._send_json(200, {"excerpts": excerpts, "total": len(excerpts)}, head_only=head_only)
            return

        if path == "/api/tags":
            with get_db(self.db_path) as conn:
                tags = list_tags(conn)
            self._send_json(200, {"tags": tags}, head_only=head_only)
            return

        if path == "/api/stats":
            with get_db(self.db_path) as conn:
                stats = get_stats(conn)
            self._send_json(200, stats, head_only=head_only)
            return

        if path == "/api/export/markdown":
            with get_db(self.db_path) as conn:
                content = build_markdown_export(conn)
            date_label = datetime.now().strftime("%Y%m%d")
            self._send_text_file(
                content,
                "text/markdown; charset=utf-8",
                f"reading-excerpts-{date_label}.md",
                f"阅读摘录-{date_label}.md",
                head_only=head_only,
            )
            return

        if path.startswith("/api/"):
            raise ApiError(404, "接口不存在。")

        self._serve_static(path, head_only=head_only)

    def _serve_static(self, path: str, *, head_only: bool = False) -> None:
        relative = path.lstrip("/") or "index.html"
        try:
            target = (STATIC_DIR / relative).resolve()
            target.relative_to(STATIC_DIR.resolve())
        except (ValueError, OSError):
            raise ApiError(404, "页面不存在。")
        if not target.is_file():
            raise ApiError(404, "页面不存在。")
        content_type = STATIC_TYPES.get(target.suffix.lower(), "application/octet-stream")
        payload = target.read_bytes()
        self._send_bytes(
            200,
            content_type,
            payload,
            {"Cache-Control": "no-cache"},
            head_only=head_only,
        )

    # ---------- POST ----------

    def _handle_post(self, *, head_only: bool = False) -> None:
        path = self._path()

        if path == "/api/excerpts":
            fields, tags = validate_excerpt(self._json_body())
            now = utc_now()
            with get_db(self.db_path) as conn:
                cursor = conn.execute(
                    """
                    INSERT INTO excerpts (body, source, author, location, reflection, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        fields["body"],
                        fields["source"],
                        fields["author"],
                        fields["location"],
                        fields["reflection"],
                        now,
                        now,
                    ),
                )
                excerpt_id = int(cursor.lastrowid)
                set_excerpt_tags(conn, excerpt_id, tags, now)
                excerpt = get_excerpt(conn, excerpt_id)
            self._send_json(201, {"excerpt": excerpt}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/excerpts/(\d+)/delete", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            with get_db(self.db_path) as conn:
                row = conn.execute("SELECT deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)).fetchone()
                if not row:
                    raise ApiError(404, "未找到该摘录。")
                if row["deleted_at"] is None:
                    now = utc_now()
                    conn.execute(
                        "UPDATE excerpts SET deleted_at = ?, updated_at = ? WHERE id = ?",
                        (now, now, excerpt_id),
                    )
            self._send_json(200, {"ok": True, "message": "摘录已移入回收站。"}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/excerpts/(\d+)/restore", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            with get_db(self.db_path) as conn:
                row = conn.execute("SELECT deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)).fetchone()
                if not row:
                    raise ApiError(404, "未找到该摘录。")
                if row["deleted_at"] is not None:
                    now = utc_now()
                    conn.execute(
                        "UPDATE excerpts SET deleted_at = NULL, updated_at = ? WHERE id = ?",
                        (now, excerpt_id),
                    )
            self._send_json(200, {"ok": True, "message": "摘录已恢复。"}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/tags/(\d+)/merge", path)
        if match:
            source_id = self._parse_id(match.group(1))
            payload = self._json_body()
            target_raw = payload.get("target_id") if isinstance(payload, dict) else None
            if isinstance(target_raw, bool) or target_raw is None:
                raise ApiError(400, "请选择要合并到的目标标签。")
            target_id = self._parse_id(str(target_raw).strip())
            if source_id == target_id:
                raise ApiError(400, "不能将标签合并到自身。")
            with get_db(self.db_path) as conn:
                source = conn.execute("SELECT id, name FROM tags WHERE id = ?", (source_id,)).fetchone()
                target = conn.execute("SELECT id, name FROM tags WHERE id = ?", (target_id,)).fetchone()
                if not source or not target:
                    raise ApiError(404, "标签不存在。")
                conn.execute(
                    """
                    INSERT OR IGNORE INTO excerpt_tags (excerpt_id, tag_id)
                    SELECT excerpt_id, ? FROM excerpt_tags WHERE tag_id = ?
                    """,
                    (target_id, source_id),
                )
                conn.execute("DELETE FROM excerpt_tags WHERE tag_id = ?", (source_id,))
                conn.execute("DELETE FROM tags WHERE id = ?", (source_id,))
            self._send_json(200, {"ok": True, "message": "标签已合并。"}, head_only=head_only)
            return

        raise ApiError(404, "接口不存在。")

    # ---------- PUT ----------

    def _handle_put(self, *, head_only: bool = False) -> None:
        path = self._path()

        match = re.fullmatch(r"/api/excerpts/(\d+)", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            fields, tags = validate_excerpt(self._json_body())
            now = utc_now()
            with get_db(self.db_path) as conn:
                row = conn.execute("SELECT deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)).fetchone()
                if not row:
                    raise ApiError(404, "未找到该摘录。")
                if row["deleted_at"] is not None:
                    raise ApiError(409, "回收站中的摘录不能编辑，请先恢复。")
                conn.execute(
                    """
                    UPDATE excerpts
                    SET body = ?, source = ?, author = ?, location = ?, reflection = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        fields["body"],
                        fields["source"],
                        fields["author"],
                        fields["location"],
                        fields["reflection"],
                        now,
                        excerpt_id,
                    ),
                )
                set_excerpt_tags(conn, excerpt_id, tags, now)
                excerpt = get_excerpt(conn, excerpt_id)
            self._send_json(200, {"excerpt": excerpt}, head_only=head_only)
            return

        match = re.fullmatch(r"/api/tags/(\d+)", path)
        if match:
            tag_id = self._parse_id(match.group(1))
            payload = self._json_body()
            raw_name = payload.get("name") if isinstance(payload, dict) else None
            if not isinstance(raw_name, str):
                raise ApiError(400, "请填写标签名称。")
            name = raw_name.strip()
            if not name:
                raise ApiError(400, "标签名称不能为空。")
            if len(name) > 80:
                raise ApiError(400, "标签名称不能超过 80 个字符。")
            key = name.casefold()
            with get_db(self.db_path) as conn:
                existing = conn.execute("SELECT id FROM tags WHERE id = ?", (tag_id,)).fetchone()
                if not existing:
                    raise ApiError(404, "标签不存在。")
                conflict = conn.execute(
                    "SELECT id FROM tags WHERE name_key = ? AND id != ?", (key, tag_id)
                ).fetchone()
                if conflict:
                    raise ApiError(409, "已存在同名标签，请使用合并功能。")
                conn.execute("UPDATE tags SET name = ?, name_key = ? WHERE id = ?", (name, key, tag_id))
            self._send_json(200, {"ok": True, "message": "标签已重命名。"}, head_only=head_only)
            return

        raise ApiError(404, "接口不存在。")

    # ---------- DELETE ----------

    def _handle_delete(self, *, head_only: bool = False) -> None:
        path = self._path()
        match = re.fullmatch(r"/api/excerpts/(\d+)", path)
        if match:
            excerpt_id = self._parse_id(match.group(1))
            with get_db(self.db_path) as conn:
                row = conn.execute("SELECT deleted_at FROM excerpts WHERE id = ?", (excerpt_id,)).fetchone()
                if not row:
                    raise ApiError(404, "未找到该摘录。")
                if row["deleted_at"] is None:
                    now = utc_now()
                    conn.execute(
                        "UPDATE excerpts SET deleted_at = ?, updated_at = ? WHERE id = ?",
                        (now, now, excerpt_id),
                    )
            self._send_json(200, {"ok": True, "message": "摘录已移入回收站。"}, head_only=head_only)
            return
        raise ApiError(404, "接口不存在。")

    def log_message(self, fmt: str, *args: Any) -> None:
        if os.environ.get("READING_QUIET") == "1":
            return
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))


def create_server(host: str, port: int, db_path: Path) -> ReadingHTTPServer:
    init_db(db_path)
    return ReadingHTTPServer((host, port), db_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="拾页 · 本地阅读摘录管理")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址（默认 127.0.0.1）")
    parser.add_argument("--port", type=int, default=8000, help="监听端口（默认 8000）")
    parser.add_argument("--db", default=str(DEFAULT_DB_PATH), help="SQLite 数据库文件路径")
    args = parser.parse_args()

    server = create_server(args.host, args.port, Path(args.db))
    print("拾页 · 阅读摘录管理")
    print(f"服务已启动：http://{args.host}:{server.server_address[1]}")
    print(f"数据文件：{Path(args.db).resolve()}")
    print("按 Ctrl+C 停止服务")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在停止服务…")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
