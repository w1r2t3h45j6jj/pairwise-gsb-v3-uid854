# 拾页 · 本地阅读摘录库

一个安静、私人的阅读摘录管理 Web 应用。它只运行在你的电脑上，没有账号、没有云同步，也没有任何第三方依赖。所有摘录都保存在本地 SQLite 数据库中。

## 快速开始

需要 Python 3.10 或更高版本（项目只使用 Python 标准库）。

```bash
python server.py
```

然后打开 <http://127.0.0.1:8000>。

Windows 下也可以直接双击 `start.bat`，它会启动服务并自动打开浏览器。

常用参数：

```bash
python server.py --port 9000     # 更换端口
python server.py --open          # 启动后自动打开浏览器
python server.py --db ./my.db    # 指定数据库文件
python server.py --host 0.0.0.0  # 允许局域网访问（默认仅本机）
```

按 `Ctrl+C` 停止服务。

## 功能

### 摘录

- 新建、编辑阅读摘录，正文与来源为必填项，空白内容不会保存。
- 自动记录创建时间；可选填写作者、页码/章节、来源标签和个人感想。
- 标签支持用中文逗号或英文逗号一次输入多个。
- 删除采用软删除：摘录进入回收站，数据库记录仍在，可随时恢复。
- 首页按创建时间由新到旧展示，超过 100 字的正文显示前 100 字摘要。
- 点击任意标签，可筛选出拥有该标签的全部摘录。
- 关键词搜索同时匹配摘录正文、来源名称和阅读感想。
- 支持按书籍或文章名称分组展示。

### 标签

- 独立的标签管理页，展示使用次数并自高到低排列。
- 标签名称不区分大小写；创建时遇到同名标签会复用，不会重复生成。
- 重命名标签时，所有关联摘录自动同步。
- 合并标签时，关联关系会以去重方式迁移，同一条摘录不会重复关联同一个标签。

### 导出

- 首页或侧栏可一键导出全部摘录为 Markdown 文件，按来源分组。
- 每条摘录的卡片和详情中都可以单独导出为纯文本。
- 有个人感想时，感想会以 Markdown 引用块（`>`）附在正文之后。
- 下载响应统一使用 UTF-8 编码，并带有 `charset=utf-8` 与兼容中文文件名的响应头。

### 数据概览

首页顶部统计直接查询数据库，包括：

- 已保存摘录总数
- 不同阅读来源数
- 当前使用中的标签数
- 最近 7 天新增摘录数
- 使用频率最高的 3 个标签

回收站中的摘录不会计入这些统计。

## 数据存储

默认数据库位置：

```text
data/library.db
```

首次启动时自动创建。若要在文件层面备份，请先停止服务，再复制整个 `data/` 目录（SQLite WAL 模式会同时生成 `library.db-wal` 与 `library.db-shm`）；也可以随时使用导出功能生成可读的 Markdown 备份。

数据库使用 SQLite 关系模型：

- `excerpts`：摘录主表，`deleted_at` 实现软删除
- `tags`：标签表，`name_key` 为 casefold 后的唯一键
- `excerpt_tags`：多对多关联表，复合主键天然避免重复关联

删除摘录不会删除标签关联，因此恢复时会保留原来的标签。

## 测试

```bash
python -m unittest discover -s tests -v
```

测试覆盖必填校验、软删除与恢复、动态统计、搜索、标签复用/重命名/合并、Markdown 与纯文本导出，以及主要 HTTP API 流程。

## 项目结构

```text
server.py              # 零依赖 HTTP 服务与 JSON API
shiyue/db.py           # SQLite 数据层与业务规则
shiyue/export.py       # Markdown / 纯文本导出
public/index.html      # 应用外壳
public/styles.css      # 视觉样式与响应式布局
public/js/app.js       # 无构建步骤的前端应用
tests/test_library.py  # 单元测试 + API 集成测试
start.bat              # Windows 一键启动
run.sh                 # macOS / Linux 启动脚本
```

## 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/excerpts?search=&tagId=` | 查询摘录，支持搜索与标签筛选 |
| `POST` | `/api/excerpts` | 新建摘录 |
| `PUT` | `/api/excerpts/:id` | 编辑摘录 |
| `DELETE` | `/api/excerpts/:id` | 软删除 |
| `POST` | `/api/excerpts/:id/restore` | 从回收站恢复 |
| `GET` | `/api/trash` | 回收站列表 |
| `GET` | `/api/tags` | 标签及使用次数 |
| `PATCH` | `/api/tags/:id` | 重命名标签 |
| `POST` | `/api/tags/:id/merge` | 合并标签 |
| `GET` | `/api/stats` | 首页动态统计 |
| `GET` | `/api/export/markdown` | 导出全部摘录 |
| `GET` | `/api/excerpts/:id/export` | 导出单条摘录 |

## 隐私

服务默认只监听 `127.0.0.1`，局域网内其他设备无法访问。应用不加载任何外部字体、脚本、统计代码，也不向任何服务器发送数据。

> 若使用 `--host 0.0.0.0` 开放局域网访问，请注意应用没有登录与密码，只应在自己信任的网络中使用。
