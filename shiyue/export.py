"""Human-friendly Markdown / plain-text rendering for reading excerpts."""

from __future__ import annotations

import re
from collections import OrderedDict
from datetime import datetime, timezone
from typing import Any, Iterable


def _parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone()


def format_date(value: str | None) -> str:
    parsed = _parse_timestamp(value)
    return parsed.strftime("%Y-%m-%d") if parsed else ""


def format_datetime(value: str | None) -> str:
    parsed = _parse_timestamp(value)
    return parsed.strftime("%Y-%m-%d %H:%M") if parsed else ""


def blockquote(text: str) -> str:
    """Render every line (including empty ones) as a Markdown block quote."""

    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    return "\n".join(f"> {line}" if line else ">" for line in lines)


def _metadata_lines(excerpt: dict[str, Any], *, date_only: bool = True) -> list[str]:
    parts = []
    if excerpt.get("author"):
        parts.append(f"作者：{excerpt['author']}")
    if excerpt.get("location"):
        parts.append(f"位置：{excerpt['location']}")
    date = format_date(excerpt.get("createdAt")) if date_only else format_datetime(
        excerpt.get("createdAt")
    )
    if date:
        parts.append(f"摘录于 {date}" if date_only else f"摘录于 {date}")
    return parts


def _tags_line(excerpt: dict[str, Any]) -> str:
    tags = [tag["name"] for tag in excerpt.get("tags", []) if tag.get("name")]
    if not tags:
        return ""
    return "标签：" + " · ".join(f"`{name}`" for name in tags)


def render_excerpt_markdown(
    excerpt: dict[str, Any],
    number: int | None = None,
    *,
    include_source_heading: bool = False,
) -> str:
    """Render one excerpt as a Markdown section."""

    lines: list[str] = []
    if include_source_heading:
        lines.append(f"## {excerpt['source']}")
        lines.append("")

    heading = f"### {number}. 摘录" if number is not None else "### 摘录"
    lines.append(heading)
    lines.append("")

    metadata = _metadata_lines(excerpt)
    if metadata:
        lines.append("*" + " · ".join(metadata) + "*")
        lines.append("")

    lines.append(excerpt["content"].strip())
    lines.append("")

    thoughts = excerpt.get("thoughts", "").strip()
    if thoughts:
        lines.append("> **感想**")
        lines.append(">")
        lines.append(blockquote(thoughts))
        lines.append("")

    tags_line = _tags_line(excerpt)
    if tags_line:
        lines.append(tags_line)
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_all_markdown(
    excerpts: Iterable[dict[str, Any]], *, generated_at: datetime | None = None
) -> str:
    """Render the complete library as Markdown grouped by source name."""

    excerpts = list(excerpts)
    generated_at = generated_at or datetime.now().astimezone()

    groups: "OrderedDict[str, list[dict[str, Any]]]" = OrderedDict()
    for excerpt in excerpts:
        groups.setdefault(excerpt["source"], []).append(excerpt)

    lines = [
        "# 阅读摘录",
        "",
        (
            f"> 共 {len(excerpts)} 条摘录 · {len(groups)} 个来源 · "
            f"导出于 {generated_at.strftime('%Y年%m月%d日 %H:%M')}"
        ),
        "",
        "本篇文档由「拾页」导出。",
        "",
    ]

    if not excerpts:
        lines.extend(["暂无阅读摘录。", ""])

    for source, source_excerpts in groups.items():
        lines.append(f"## {source}")
        lines.append("")
        for index, excerpt in enumerate(source_excerpts, start=1):
            lines.append(render_excerpt_markdown(excerpt, number=index).rstrip())
            lines.append("")
            if index != len(source_excerpts):
                lines.append("---")
                lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_single_text(excerpt: dict[str, Any]) -> str:
    """Render one excerpt as plain text, with thoughts as a quote block."""

    lines = [f"来源：{excerpt['source']}"]
    if excerpt.get("author"):
        lines.append(f"作者：{excerpt['author']}")
    if excerpt.get("location"):
        lines.append(f"位置：{excerpt['location']}")
    tags_line = _tags_line(excerpt)
    if tags_line:
        lines.append(tags_line.replace("`", ""))
    created = format_datetime(excerpt.get("createdAt"))
    if created:
        lines.append(f"摘录时间：{created}")

    lines.extend(["", excerpt["content"].strip(), ""])

    thoughts = excerpt.get("thoughts", "").strip()
    if thoughts:
        lines.append("感想：")
        lines.append(blockquote(thoughts))
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def markdown_filename(generated_at: datetime | None = None) -> str:
    generated_at = generated_at or datetime.now()
    return f"拾页-阅读摘录-{generated_at.strftime('%Y%m%d')}.md"


def single_text_filename(excerpt: dict[str, Any]) -> str:
    source = re.sub(r'[\\/:*?"<>|\r\n]+', "-", excerpt.get("source", "")).strip("- ")
    source = source[:40] or "阅读摘录"
    return f"{source}-摘录-{excerpt['id']}.txt"
