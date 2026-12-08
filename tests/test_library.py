from __future__ import annotations

import json
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import ShiYeHandler, _content_disposition
from shiyue.db import ConflictError, Library, ValidationError
from shiyue.export import render_all_markdown, render_single_text


class LibraryTestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.library = Library(Path(self.temp_dir.name) / "test.db")

    def tearDown(self):
        self.temp_dir.cleanup()

    def make_excerpt(self, **overrides):
        payload = {
            "content": "人是一根会思想的芦苇。",
            "source": "思想录",
            "author": "帕斯卡",
            "location": "第六章",
            "tags": "哲学, 思考",
            "thoughts": "思想让我们超越有限。",
        }
        payload.update(overrides)
        return self.library.create_excerpt(payload)

    # ------------------------------------------------------------- validation

    def test_create_generates_time_and_trims_values(self):
        excerpt = self.make_excerpt(
            content="  一段值得记住的话。  ",
            source="  一本书  ",
            author=" 某作者 ",
        )
        self.assertGreater(excerpt["id"], 0)
        self.assertEqual(excerpt["content"], "一段值得记住的话。")
        self.assertEqual(excerpt["source"], "一本书")
        self.assertEqual(excerpt["author"], "某作者")
        self.assertTrue(excerpt["createdAt"].endswith("Z"))
        self.assertEqual(excerpt["createdAt"], excerpt["updatedAt"])
        self.assertEqual({tag["name"] for tag in excerpt["tags"]}, {"哲学", "思考"})

    def test_required_fields_cannot_be_blank(self):
        with self.assertRaises(ValidationError) as content_error:
            self.make_excerpt(content="  \n  ")
        self.assertEqual(content_error.exception.field, "content")

        with self.assertRaises(ValidationError) as source_error:
            self.make_excerpt(source="   ")
        self.assertEqual(source_error.exception.field, "source")

        self.assertEqual(self.library.stats()["total"], 0)

    def test_optional_fields_default_to_empty(self):
        excerpt = self.library.create_excerpt(
            {"content": "一句话。", "source": "一篇文章"}
        )
        self.assertEqual(excerpt["author"], "")
        self.assertEqual(excerpt["location"], "")
        self.assertEqual(excerpt["thoughts"], "")
        self.assertEqual(excerpt["tags"], [])

    # ------------------------------------------------------------------- tags

    def test_tag_names_are_case_insensitive_and_reused(self):
        first = self.make_excerpt(tags="Reading, reading, 中文，中文")
        self.assertEqual({tag["name"] for tag in first["tags"]}, {"Reading", "中文"})
        first_reading = next(tag for tag in first["tags"] if tag["name"] == "Reading")

        second = self.make_excerpt(tags="READING", content="另一段话。")
        second_tag = second["tags"][0]
        self.assertEqual(second_tag["id"], first_reading["id"])
        self.assertEqual(second_tag["name"], "Reading")

        tags = self.library.list_tags()
        reading = next(tag for tag in tags if tag["id"] == first_reading["id"])
        self.assertEqual(reading["usageCount"], 2)

    def test_update_synchronizes_tags(self):
        excerpt = self.make_excerpt(tags="旧标签, keep")
        updated = self.library.update_excerpt(
            excerpt["id"],
            {
                "content": excerpt["content"],
                "source": excerpt["source"],
                "tags": "keep, 新标签",
            },
        )
        self.assertEqual({tag["name"] for tag in updated["tags"]}, {"keep", "新标签"})
        visible_names = {tag["name"] for tag in self.library.list_tags()}
        self.assertEqual(visible_names, {"keep", "新标签"})

    def test_rename_tag_updates_all_associated_excerpts(self):
        first = self.make_excerpt(tags="认知")
        second = self.make_excerpt(tags="认知", content="第二条。")
        tag_id = first["tags"][0]["id"]

        renamed = self.library.rename_tag(tag_id, "  认知科学  ")
        self.assertEqual(renamed["name"], "认知科学")
        self.assertEqual(renamed["usageCount"], 2)
        self.assertEqual(
            self.library.get_excerpt(first["id"])["tags"][0]["name"], "认知科学"
        )
        self.assertEqual(
            self.library.get_excerpt(second["id"])["tags"][0]["name"], "认知科学"
        )

    def test_rename_tag_rejects_duplicate_name(self):
        first = self.make_excerpt(tags="Alpha")
        self.make_excerpt(tags="Beta", content="第二条。")
        with self.assertRaises(ConflictError):
            self.library.rename_tag(first["tags"][0]["id"], "beta")

    def test_rename_tag_allows_case_only_change(self):
        excerpt = self.make_excerpt(tags="reading")
        renamed = self.library.rename_tag(excerpt["tags"][0]["id"], "Reading")
        self.assertEqual(renamed["name"], "Reading")

    def test_merge_tags_migrates_links_without_duplicates(self):
        first = self.make_excerpt(tags="A, B")
        second = self.make_excerpt(tags="A", content="第二条。")
        by_name = {tag["name"]: tag for tag in self.library.list_tags()}
        source_id = by_name["A"]["id"]
        target_id = by_name["B"]["id"]

        merged = self.library.merge_tags(source_id, target_id)
        self.assertEqual(merged["name"], "B")
        self.assertEqual(merged["usageCount"], 2)

        first_tags = self.library.get_excerpt(first["id"])["tags"]
        second_tags = self.library.get_excerpt(second["id"])["tags"]
        self.assertEqual([tag["name"] for tag in first_tags], ["B"])
        self.assertEqual([tag["name"] for tag in second_tags], ["B"])

        tags = self.library.list_tags()
        self.assertEqual(len(tags), 1)
        self.assertEqual(tags[0]["name"], "B")
        self.assertEqual(tags[0]["usageCount"], 2)

        with self.assertRaises(ValidationError):
            self.library.merge_tags(target_id, target_id)

    # ---------------------------------------------------------- delete/restore

    def test_soft_delete_trash_restore_and_statistics(self):
        kept = self.make_excerpt(source="书 A", tags="共同, 保留")
        deleted = self.make_excerpt(
            source="书 B", tags="共同, 临时", content="将要删除的一段。"
        )
        stats_before = self.library.stats()
        self.assertEqual(stats_before["total"], 2)
        self.assertEqual(stats_before["sources"], 2)
        self.assertEqual(stats_before["tags"], 3)
        self.assertEqual(stats_before["recent7"], 2)
        self.assertEqual(stats_before["topTags"][0]["name"], "共同")
        self.assertEqual(stats_before["topTags"][0]["usageCount"], 2)

        result = self.library.soft_delete(deleted["id"])
        self.assertIsNotNone(result["deletedAt"])
        self.assertIsNone(self.library.get_excerpt(deleted["id"]))
        trash = self.library.list_trash()
        self.assertEqual([item["id"] for item in trash], [deleted["id"]])
        self.assertEqual(self.library.list_excerpts()[0]["id"], kept["id"])
        self.assertEqual(self.library.stats()["total"], 1)
        self.assertEqual(self.library.stats()["sources"], 1)
        self.assertEqual(self.library.stats()["tags"], 2)
        self.assertEqual(self.library.list_tags()[0]["name"] in {"共同", "保留"}, True)

        restored = self.library.restore_excerpt(deleted["id"])
        self.assertIsNone(restored["deletedAt"])
        self.assertEqual(self.library.stats()["total"], 2)
        self.assertEqual(self.library.list_trash(), [])
        self.assertEqual(
            {tag["name"] for tag in self.library.get_excerpt(deleted["id"])["tags"]},
            {"共同", "临时"},
        )

        with self.assertRaises(ConflictError):
            self.library.soft_delete(deleted["id"])

    def test_deleted_excerpts_are_excluded_from_search(self):
        excerpt = self.make_excerpt(content="只出现一次的词语")
        self.assertEqual(len(self.library.list_excerpts(search="只出现一次")), 1)
        self.library.soft_delete(excerpt["id"])
        self.assertEqual(self.library.list_excerpts(search="只出现一次"), [])

    # --------------------------------------------------------------- searching

    def test_search_covers_content_source_and_thoughts(self):
        content_hit = self.make_excerpt(
            content="关于勇气的定义", source="书一", thoughts=""
        )
        source_hit = self.make_excerpt(
            content="别的内容", source="勇气的历史", thoughts=""
        )
        thought_hit = self.make_excerpt(
            content="另一种内容", source="书三", thoughts="这让我想到勇气。"
        )
        self.make_excerpt(content="无关内容", source="书四", thoughts="无关")

        ids = {
            item["id"] for item in self.library.list_excerpts(search="勇气")
        }
        self.assertEqual(
            ids, {content_hit["id"], source_hit["id"], thought_hit["id"]}
        )

    def test_search_treats_percent_and_underscore_literally(self):
        target = self.make_excerpt(content="100% 的专注_很重要")
        self.make_excerpt(content="100 分的专注")
        self.assertEqual(
            [item["id"] for item in self.library.list_excerpts(search="100%")],
            [target["id"]],
        )
        self.assertEqual(
            [item["id"] for item in self.library.list_excerpts(search="_很")],
            [target["id"]],
        )

    def test_list_is_newest_first_and_tag_filter_works(self):
        first = self.make_excerpt(source="第一本", tags="甲")
        second = self.make_excerpt(source="第二本", tags="乙", content="第二段")
        items = self.library.list_excerpts()
        self.assertEqual([item["id"] for item in items], [second["id"], first["id"]])

        tag_id = second["tags"][0]["id"]
        filtered = self.library.list_excerpts(tag_id=tag_id)
        self.assertEqual([item["id"] for item in filtered], [second["id"]])

    def test_stats_top_tags_sorted_by_usage(self):
        self.make_excerpt(tags="高频")
        self.make_excerpt(tags="高频, 中频")
        self.make_excerpt(tags="高频, 中频, 低频")
        top = self.library.stats()["topTags"]
        self.assertEqual(
            [(tag["name"], tag["usageCount"]) for tag in top],
            [("高频", 3), ("中频", 2), ("低频", 1)],
        )

    def test_stats_recent_window_is_seven_days(self):
        excerpt = self.make_excerpt()
        with self.library._connect() as connection:
            old = (
                datetime.now(timezone.utc) - timedelta(days=8)
            ).replace(microsecond=0).isoformat().replace("+00:00", "Z")
            connection.execute(
                "UPDATE excerpts SET created_at = ? WHERE id = ?",
                (old, excerpt["id"]),
            )
        self.assertEqual(self.library.stats()["recent7"], 0)

    # ----------------------------------------------------------------- exports

    def test_markdown_export_groups_by_source_and_quotes_thoughts(self):
        self.make_excerpt(
            content="第一条正文。",
            source="同一本书",
            author="作者甲",
            tags="标签一, 标签二",
            thoughts="第一行感想\n\n第二段感想。",
        )
        self.make_excerpt(
            content="另一本书的正文。",
            source="另一本书",
            author="",
            tags="",
            thoughts="",
        )
        self.make_excerpt(
            content="同一本书的第二条。",
            source="同一本书",
            thoughts="",
        )
        markdown = render_all_markdown(
            self.library.list_excerpts(), generated_at=datetime(2026, 12, 8, 15, 30)
        )
        self.assertIn("# 阅读摘录", markdown)
        self.assertEqual(markdown.count("## 同一本书"), 1)
        self.assertIn("## 另一本书", markdown)
        self.assertIn("### 1. 摘录", markdown)
        self.assertIn("### 2. 摘录", markdown)
        self.assertIn("> **感想**", markdown)
        self.assertIn("> 第一行感想", markdown)
        self.assertIn(">", markdown)
        self.assertIn("> 第二段感想。", markdown)
        self.assertIn("标签：`标签一` · `标签二`", markdown)
        self.assertTrue(markdown.endswith("\n"))

    def test_single_export_uses_plain_text_with_quote_block(self):
        excerpt = self.make_excerpt(
            content="摘录正文。", source="来源甲", thoughts="我的想法。"
        )
        text = render_single_text(excerpt)
        self.assertIn("来源：来源甲", text)
        self.assertIn("摘录正文。", text)
        self.assertIn("感想：\n> 我的想法。", text)
        self.assertTrue(text.endswith("\n"))

    def test_utf8_export_round_trip(self):
        self.make_excerpt(content="中文内容不会乱码。", source="中文来源")
        data = render_all_markdown(self.library.list_excerpts()).encode("utf-8")
        self.assertIn("中文内容不会乱码。", data.decode("utf-8"))

    def test_content_disposition_is_safe_and_utf8(self):
        header = _content_disposition("拾页-摘录.md", "reading-notes.md")
        self.assertIn('filename="reading-notes.md"', header)
        self.assertIn("filename*=UTF-8''", header)
        self.assertIn("%E6%8B%BE%E9%A1%B5", header)


class APIIntegrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        db_path = Path(cls.temp_dir.name) / "api.db"
        library = Library(db_path)

        class TestHandler(ShiYeHandler):
            pass

        TestHandler.library = library
        TestHandler.log_message = lambda *args, **kwargs: None
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), TestHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=3)
        cls.temp_dir.cleanup()

    def request(self, path, method="GET", payload=None):
        data = None
        headers = {}
        if payload is not None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = Request(self.base_url + path, data=data, headers=headers, method=method)
        with urlopen(request, timeout=5) as response:
            return response, response.read()

    def test_full_api_flow(self):
        response, body = self.request(
            "/api/excerpts",
            "POST",
            {
                "content": "API 创建的摘录。",
                "source": "接口测试",
                "tags": "测试, 自动化",
                "thoughts": "感想内容。",
            },
        )
        self.assertEqual(response.status, 201)
        excerpt = json.loads(body)
        self.assertEqual(excerpt["source"], "接口测试")
        self.assertEqual(len(excerpt["tags"]), 2)

        _, stats_body = self.request("/api/stats")
        stats = json.loads(stats_body)
        self.assertEqual(stats["total"], 1)
        self.assertEqual(stats["sources"], 1)

        _, search_body = self.request("/api/excerpts?search=API")
        self.assertEqual(json.loads(search_body)["total"], 1)

        _, tags_body = self.request("/api/tags")
        tags = json.loads(tags_body)["items"]
        target_id = next(tag["id"] for tag in tags if tag["name"] == "自动化")

        response, rename_body = self.request(
            f"/api/tags/{tags[0]['id']}", "PATCH", {"name": "重命名后的标签"}
        )
        self.assertEqual(response.status, 200)
        self.assertEqual(json.loads(rename_body)["name"], "重命名后的标签")

        # Merge whichever tag was not renamed into the renamed one.
        source_id = next(tag["id"] for tag in tags if tag["id"] != tags[0]["id"])
        response, merge_body = self.request(
            f"/api/tags/{source_id}/merge", "POST", {"targetId": tags[0]["id"]}
        )
        self.assertEqual(response.status, 200)
        self.assertEqual(json.loads(merge_body)["usageCount"], 1)

        response, text_body = self.request(f"/api/excerpts/{excerpt['id']}/export")
        self.assertIn("text/plain; charset=utf-8", response.headers["Content-Type"])
        self.assertIn("attachment", response.headers["Content-Disposition"])
        self.assertIn("UTF-8''", response.headers["Content-Disposition"])
        self.assertIn("API 创建的摘录。", text_body.decode("utf-8"))
        self.assertIn("> 感想内容。", text_body.decode("utf-8"))

        response, markdown_body = self.request("/api/export/markdown")
        self.assertIn("text/markdown; charset=utf-8", response.headers["Content-Type"])
        decoded = markdown_body.decode("utf-8")
        self.assertIn("## 接口测试", decoded)
        self.assertIn("> 感想内容。", decoded)

        response, delete_body = self.request(
            f"/api/excerpts/{excerpt['id']}", "DELETE"
        )
        self.assertEqual(response.status, 200)
        self.assertIn("回收站", json.loads(delete_body)["message"])

        _, trash_body = self.request("/api/trash")
        self.assertEqual(json.loads(trash_body)["total"], 1)

        _, empty_search = self.request("/api/excerpts?search=API")
        self.assertEqual(json.loads(empty_search)["total"], 0)

        response, restore_body = self.request(
            f"/api/excerpts/{excerpt['id']}/restore", "POST", {}
        )
        self.assertEqual(response.status, 200)
        self.assertIsNone(json.loads(restore_body)["deletedAt"])

        _, health_body = self.request("/api/health")
        self.assertTrue(json.loads(health_body)["ok"])

    def test_static_ui_and_validation_error(self):
        response, body = self.request("/")
        self.assertIn("text/html; charset=utf-8", response.headers["Content-Type"])
        self.assertIn("拾页", body.decode("utf-8"))

        with self.assertRaises(HTTPError) as context:
            self.request(
                "/api/excerpts",
                "POST",
                {"content": "只有正文", "source": "   "},
            )
        error = json.loads(context.exception.read())
        self.assertEqual(context.exception.code, 400)
        self.assertEqual(error["error"]["field"], "source")
        self.assertTrue(error["error"]["message"])


if __name__ == "__main__":
    unittest.main()
