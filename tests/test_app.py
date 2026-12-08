"""Integration tests for the reading archive API.

Run with:  python -m unittest discover -s tests -v
"""
from __future__ import annotations

import http.client
import json
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path

import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app import create_server  # noqa: E402


class ReadingArchiveTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test.db"
        self.server = create_server("127.0.0.1", 0, self.db_path)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = int(self.server.server_address[1])

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
        self.temp_dir.cleanup()

    def request(self, method: str, path: str, payload=None, raw: bytes | None = None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        body = raw
        headers = {}
        if payload is not None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json; charset=utf-8"
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        data = response.read()
        result = {
            "status": response.status,
            "headers": dict(response.getheaders()),
            "body": data,
            "json": json.loads(data.decode("utf-8")) if data and "json" in response.getheader("Content-Type", "") else None,
        }
        connection.close()
        return result

    def create_excerpt(self, **overrides):
        payload = {
            "body": "一个人至少拥有一个梦想，有一个理由去坚强。",
            "source": "《撒哈拉的故事》",
            "author": "三毛",
            "location": "第 2 章",
            "tags": "文学, 自由",
            "reflection": "梦想是生活的锚点。",
        }
        payload.update(overrides)
        response = self.request("POST", "/api/excerpts", payload)
        self.assertEqual(response["status"], 201, response["json"])
        return response["json"]["excerpt"]

    def test_create_validation_search_and_stats(self):
        empty = self.request("POST", "/api/excerpts", {"body": "   ", "source": "来源"})
        self.assertEqual(empty["status"], 400)
        self.assertIn("正文", empty["json"]["error"])

        missing_source = self.request("POST", "/api/excerpts", {"body": "有内容", "source": "\n\t"})
        self.assertEqual(missing_source["status"], 400)
        self.assertIn("资料来源", missing_source["json"]["error"])

        item = self.create_excerpt(tags="文学, 自由,文学, LIFE")
        self.assertEqual(item["body"], "一个人至少拥有一个梦想，有一个理由去坚强。")
        self.assertEqual(len(item["tags"]), 3)
        self.assertTrue(item["created_at"])
        self.assertTrue(item["updated_at"])
        self.assertIsNone(item["deleted_at"])

        by_body = self.request("GET", "/api/excerpts?q=梦想")
        self.assertEqual(by_body["json"]["total"], 1)
        by_source = self.request("GET", "/api/excerpts?q=%E6%92%92%E5%93%88%E6%8B%89")
        self.assertEqual(by_source["json"]["total"], 1)
        by_reflection = self.request("GET", "/api/excerpts?q=%E9%94%9A%E7%82%B9")
        self.assertEqual(by_reflection["json"]["total"], 1)
        no_match = self.request("GET", "/api/excerpts?q=不存在的关键词")
        self.assertEqual(no_match["json"]["total"], 0)

        stats = self.request("GET", "/api/stats")["json"]
        self.assertEqual(stats["total"], 1)
        self.assertEqual(stats["sources"], 1)
        self.assertEqual(stats["tags"], 3)
        self.assertEqual(stats["recent"], 1)
        self.assertEqual(len(stats["top_tags"]), 3)

        filtered = self.request("GET", f"/api/excerpts?tag_id={item['tags'][0]['id']}")
        self.assertEqual(filtered["json"]["total"], 1)

    def test_update_changes_content_and_tags_but_keeps_created_at(self):
        item = self.create_excerpt(tags="旧标签")
        response = self.request(
            "PUT",
            f"/api/excerpts/{item['id']}",
            {
                "body": "修改之后的摘录正文。",
                "source": "《新的来源》",
                "author": "新作者",
                "location": "第 9 页",
                "tags": "新标签, 旧标签",
                "reflection": "新的感想。",
            },
        )
        self.assertEqual(response["status"], 200, response["json"])
        updated = response["json"]["excerpt"]
        self.assertEqual(updated["body"], "修改之后的摘录正文。")
        self.assertEqual(updated["source"], "《新的来源》")
        self.assertEqual(updated["created_at"], item["created_at"])
        self.assertEqual({tag["name"] for tag in updated["tags"]}, {"新标签", "旧标签"})

        blank = self.request(
            "PUT",
            f"/api/excerpts/{item['id']}",
            {"body": "   ", "source": "《新的来源》"},
        )
        self.assertEqual(blank["status"], 400)
        still_there = self.request("GET", f"/api/excerpts/{item['id']}")["json"]["excerpt"]
        self.assertEqual(still_there["body"], "修改之后的摘录正文。")

    def test_soft_delete_trash_and_restore(self):
        item = self.create_excerpt()
        deleted = self.request("POST", f"/api/excerpts/{item['id']}/delete")
        self.assertEqual(deleted["status"], 200)

        active = self.request("GET", "/api/excerpts")["json"]
        self.assertEqual(active["total"], 0)
        trash = self.request("GET", "/api/trash")["json"]
        self.assertEqual(trash["total"], 1)
        self.assertEqual(trash["excerpts"][0]["id"], item["id"])
        self.assertTrue(trash["excerpts"][0]["deleted_at"])

        # The physical row must still exist after a soft delete.
        with sqlite3.connect(self.db_path) as conn:
            row = conn.execute("SELECT body, deleted_at FROM excerpts WHERE id = ?", (item["id"],)).fetchone()
        self.assertIsNotNone(row)
        self.assertIsNotNone(row[1])

        stats = self.request("GET", "/api/stats")["json"]
        self.assertEqual(stats["total"], 0)
        self.assertEqual(stats["tags"], 0)

        restored = self.request("POST", f"/api/excerpts/{item['id']}/restore")
        self.assertEqual(restored["status"], 200)
        active = self.request("GET", "/api/excerpts")["json"]
        self.assertEqual(active["total"], 1)
        self.assertIsNone(active["excerpts"][0]["deleted_at"])
        self.assertEqual(self.request("GET", "/api/trash")["json"]["total"], 0)

    def test_tag_case_reuse_rename_merge_and_deduplication(self):
        first = self.create_excerpt(tags="Essay, 时间")
        second = self.create_excerpt(
            body="我们终此一生，就是要摆脱他人的期待，找到真正的自己。",
            source="《无声告白》",
            tags="essay, 成长",
        )

        tags = self.request("GET", "/api/tags")["json"]["tags"]
        essay = next(tag for tag in tags if tag["name"] == "Essay")
        self.assertEqual(essay["count"], 2)
        self.assertEqual(sum(1 for tag in tags if tag["name"].casefold() == "essay"), 1)

        renamed = self.request("PUT", f"/api/tags/{essay['id']}", {"name": "随笔"})
        self.assertEqual(renamed["status"], 200)
        excerpt = self.request("GET", f"/api/excerpts/{first['id']}")["json"]["excerpt"]
        self.assertIn("随笔", [tag["name"] for tag in excerpt["tags"]])
        self.assertNotIn("Essay", [tag["name"] for tag in excerpt["tags"]])

        tags = self.request("GET", "/api/tags")["json"]["tags"]
        time_tag = next(tag for tag in tags if tag["name"] == "时间")
        conflict = self.request("PUT", f"/api/tags/{time_tag['id']}", {"name": "随笔"})
        self.assertEqual(conflict["status"], 409)

        # first has Essay→随笔, 时间; second has essay→随笔, 成长.
        # Merging 时间 into 随笔 for first would duplicate the 随笔 relation if not de-duplicated.
        merge = self.request(
            "POST",
            f"/api/tags/{time_tag['id']}/merge",
            {"target_id": essay["id"]},
        )
        self.assertEqual(merge["status"], 200)
        first_after = self.request("GET", f"/api/excerpts/{first['id']}")["json"]["excerpt"]
        self.assertEqual([tag["name"] for tag in first_after["tags"]], ["随笔"])
        tags_after = self.request("GET", "/api/tags")["json"]["tags"]
        self.assertNotIn("时间", [tag["name"] for tag in tags_after])
        merged_tag = next(tag for tag in tags_after if tag["name"] == "随笔")
        self.assertEqual(merged_tag["count"], 2)

    def test_markdown_and_text_exports(self):
        item = self.create_excerpt(
            body="人有三样东西是无法隐瞒的：咳嗽、贫穷和爱。\n你越想隐瞒，越欲盖弥彰。",
            source="《洛丽塔》",
            author="纳博科夫",
            location="第 1 部",
            tags="文学, 爱",
            reflection="爱常常在沉默里露出痕迹。\n这也是一种诚实。",
        )
        self.create_excerpt(
            body="生活中只有一种英雄主义。",
            source="《米开朗琪罗传》",
            author="罗曼·罗兰",
            tags="life",
            reflection="",
        )

        markdown = self.request("GET", "/api/export/markdown")
        self.assertEqual(markdown["status"], 200)
        self.assertIn("charset=utf-8", markdown["headers"]["Content-Type"])
        content = markdown["body"].decode("utf-8")
        self.assertIn("# 阅读摘录", content)
        self.assertIn("## 《洛丽塔》", content)
        self.assertIn("## 《米开朗琪罗传》", content)
        self.assertIn("> **我的感想**", content)
        self.assertIn("> 爱常常在沉默里露出痕迹。", content)
        self.assertEqual(content.count("## 《洛丽塔》"), 1)

        text = self.request("GET", f"/api/excerpts/{item['id']}/export.txt")
        self.assertEqual(text["status"], 200)
        self.assertIn("charset=utf-8", text["headers"]["Content-Type"])
        text_content = text["body"].decode("utf-8")
        self.assertIn("人有三样东西是无法隐瞒的", text_content)
        self.assertIn("> **我的感想**", text_content)
        self.assertIn("来源：《洛丽塔》", text_content)
        self.assertTrue(text["headers"].get("Content-Disposition", "").startswith("attachment;"))
        self.assertIn("filename*=UTF-8''", text["headers"].get("Content-Disposition", ""))


if __name__ == "__main__":
    unittest.main()
