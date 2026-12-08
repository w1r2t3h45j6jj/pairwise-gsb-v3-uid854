# 拾页 · 阅读摘录管理

一个可以在本地运行的个人阅读摘录管理 Web 应用。用来收集阅读中遇到的句子，记录出处、标签和当下的感想，并把这些阅读痕迹整理成自己的小小书房。

应用只依赖 **Python 标准库**，数据保存在本地 SQLite 数据库中，不需要联网、不需要安装 npm 包，也不会上传任何内容。

## 启动

要求：Python 3.10 或更高版本。

```bash
python app.py
```

然后在浏览器中打开：<http://127.0.0.1:8000>

也可以直接双击 Windows 下的 `start.bat`。首次启动会自动创建 `data/reading.db`。

自定义端口或数据库位置：

```bash
python app.py --port 8080
python app.py --db D:/我的数据/reading.db
```

按住 `Ctrl+C` 停止服务。

## 功能

- **摘录管理**：正文、来源必填，作者、阅读位置、标签、阅读感想选填；自动记录创建时间，可随时编辑。
- **软删除与回收站**：删除只会把摘录移入回收站，数据库记录仍会保留，可以一键恢复。
- **搜索与筛选**：搜索范围包括摘录正文、来源名称和阅读感想；点击标签即可筛出相关摘录。
- **来源分组**：在“列表 / 按来源”之间切换，按书籍或文章来源集中查看。
- **标签管理**：展示标签及使用次数，按使用频率排序；重命名会同步所有摘录，合并会迁移全部关联并自动去重；标签名称不区分大小写。
- **内容导出**：全部摘录可导出为按来源分组的 Markdown；单条摘录可导出为纯文本。感想会以 Markdown 引用块放在正文后面，文件使用 UTF-8 编码。
- **书房概览**：直接从数据库统计摘录总数、来源数、使用中的标签数、最近 7 天新增数量，以及使用最多的三个标签。

## 数据与备份

- 数据库：`data/reading.db`
- 标签、摘录、关联关系和回收站内容全部保存在这个文件中。
- 备份时复制该文件即可；也可以通过页面的“导出全部”生成 Markdown 备份。
- 导出文件为 UTF-8（带正确的 `charset=utf-8`），中文内容在常见编辑器中不会乱码。
- 再次启动会自动沿用已有数据库，不会覆盖数据。

## 项目结构

```text
.
├── app.py              # HTTP 服务、SQLite 数据层与 JSON API
├── static/
│   ├── index.html      # 应用外壳
│   ├── app.js          # 单页交互逻辑
│   ├── styles.css      # 页面样式
│   └── favicon.svg
├── tests/
│   └── test_app.py     # 后端集成测试（标准库 unittest）
├── data/               # 运行时创建，存放 SQLite 数据库
├── requirements.txt    # 无第三方依赖（仅作说明）
├── start.bat           # Windows 一键启动
├── start.sh            # macOS / Linux 启动脚本
└── README.md
```

## API 摘要

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/excerpts?q=&tag_id=` | 获取有效摘录，支持关键词与标签筛选 |
| `POST` | `/api/excerpts` | 新建摘录 |
| `GET` | `/api/excerpts/{id}` | 获取单条摘录 |
| `PUT` | `/api/excerpts/{id}` | 修改摘录 |
| `POST` | `/api/excerpts/{id}/delete` | 软删除，移入回收站 |
| `POST` | `/api/excerpts/{id}/restore` | 从回收站恢复 |
| `GET` | `/api/trash` | 回收站列表 |
| `GET` | `/api/tags` | 标签及使用次数 |
| `PUT` | `/api/tags/{id}` | 重命名标签 |
| `POST` | `/api/tags/{id}/merge` | 合并标签，参数 `target_id` |
| `GET` | `/api/stats` | 首页统计数据 |
| `GET` | `/api/export/markdown` | 导出全部 Markdown |
| `GET` | `/api/excerpts/{id}/export.txt` | 导出单条纯文本 |

## 测试

```bash
python -m unittest discover -s tests -v
```

测试使用临时数据库和随机端口，不会影响你的真实摘录。
