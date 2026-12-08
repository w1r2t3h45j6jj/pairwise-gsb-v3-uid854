#!/usr/bin/env python3
"""拾页 (ShiYe) — a zero-dependency local reading excerpt library.

Run:
    python server.py

The server binds to 127.0.0.1 by default so the library stays on this machine.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import sys
import threading
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

from shiyue import __version__
from shiyue.db import Library, LibraryError, ValidationError
from shiyue.export import (
    markdown_filename,
    render_all_markdown,
    render_single_text,
    single_text_filename,
)

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
DEFAULT_DB = ROOT / "data" / "library.db"
MAX_BODY_BYTES = 1_000_000

STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".webmanifest": "application/manifest+json; charset=utf-8",
}

SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
        "script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; "
        "form-action 'self'; frame-ancestors 'none'"
    ),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
}

EXCERPT_ITEM_RE = re.compile(r"^/api/excerpts/(\d+)$")
EXCERPT_EXPORT_RE = re.compile(r"^/api/excerpts/(\d+)/export$")
EXCERPT_RESTORE_RE = re.compile(r"^/api/excerpts/(\d+)/restore$")
TAG_ITEM_RE = re.compile(r"^/api/tags/(\d+)$")
TAG_MERGE_RE = re.compile(r"^/api/tags/(\d+)/merge$")


class HTTPRequestError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class ShiYeHandler(BaseHTTPRequestHandler):
    server_version = "ShiYe/" + __version__
    protocol_version = "HTTP/1.1"
    library: Library

    # ------------------------------------------------------------- HTTP verbs

    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("HEAD")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_PATCH(self):
        self._dispatch("PATCH")

    def do_DELETE(self):
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        try:
            parsed = urlsplit(self.path)
            path = unquote(parsed.path)
            query = parse_qs(parsed.query, keep_blank_values=True)

            if method not in ("GET", "HEAD", "OPTIONS"):
                self._check_same_origin()

            if path == "/api" or path.startswith("/api/"):
                self._handle_api(method, path, query)
            elif method in ("GET", "HEAD"):
                self._serve_static(path, head=method == "HEAD")
            else:
                self._send_error(405, "不支持该请求方式。", "method_not_allowed")
        except LibraryError as error:
            self._send_error(
                error.status_code,
                error.message,
                error.code,
                field=error.field,
            )
        except HTTPRequestError as error:
            self._send_error(error.status_code, error.message, "bad_request")
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:  # pragma: no cover - defensive top-level catch
            traceback.print_exc()
            self._send_error(500, "服务器遇到了意外错误，请稍后重试。", "internal_error")

    # ------------------------------------------------------------------ API

    def _handle_api(self, method: str, path: str, query) -> None:
        library = self.library

        # Health check
        if method == "GET" and path == "/api/health":
            self._send_json(
                {"ok": True, "app": "拾页", "version": __version__}
            )
            return

        # Overview statistics
        if method == "GET" and path == "/api/stats":
            self._send_json(library.stats())
            return

        # Excerpts collection
        if path == "/api/excerpts":
            if method == "GET":
                search = self._query_one(query, "search")
                source = self._query_one(query, "source")
                raw_tag_id = self._query_one(query, "tagId") or self._query_one(
                    query, "tag_id"
                )
                tag_id = self._parse_optional_id(raw_tag_id, "tagId")
                items = library.list_excerpts(
                    search=search, tag_id=tag_id, source=source
                )
                self._send_json(
                    {
                        "items": items,
                        "total": len(items),
                        "filters": {
                            "search": search,
                            "tagId": tag_id,
                            "source": source,
                        },
                    }
                )
                return
            if method == "POST":
                payload = self._read_json()
                excerpt = library.create_excerpt(payload)
                self._send_json(excerpt, status=201)
                return
            self._method_not_allowed("GET, POST")
            return

        # A single excerpt, its soft deletion, restoration, and export
        match = EXCERPT_ITEM_RE.fullmatch(path)
        if match:
            excerpt_id = int(match.group(1))
            if method == "GET":
                excerpt = library.get_excerpt(excerpt_id)
                if excerpt is None:
                    self._send_error(404, "摘录不存在。", "not_found")
                    return
                self._send_json(excerpt)
                return
            if method == "PUT":
                payload = self._read_json()
                excerpt = library.update_excerpt(excerpt_id, payload)
                self._send_json(excerpt)
                return
            if method == "DELETE":
                result = library.soft_delete(excerpt_id)
                self._send_json(
                    {
                        **result,
                        "message": "摘录已移入回收站，可随时恢复。",
                    }
                )
                return
            self._method_not_allowed("GET, PUT, DELETE")
            return

        match = EXCERPT_RESTORE_RE.fullmatch(path)
        if match:
            if method != "POST":
                self._method_not_allowed("POST")
                return
            # Restore carries no required payload, but any request body still
            # needs to be consumed before the keep-alive connection is reused.
            self._read_json()
            excerpt = library.restore_excerpt(int(match.group(1)))
            self._send_json(
                {**excerpt, "message": "摘录已恢复到书架。"}
            )
            return

        match = EXCERPT_EXPORT_RE.fullmatch(path)
        if match:
            if method != "GET":
                self._method_not_allowed("GET")
                return
            excerpt = library.get_excerpt(int(match.group(1)))
            if excerpt is None:
                self._send_error(404, "摘录不存在。", "not_found")
                return
            body = render_single_text(excerpt).encode("utf-8")
            filename = single_text_filename(excerpt)
            self._send_bytes(
                body,
                "text/plain; charset=utf-8",
                content_disposition=_content_disposition(
                    filename, f"excerpt-{excerpt['id']}.txt"
                ),
            )
            return

        # Trash
        if method == "GET" and path == "/api/trash":
            items = library.list_trash()
            self._send_json({"items": items, "total": len(items)})
            return

        # Tags
        if path == "/api/tags":
            if method == "GET":
                items = library.list_tags()
                self._send_json({"items": items, "total": len(items)})
                return
            self._method_not_allowed("GET")
            return

        match = TAG_ITEM_RE.fullmatch(path)
        if match:
            if method != "PATCH":
                self._method_not_allowed("PATCH")
                return
            payload = self._read_json()
            tag = library.rename_tag(int(match.group(1)), payload.get("name"))
            self._send_json(tag)
            return

        match = TAG_MERGE_RE.fullmatch(path)
        if match:
            if method != "POST":
                self._method_not_allowed("POST")
                return
            payload = self._read_json()
            target_raw = payload.get("targetId", payload.get("target_id"))
            if target_raw is None:
                raise ValidationError("请选择要合并到的目标标签。", "targetId")
            try:
                target_id = int(target_raw)
            except (TypeError, ValueError) as error:
                raise ValidationError("目标标签不正确。", "targetId") from error
            tag = library.merge_tags(int(match.group(1)), target_id)
            self._send_json(
                {**tag, "message": f"标签已合并到「{tag['name']}」。"}
            )
            return

        # Source suggestions
        if method == "GET" and path == "/api/sources":
            items = library.list_sources()
            self._send_json({"items": items, "total": len(items)})
            return

        # Full Markdown export
        if method == "GET" and path == "/api/export/markdown":
            excerpts = library.list_excerpts()
            body = render_all_markdown(excerpts).encode("utf-8")
            self._send_bytes(
                body,
                "text/markdown; charset=utf-8",
                content_disposition=_content_disposition(
                    markdown_filename(), "reading-excerpts.md"
                ),
            )
            return

        self._send_error(404, "接口不存在。", "not_found")

    # --------------------------------------------------------------- helpers

    def _check_same_origin(self) -> None:
        """Reject cross-site form/fetch writes when a browser supplies Origin.

        The app is intentionally unauthenticated and local, so this small
        same-origin check keeps a random website from silently writing to the
        library. Non-browser clients that send no Origin continue to work.
        """

        origin = self.headers.get("Origin")
        if not origin:
            return
        parsed = urlsplit(origin)
        host = self.headers.get("Host", "")
        if (
            parsed.scheme not in ("http", "https")
            or not parsed.netloc
            or parsed.netloc.lower() != host.lower()
        ):
            raise HTTPRequestError(403, "跨站请求已被拒绝。")

    @staticmethod
    def _query_one(query, key: str) -> str:
        values = query.get(key)
        return values[0] if values else ""

    @staticmethod
    def _parse_optional_id(raw: str, field: str) -> int | None:
        if raw in ("", None):
            return None
        try:
            value = int(raw)
        except (TypeError, ValueError) as error:
            raise ValidationError("筛选条件不正确。", field) from error
        if value <= 0:
            raise ValidationError("筛选条件不正确。", field)
        return value

    def _read_json(self):
        raw_length = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_length)
        except ValueError as error:
            raise HTTPRequestError(400, "请求长度不正确。") from error
        if length > MAX_BODY_BYTES:
            # Do not leave an unread oversized body in a keep-alive stream.
            self.close_connection = True
            raise HTTPRequestError(413, "请求内容过大。")
        if length <= 0:
            return {}
        body = self.rfile.read(length)
        try:
            data = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise HTTPRequestError(400, "请求内容不是有效的 JSON。") from error
        if not isinstance(data, dict):
            raise HTTPRequestError(400, "请求内容必须是一个 JSON 对象。")
        return data

    def _send_json(self, payload, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(
            "utf-8"
        )
        self._send_bytes(
            body,
            "application/json; charset=utf-8",
            status=status,
            cache_control="no-store",
        )

    def _send_error(
        self,
        status: int,
        message: str,
        code: str,
        *,
        field: str | None = None,
    ) -> None:
        error = {"code": code, "message": message}
        if field:
            error["field"] = field
        self._send_json({"error": error}, status=status)

    def _send_bytes(
        self,
        body: bytes,
        content_type: str,
        *,
        status: int = 200,
        cache_control: str = "no-cache",
        content_disposition: str | None = None,
        head: bool = False,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        for key, value in SECURITY_HEADERS.items():
            self.send_header(key, value)
        if content_disposition:
            self.send_header("Content-Disposition", content_disposition)
        self.end_headers()
        if not head:
            self.wfile.write(body)

    def _method_not_allowed(self, allowed: str) -> None:
        self.send_response(405)
        self.send_header("Allow", allowed)
        self.send_header("Content-Length", "0")
        for key, value in SECURITY_HEADERS.items():
            self.send_header(key, value)
        self.end_headers()

    # --------------------------------------------------------------- static

    def _serve_static(self, path: str, *, head: bool) -> None:
        relative = path.lstrip("/") or "index.html"
        if relative.endswith("/"):
            relative += "index.html"

        public_root = PUBLIC_DIR.resolve()
        requested = (PUBLIC_DIR / relative).resolve()
        if requested != public_root and public_root not in requested.parents:
            self._send_error(404, "页面不存在。", "not_found")
            return

        if requested.is_dir():
            requested = requested / "index.html"

        if not requested.is_file():
            # Hash routing is used, but serving index.html for extension-less
            # paths keeps direct visits and future links friendly.
            if not Path(relative).suffix:
                requested = public_root / "index.html"
            else:
                self._send_error(404, "文件不存在。", "not_found")
                return

        try:
            body = requested.read_bytes()
        except OSError:
            self._send_error(404, "文件不存在。", "not_found")
            return

        extension = requested.suffix.lower()
        content_type = STATIC_TYPES.get(extension)
        if content_type is None:
            content_type = mimetypes.guess_type(requested.name)[0] or (
                "application/octet-stream"
            )
        self._send_bytes(
            body,
            content_type,
            cache_control="no-cache",
            head=head,
        )

    def log_message(self, fmt: str, *args) -> None:
        # Keep the terminal readable while still exposing failures.
        message = fmt % args
        if " 200 " in message or " 304 " in message:
            return
        sys.stderr.write(f"[{self.log_date_time_string()}] {message}\n")


def _content_disposition(filename: str, ascii_fallback: str) -> str:
    safe_fallback = re.sub(r"[^A-Za-z0-9._-]+", "-", ascii_fallback) or "download"
    encoded = quote(filename, safe="")
    return (
        f'attachment; filename="{safe_fallback}"; '
        f"filename*=UTF-8''{encoded}"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="拾页 · 本地阅读摘录管理"
    )
    parser.add_argument(
        "--host",
        default=os.environ.get("HOST", "127.0.0.1"),
        help="监听地址（默认 127.0.0.1，仅本机可访问）",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", "8000")),
        help="监听端口（默认 8000）",
    )
    parser.add_argument(
        "--db",
        default=os.environ.get("SHIYE_DB", str(DEFAULT_DB)),
        help="SQLite 数据库路径",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="启动后自动在浏览器中打开",
    )
    args = parser.parse_args(argv)

    library = Library(args.db)
    ShiYeHandler.library = library

    try:
        server = ThreadingHTTPServer((args.host, args.port), ShiYeHandler)
    except OSError as error:
        print(f"无法启动服务：{error}", file=sys.stderr)
        return 1
    server.daemon_threads = True

    actual_port = server.server_address[1]
    display_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    url = f"http://{display_host}:{actual_port}/"
    print()
    print("  拾页 · 阅读摘录库")
    print(f"  {url}")
    print(f"  数据保存在：{Path(args.db).expanduser().resolve()}")
    print("  按 Ctrl+C 停止服务")
    print()

    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。你的摘录仍安全地保存在本地。")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
