/* 拾页 · 前端应用（无框架、无构建步骤） */

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

const ICON = (name, className = "") =>
  `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const ROUTE_META = {
  home: { title: "我的书架", documentTitle: "拾页 · 阅读摘录库" },
  tags: { title: "标签整理", documentTitle: "标签整理 · 拾页" },
  trash: { title: "回收站", documentTitle: "回收站 · 拾页" },
};

const state = {
  route: null,
  stats: null,
  excerpts: [],
  tags: [],
  sources: [],
  trash: [],
  trashTotal: 0,
  search: "",
  activeTag: null,
  pendingTag: null,
  groupBySource: readPreference(),
};

let libraryToken = 0;
let searchTimer = null;
let composingSearch = false;

function readPreference() {
  try {
    return localStorage.getItem("shiyue.groupBySource") === "1";
  } catch {
    return false;
  }
}

function savePreference(value) {
  try {
    localStorage.setItem("shiyue.groupBySource", value ? "1" : "0");
  } catch {
    /* Preferences are optional; private browsing may refuse storage. */
  }
}

/* -------------------------------------------------------------------------- */
/*                                   Utilities                                */
/* -------------------------------------------------------------------------- */

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("zh-CN");
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatDateLong(date = new Date()) {
  const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
}

function formatCompactDate(value) {
  const date = parseDate(value);
  if (!date) return "";
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

function formatFullDateTime(value) {
  const date = parseDate(value);
  if (!date) return "";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function formatLibraryDate(value) {
  const date = parseDate(value);
  if (!date) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today - target) / 86_400_000);
  if (diff === 0) return `今天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (diff === 1) return "昨天";
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

function formatDeletedDate(value) {
  const date = parseDate(value);
  if (!date) return "";
  return `删除于 ${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function summarize(text, limit = 100) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  const characters = Array.from(normalized);
  if (characters.length <= limit) return normalized;
  return `${characters.slice(0, limit).join("")}…`;
}

function sourceInitial(source) {
  const cleaned = String(source || "")
    .replace(/^[《〈「『“‘"'\s]+/u, "")
    .trim();
  return Array.from(cleaned)[0] || "书";
}

function toneFor(value) {
  let hash = 0;
  for (const character of String(value || "")) {
    hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  }
  return hash % 6;
}

function isActiveFilter() {
  return Boolean(state.search.trim() || state.activeTag);
}

function currentSearchLabel() {
  return state.search.trim();
}

/* -------------------------------------------------------------------------- */
/*                                    API                                     */
/* -------------------------------------------------------------------------- */

async function request(path, options = {}) {
  const { method = "GET", body, signal } = options;
  const headers = {};
  const init = { method, signal, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    const networkError = new Error("无法连接到本地服务，请确认终端中的服务仍在运行。");
    networkError.cause = error;
    throw networkError;
  }

  const contentType = response.headers.get("content-type") || "";
  let payload = null;
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = new Error(payload?.error?.message || `请求失败（${response.status}）`);
    error.status = response.status;
    error.field = payload?.error?.field || null;
    error.code = payload?.error?.code || null;
    throw error;
  }

  return payload;
}

const api = {
  stats: () => request("/api/stats"),
  excerpts: ({ search = "", tagId = null } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (tagId) params.set("tagId", String(tagId));
    const suffix = params.toString() ? `?${params}` : "";
    return request(`/api/excerpts${suffix}`);
  },
  excerpt: (id) => request(`/api/excerpts/${id}`),
  createExcerpt: (payload) =>
    request("/api/excerpts", { method: "POST", body: payload }),
  updateExcerpt: (id, payload) =>
    request(`/api/excerpts/${id}`, { method: "PUT", body: payload }),
  deleteExcerpt: (id) => request(`/api/excerpts/${id}`, { method: "DELETE" }),
  restoreExcerpt: (id) =>
    request(`/api/excerpts/${id}/restore`, { method: "POST" }),
  trash: () => request("/api/trash"),
  tags: () => request("/api/tags"),
  sources: () => request("/api/sources"),
  renameTag: (id, name) =>
    request(`/api/tags/${id}`, { method: "PATCH", body: { name } }),
  mergeTag: (sourceId, targetId) =>
    request(`/api/tags/${sourceId}/merge`, {
      method: "POST",
      body: { targetId },
    }),
};

function download(path) {
  const anchor = document.createElement("a");
  anchor.href = path;
  anchor.download = "";
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/* -------------------------------------------------------------------------- */
/*                                 Data loading                               */
/* -------------------------------------------------------------------------- */

function routeFromHash() {
  const value = window.location.hash.replace(/^#\/?/, "").trim();
  return Object.hasOwn(ROUTE_META, value) ? value : "home";
}

function applyChrome({ stats, trashTotal } = {}) {
  if (stats) {
    state.stats = stats;
    $("#nav-count").textContent = formatNumber(stats.total);
    $("#nav-tag-count").textContent = formatNumber(stats.tags);
  }
  if (typeof trashTotal === "number") {
    state.trashTotal = trashTotal;
    const badge = $("#nav-trash-count");
    badge.textContent = formatNumber(trashTotal);
    badge.hidden = trashTotal === 0;
  }
}

function setNavigation() {
  const route = state.route || "home";
  $$(".nav-link[data-route]").forEach((link) => {
    const active = link.dataset.route === route;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  const meta = ROUTE_META[route] || ROUTE_META.home;
  $("#topbar-title").textContent = meta.title;
  document.title = meta.documentTitle;
}

async function loadHome() {
  if (state.route !== "home") return;
  clearTimeout(searchTimer);
  const token = ++libraryToken;
  renderHomeLoading();

  const params = {
    search: state.search.trim(),
    tagId: state.activeTag?.id || null,
  };

  try {
    const [stats, excerptsResult, tagsResult, trashResult, sourcesResult] =
      await Promise.all([
        api.stats(),
        api.excerpts(params),
        api.tags(),
        api.trash(),
        api.sources(),
      ]);

    if (token !== libraryToken || state.route !== "home") return;

    state.stats = stats;
    state.excerpts = excerptsResult.items || [];
    state.tags = tagsResult.items || [];
    state.sources = sourcesResult.items || [];
    state.trash = trashResult.items || [];
    state.trashTotal = trashResult.total || 0;
    applyChrome({ stats, trashTotal: state.trashTotal });
    renderHomePage();
  } catch (error) {
    if (token !== libraryToken || state.route !== "home") return;
    console.error(error);
    renderRouteError(error.message);
  }
}

async function loadTagsPage() {
  if (state.route !== "tags") return;
  const token = ++libraryToken;
  renderSecondaryLoading("tags");

  try {
    const [tagsResult, stats, trashResult] = await Promise.all([
      api.tags(),
      api.stats(),
      api.trash(),
    ]);
    if (token !== libraryToken || state.route !== "tags") return;

    state.tags = tagsResult.items || [];
    state.stats = stats;
    state.trashTotal = trashResult.total || 0;
    applyChrome({ stats, trashTotal: state.trashTotal });
    renderTagsPage();
  } catch (error) {
    if (token !== libraryToken || state.route !== "tags") return;
    console.error(error);
    renderRouteError(error.message);
  }
}

async function loadTrashPage() {
  if (state.route !== "trash") return;
  const token = ++libraryToken;
  renderSecondaryLoading("trash");

  try {
    const [trashResult, stats, tagsResult] = await Promise.all([
      api.trash(),
      api.stats(),
      api.tags(),
    ]);
    if (token !== libraryToken || state.route !== "trash") return;

    state.trash = trashResult.items || [];
    state.trashTotal = trashResult.total || 0;
    state.stats = stats;
    state.tags = tagsResult.items || [];
    applyChrome({ stats, trashTotal: state.trashTotal });
    renderTrashPage();
  } catch (error) {
    if (token !== libraryToken || state.route !== "trash") return;
    console.error(error);
    renderRouteError(error.message);
  }
}

async function reloadCurrentRoute() {
  if (state.route === "tags") return loadTagsPage();
  if (state.route === "trash") return loadTrashPage();
  return loadHome();
}

async function performSearch() {
  if (state.route !== "home") return;
  const results = $("#library-results");
  // A full-page load may have replaced the searchable surface while a
  // debounced keystroke was still pending. Never let that stale request
  // consume the load token or leave the loading page in place.
  if (!results) return;
  const token = ++libraryToken;
  updateLibraryHeading();
  results.classList.add("is-refreshing");
  results.setAttribute("aria-busy", "true");

  try {
    const data = await api.excerpts({
      search: state.search.trim(),
      tagId: state.activeTag?.id || null,
    });
    if (token !== libraryToken || state.route !== "home") return;
    state.excerpts = data.items || [];
    refreshLibraryDom();
  } catch (error) {
    if (token !== libraryToken || state.route !== "home") return;
    console.error(error);
    showToast(error.message, "error");
  } finally {
    const liveResults = $("#library-results");
    if (liveResults) {
      liveResults.classList.remove("is-refreshing");
      liveResults.removeAttribute("aria-busy");
    }
  }
}

/* -------------------------------------------------------------------------- */
/*                                  Rendering                                 */
/* -------------------------------------------------------------------------- */

function heroMarkup() {
  return `
    <section class="hero">
      <div>
        <p class="eyebrow">Personal reading archive</p>
        <h1>把读过的，<em>留下来</em>。</h1>
        <p class="hero-lede">
          收藏那些让你停顿的句子，记下彼时彼刻的想法。日子久了，
          这里会长成一张只属于你的阅读地图。
        </p>
      </div>
      <p class="hero-date">
        ${ICON("calendar")}
        <span>${formatDateLong()}</span>
        <span class="hero-date-note">宜重读</span>
      </p>
    </section>
  `;
}

function statCard({ label, value, foot, icon, featured = false }) {
  return `
    <article class="stat-card${featured ? " stat-card--featured" : ""}">
      <div class="stat-top">
        <span class="stat-label">${label}</span>
        <span class="stat-icon">${ICON(icon)}</span>
      </div>
      <p class="stat-value">${formatNumber(value)}</p>
      <p class="stat-foot">${foot}</p>
    </article>
  `;
}

function statsMarkup() {
  const stats = state.stats || { total: 0, sources: 0, tags: 0, recent7: 0, topTags: [] };
  return `
    <div class="stats-grid">
      ${statCard({
        label: "已保存摘录",
        value: stats.total,
        foot: "每一页，都是一次停留",
        icon: "book",
        featured: true,
      })}
      ${statCard({
        label: "阅读来源",
        value: stats.sources,
        foot: "书、文章与更多",
        icon: "layers",
      })}
      ${statCard({
        label: "使用中的标签",
        value: stats.tags,
        foot: "为记忆留下索引",
        icon: "tag",
      })}
      ${statCard({
        label: "最近 7 天",
        value: stats.recent7,
        foot: "新加入书架的摘录",
        icon: "clock",
      })}
    </div>
  `;
}

function tagBandMarkup() {
  const topTags = state.stats?.topTags || [];
  return `
    <div class="tag-band">
      <span class="tag-band-label">${ICON("spark")} 常读标签</span>
      <div class="tag-band-list">
        ${
          topTags.length
            ? topTags
                .map(
                  (tag) => `
                    <button
                      class="top-tag"
                      type="button"
                      data-action="filter-tag"
                      data-tag-id="${tag.id}"
                      data-tag-name="${esc(tag.name)}"
                    >
                      <span>${esc(tag.name)}</span>
                      <span class="top-tag-count">${formatNumber(tag.usageCount)}</span>
                    </button>
                  `,
                )
                .join("")
            : `<span class="tag-band-empty">还没有标签。新建摘录时，可以顺手写下几个关键词。</span>`
        }
      </div>
    </div>
  `;
}

function tagChipMarkup(tag, { clickable = true } = {}) {
  const tone = toneFor(tag.name);
  if (!clickable) {
    return `<span class="tag-chip tone-${tone}"><span class="tag-hash">#</span>${esc(
      tag.name,
    )}</span>`;
  }
  return `
    <button
      class="tag-chip tone-${tone}"
      type="button"
      data-action="filter-tag"
      data-tag-id="${tag.id}"
      data-tag-name="${esc(tag.name)}"
      title="筛选标签：${esc(tag.name)}"
    ><span class="tag-hash">#</span>${esc(tag.name)}</button>
  `;
}

function bylineMarkup(excerpt) {
  const parts = [];
  if (excerpt.author) parts.push(excerpt.author);
  if (excerpt.location) parts.push(excerpt.location);
  return parts.length ? parts.map(esc).join('<span class="byline-separator">·</span>') : "作者未注明";
}

function excerptCardMarkup(excerpt) {
  const tags = excerpt.tags || [];
  const visibleTags = tags.slice(0, 3);
  const hiddenTagCount = Math.max(0, tags.length - visibleTags.length);
  const summary = summarize(excerpt.content, 100);
  const thoughtPreview = excerpt.thoughts ? summarize(excerpt.thoughts, 42) : "";
  const source = excerpt.source || "";
  const tone = toneFor(source);

  return `
    <article class="excerpt-card" data-excerpt-id="${excerpt.id}">
      <div class="card-top">
        <span class="source-avatar tone-${tone}" aria-hidden="true">${esc(
          sourceInitial(source),
        )}</span>
        <div class="source-copy">
          <p class="card-source" title="${esc(source)}">${esc(source)}</p>
          <p class="card-byline">${bylineMarkup(excerpt)}</p>
        </div>
        <div class="card-actions" aria-label="摘录操作">
          <button
            class="icon-button"
            type="button"
            data-action="edit-excerpt"
            data-id="${excerpt.id}"
            title="编辑摘录"
            aria-label="编辑摘录"
          >${ICON("edit")}</button>
          <button
            class="icon-button"
            type="button"
            data-action="export-excerpt"
            data-id="${excerpt.id}"
            title="导出为纯文本"
            aria-label="导出为纯文本"
          >${ICON("download")}</button>
          <button
            class="icon-button danger-action"
            type="button"
            data-action="delete-excerpt"
            data-id="${excerpt.id}"
            title="移入回收站"
            aria-label="移入回收站"
          >${ICON("trash")}</button>
        </div>
      </div>

      <div
        class="excerpt-body"
        role="button"
        tabindex="0"
        data-action="open-excerpt"
        data-id="${excerpt.id}"
        aria-label="阅读「${esc(source)}」的完整摘录"
      >${esc(summary)}</div>

      ${
        thoughtPreview
          ? `<div class="thought-flag">
               ${ICON("quote")}
               <span>有感</span>
               <span class="thought-preview">${esc(thoughtPreview)}</span>
             </div>`
          : ""
      }

      <footer class="card-footer">
        <div class="card-tags">
          ${
            visibleTags.length
              ? visibleTags.map((tag) => tagChipMarkup(tag)).join("")
              : `<span class="no-tags">未添加标签</span>`
          }
          ${
            hiddenTagCount
              ? `<button
                   type="button"
                   class="tag-chip tag-chip--more"
                   data-action="open-excerpt"
                   data-id="${excerpt.id}"
                   aria-label="还有 ${hiddenTagCount} 个标签，打开摘录查看"
                 >+${hiddenTagCount}</button>`
              : ""
          }
        </div>
        <time
          class="card-date"
          datetime="${esc(excerpt.createdAt)}"
          title="${esc(formatFullDateTime(excerpt.createdAt))}"
        >${esc(formatLibraryDate(excerpt.createdAt))}</time>
      </footer>
    </article>
  `;
}

function emptyLibraryMarkup() {
  return `
    <div class="empty-state">
      <span class="empty-icon">${ICON("book")}</span>
      <h3>书架还空着</h3>
      <p>从今天读到的一句话开始吧。它会自动拥有时间，也可以在以后被修改、整理和重新找到。</p>
      <div class="empty-actions">
        <button class="button button-primary" type="button" data-action="new-excerpt">
          ${ICON("plus")} 写下第一条摘录
        </button>
      </div>
    </div>
  `;
}

function noResultsMarkup() {
  const query = currentSearchLabel();
  const tag = state.activeTag;
  let description = "换一个关键词试试，或清空筛选查看全部摘录。";
  if (query && tag) description = `没有找到同时包含「${query}」和标签「${tag.name}」的摘录。`;
  else if (query) description = `没有找到与「${query}」相关的摘录，搜索会匹配正文、来源和感想。`;
  else if (tag) description = `标签「${tag.name}」下暂时没有摘录。`;

  return `
    <div class="empty-state">
      <span class="empty-icon">${ICON("search")}</span>
      <h3>没有找到</h3>
      <p>${esc(description)}</p>
      <div class="empty-actions">
        <button class="button button-quiet" type="button" data-action="reset-filters">
          清除筛选
        </button>
        <button class="button button-primary" type="button" data-action="new-excerpt">
          ${ICON("plus")} 新建摘录
        </button>
      </div>
    </div>
  `;
}

function groupedResultsMarkup(excerpts) {
  const groups = new Map();
  for (const excerpt of excerpts) {
    if (!groups.has(excerpt.source)) groups.set(excerpt.source, []);
    groups.get(excerpt.source).push(excerpt);
  }

  return `
    <div class="group-stack">
      ${[...groups.entries()]
        .map(([source, items]) => {
          const tone = toneFor(source);
          return `
            <section class="source-group" aria-label="来源：${esc(source)}">
              <div class="source-group-head">
                <span class="source-avatar tone-${tone}" aria-hidden="true">${esc(
                  sourceInitial(source),
                )}</span>
                <div class="source-group-title">
                  <h3>${esc(source)}</h3>
                  <span class="source-group-count">${items.length} 条摘录</span>
                </div>
                <span class="source-group-line" aria-hidden="true"></span>
              </div>
              <div class="excerpt-grid">
                ${items.map(excerptCardMarkup).join("")}
              </div>
            </section>
          `;
        })
        .join("")}
    </div>
  `;
}

function resultsMarkup() {
  if (!state.excerpts.length) {
    return isActiveFilter() ? noResultsMarkup() : emptyLibraryMarkup();
  }
  if (state.groupBySource) return groupedResultsMarkup(state.excerpts);
  return `<div class="excerpt-grid">${state.excerpts.map(excerptCardMarkup).join("")}</div>`;
}

function currentLibraryTitle() {
  if (state.activeTag) return `标签「${state.activeTag.name}」`;
  if (currentSearchLabel()) return "搜索结果";
  return "全部摘录";
}

function resultsSummaryText() {
  if (state.activeTag) return "标签筛选 · 按创建时间由新到旧";
  if (currentSearchLabel()) return "搜索结果 · 按创建时间由新到旧";
  return "按创建时间由新到旧";
}

function libraryFilterRowMarkup() {
  return `
    ${
      state.activeTag
        ? `<span class="filter-label">正在筛选</span>
           <span class="active-filter">
             <span>#${esc(state.activeTag.name)}</span>
             <button type="button" data-action="clear-tag-filter" aria-label="清除标签筛选">
               ${ICON("x")}
             </button>
           </span>`
        : ""
    }
    <span class="results-summary" id="results-summary">${resultsSummaryText()}</span>
  `;
}

function homePageMarkup() {
  const resultCount = state.excerpts.length;
  return `
    <div class="page-view">
      ${heroMarkup()}
      ${statsMarkup()}
      ${tagBandMarkup()}

      <section class="library-section" aria-labelledby="library-title">
        <div class="library-head">
          <div>
            <div class="library-heading">
              <h2 id="library-title">${esc(currentLibraryTitle())}</h2>
              <span class="heading-count" id="results-count">${formatNumber(
                resultCount,
              )} 条</span>
            </div>
            <p class="library-subtitle">点击标签可以快速筛选；按来源分组，能看见同一本书留下的所有片段。</p>
          </div>
          <div class="toolbar">
            <div class="search-field">
              ${ICON("search", "search-icon")}
              <label class="sr-only" for="search-input">搜索摘录</label>
              <input
                id="search-input"
                type="search"
                value="${esc(state.search)}"
                placeholder="搜索正文、来源或感想…"
                autocomplete="off"
                spellcheck="false"
              >
              <button
                class="icon-button search-clear"
                type="button"
                data-action="clear-search"
                aria-label="清空搜索"
                ${state.search ? "" : "hidden"}
              >${ICON("x")}</button>
            </div>
            <div class="view-switch" role="group" aria-label="展示方式">
              <button
                type="button"
                data-action="set-view"
                data-view="grid"
                class="${state.groupBySource ? "" : "active"}"
                aria-pressed="${state.groupBySource ? "false" : "true"}"
                aria-label="使用卡片视图"
                title="卡片视图"
              >${ICON("file")}<span>卡片</span></button>
              <button
                type="button"
                data-action="set-view"
                data-view="source"
                class="${state.groupBySource ? "active" : ""}"
                aria-pressed="${state.groupBySource ? "true" : "false"}"
                aria-label="按来源分组"
                title="按来源分组"
              >${ICON("layers")}<span>按来源</span></button>
            </div>
          </div>
        </div>

        <div class="filter-row" id="filter-row">${libraryFilterRowMarkup()}</div>
        <div id="library-results" aria-live="polite">${resultsMarkup()}</div>
      </section>
    </div>
  `;
}

function renderHomePage() {
  $("#page-content").innerHTML = homePageMarkup();
}

function renderHomeLoading() {
  $("#page-content").innerHTML = `
    <div class="page-view">
      ${heroMarkup()}
      <div class="loading-block">
        <span class="loader-ring" aria-hidden="true"></span>
        <p>正在翻阅你的书架…</p>
      </div>
    </div>
  `;
}

function renderSecondaryLoading(kind) {
  const headings = {
    tags: { kicker: "Tag index", title: "标签整理", copy: "重命名或合并标签，所有关联摘录会同步更新。" },
    trash: { kicker: "Recycle bin", title: "回收站", copy: "删除的摘录会保留在这里，随时可以恢复。" },
  };
  const heading = headings[kind];
  $("#page-content").innerHTML = `
    <div class="page-view">
      <header class="page-heading">
        <div>
          <p class="eyebrow">${heading.kicker}</p>
          <h1>${heading.title}</h1>
          <p>${heading.copy}</p>
        </div>
      </header>
      <div class="loading-block">
        <span class="loader-ring" aria-hidden="true"></span>
        <p>正在整理…</p>
      </div>
    </div>
  `;
}

function renderRouteError(message) {
  $("#page-content").innerHTML = `
    <div class="page-view">
      <div class="empty-state">
        <span class="empty-icon">${ICON("alert")}</span>
        <h3>暂时打不开书架</h3>
        <p>${esc(message || "发生了意外错误，请稍后再试。")}</p>
        <div class="empty-actions">
          <button class="button button-primary" type="button" data-action="retry-load">
            重新加载
          </button>
        </div>
      </div>
    </div>
  `;
}

function updateLibraryHeading() {
  const title = $("#library-title");
  const count = $("#results-count");
  const summary = $("#results-summary");
  if (title) title.textContent = currentLibraryTitle();
  if (count) count.textContent = `${formatNumber(state.excerpts.length)} 条`;
  if (summary) summary.textContent = resultsSummaryText();
}

function refreshLibraryDom() {
  const container = $("#library-results");
  if (container) container.innerHTML = resultsMarkup();
  updateLibraryHeading();

  $$(".view-switch button").forEach((button) => {
    const active =
      (button.dataset.view === "source") === Boolean(state.groupBySource);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function tagsPageMarkup() {
  const tags = state.tags;
  const maxUsage = Math.max(1, ...tags.map((tag) => tag.usageCount));

  return `
    <div class="page-view">
      <header class="page-heading">
        <div>
          <p class="eyebrow">Tag index</p>
          <h1>标签整理</h1>
          <p>标签是摘录之间的暗线。点击标签名可查看对应摘录；重命名或合并时，所有关联摘录都会同步更新，不会丢失任何一条记录。</p>
        </div>
        <div class="page-heading-meta">
          共 <span class="heading-stat">${formatNumber(tags.length)}</span> 个使用中的标签
        </div>
      </header>

      ${
        tags.length
          ? `
            <section class="tag-table-card" aria-label="标签列表">
              <div class="tag-table-head">
                <span>标签</span>
                <span>引用次数</span>
                <span class="tag-actions-head">操作</span>
              </div>
              ${tags
                .map((tag, index) => {
                  const percent = Math.max(5, Math.round((tag.usageCount / maxUsage) * 100));
                  const tone = toneFor(tag.name);
                  return `
                    <div class="tag-row">
                      <div class="tag-identity">
                        <span class="tag-swatch tone-${tone}" aria-hidden="true">#</span>
                        <div>
                          <button
                            class="tag-name tag-name-button"
                            type="button"
                            data-action="browse-tag"
                            data-tag-id="${tag.id}"
                            data-tag-name="${esc(tag.name)}"
                            title="查看「${esc(tag.name)}」下的摘录"
                          >${esc(tag.name)}</button>
                          <div class="tag-order">${String(index + 1).padStart(2, "0")} / TAG</div>
                        </div>
                      </div>
                      <div class="tag-usage">
                        <div class="usage-bar" aria-hidden="true">
                          <span class="usage-bar-fill" style="width: ${percent}%"></span>
                        </div>
                        <span class="usage-count">${formatNumber(tag.usageCount)} 条</span>
                      </div>
                      <div class="tag-actions">
                        <button
                          class="tag-action"
                          type="button"
                          data-action="rename-tag"
                          data-id="${tag.id}"
                          aria-label="重命名标签 ${esc(tag.name)}"
                        >${ICON("edit")}<span>重命名</span></button>
                        <button
                          class="tag-action"
                          type="button"
                          data-action="merge-tag"
                          data-id="${tag.id}"
                          ${tags.length < 2 ? "disabled" : ""}
                          aria-label="合并标签 ${esc(tag.name)}"
                        >${ICON("merge")}<span>合并</span></button>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </section>
          `
          : `
            <div class="empty-state">
              <span class="empty-icon">${ICON("tag")}</span>
              <h3>还没有标签</h3>
              <p>新建或编辑摘录时，在标签栏用逗号分隔多个关键词。它们会自动出现在这里。</p>
              <div class="empty-actions">
                <button class="button button-primary" type="button" data-action="new-excerpt">
                  ${ICON("plus")} 新建摘录
                </button>
              </div>
            </div>
          `
      }
    </div>
  `;
}

function renderTagsPage() {
  $("#page-content").innerHTML = tagsPageMarkup();
}

function trashCardMarkup(excerpt) {
  const source = excerpt.source || "";
  const tags = excerpt.tags || [];
  return `
    <article class="trash-card" data-excerpt-id="${excerpt.id}">
      <div class="card-top">
        <span class="source-avatar tone-${toneFor(source)}" aria-hidden="true">${esc(
          sourceInitial(source),
        )}</span>
        <div class="source-copy">
          <p class="card-source" title="${esc(source)}">${esc(source)}</p>
          <p class="card-byline">${bylineMarkup(excerpt)}</p>
        </div>
      </div>
      <div class="excerpt-body">${esc(summarize(excerpt.content, 130))}</div>
      ${
        tags.length
          ? `<div class="card-tags">${tags
              .slice(0, 4)
              .map((tag) => tagChipMarkup(tag, { clickable: false }))
              .join("")}</div>`
          : ""
      }
      <div class="trash-card-foot">
        <span class="deleted-at">${esc(formatDeletedDate(excerpt.deletedAt))}</span>
        <button
          class="restore-button"
          type="button"
          data-action="restore-excerpt"
          data-id="${excerpt.id}"
        >${ICON("restore")} 恢复到书架</button>
      </div>
    </article>
  `;
}

function trashPageMarkup() {
  return `
    <div class="page-view">
      <header class="page-heading">
        <div>
          <p class="eyebrow">Recycle bin</p>
          <h1>回收站</h1>
          <p>这里保留着被移出书架的摘录。它们不会立刻从本地数据中消失，你可以随时将它们放回原处。</p>
        </div>
        <div class="page-heading-meta">
          <span class="heading-stat">${formatNumber(state.trash.length)}</span> 条待处理
        </div>
      </header>

      ${
        state.trash.length
          ? `
            <div class="trash-notice">
              ${ICON("alert")}
              <span>回收站中的摘录不会出现在首页统计、搜索和导出结果里。恢复后，原有标签会自动回来。</span>
            </div>
            <div class="trash-grid">
              ${state.trash.map(trashCardMarkup).join("")}
            </div>
          `
          : `
            <div class="empty-state">
              <span class="empty-icon">${ICON("trash")}</span>
              <h3>回收站是空的</h3>
              <p>被删除的摘录会暂时留在这里。现在书架很整洁，可以安心继续阅读。</p>
              <div class="empty-actions">
                <a class="button button-quiet" href="#/home">回到书架</a>
              </div>
            </div>
          `
      }
    </div>
  `;
}

function renderTrashPage() {
  $("#page-content").innerHTML = trashPageMarkup();
}

/* -------------------------------------------------------------------------- */
/*                                   Dialogs                                  */
/* -------------------------------------------------------------------------- */

function dialogShell({
  title,
  kicker = "",
  body,
  footer,
  small = false,
  formId = null,
  formClass = "",
  ariaLabel = "",
}) {
  const content = `
    <div class="modal-panel">
      <div class="modal-header">
        <div class="modal-heading">
          ${kicker ? `<p class="modal-kicker">${esc(kicker)}</p>` : ""}
          <h2 class="modal-title" id="modal-title">${esc(title)}</h2>
        </div>
        <button
          class="icon-button modal-close"
          type="button"
          data-action="close-modal"
          aria-label="关闭"
        >${ICON("x")}</button>
      </div>
      ${body}
      ${footer}
    </div>
  `;

  const inner = formId
    ? `<form id="${formId}" class="modal-form ${formClass}" novalidate>${content}</form>`
    : content;

  return `
    <dialog class="modal${small ? " modal--small" : ""}" aria-labelledby="modal-title" ${
      ariaLabel ? `aria-label="${esc(ariaLabel)}"` : ""
    }>
      ${inner}
    </dialog>
  `;
}

function showDialog(html) {
  closeModal();
  const root = $("#modal-root");
  root.innerHTML = html;
  const dialog = $("dialog", root);
  if (!dialog) return null;

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeModal();
  });
  dialog.addEventListener("close", () => {
    if (root.contains(dialog)) root.innerHTML = "";
  });
  dialog.showModal();
  requestAnimationFrame(() => {
    const autofocus = dialog.querySelector("[autofocus]");
    if (autofocus) autofocus.focus();
  });
  return dialog;
}

function closeModal() {
  const dialog = $("#modal-root dialog");
  if (dialog?.open) dialog.close();
  $("#modal-root").innerHTML = "";
}

function findExcerpt(id) {
  return state.excerpts.find((excerpt) => excerpt.id === Number(id));
}

function openExcerptForm(excerpt = null) {
  const editing = Boolean(excerpt);
  const tagNames = editing ? (excerpt.tags || []).map((tag) => tag.name).join(", ") : "";
  const content = editing ? excerpt.content : "";
  const source = editing ? excerpt.source : "";
  const author = editing ? excerpt.author : "";
  const location = editing ? excerpt.location : "";
  const thoughts = editing ? excerpt.thoughts : "";
  const sourceOptions = state.sources
    .slice(0, 20)
    .map((item) => `<option value="${esc(item.name)}"></option>`)
    .join("");
  const tagSuggestions = state.tags
    .slice(0, 10)
    .map(
      (tag) => `
        <button
          class="suggestion-tag"
          type="button"
          data-action="add-tag-suggestion"
          data-name="${esc(tag.name)}"
        >#${esc(tag.name)}</button>
      `,
    )
    .join("");

  const body = `
    <div class="modal-body">
      <div class="form-alert" role="alert" hidden></div>
      <div class="form-grid">
        <div class="field field--full" data-field="content">
          <label class="field-label" for="excerpt-content">
            摘录正文 <span class="required-mark">*</span>
          </label>
          <textarea
            class="content-input"
            id="excerpt-content"
            name="content"
            rows="5"
            maxlength="100000"
            placeholder="把让你停留的那段文字，放在这里…"
            autofocus
          >${esc(content)}</textarea>
          <span class="field-hint">支持多行文本；图标与换行都会原样保存。</span>
        </div>

        <div class="field" data-field="source">
          <label class="field-label" for="excerpt-source">
            资料来源 <span class="required-mark">*</span>
          </label>
          <input
            id="excerpt-source"
            name="source"
            type="text"
            maxlength="200"
            value="${esc(source)}"
            placeholder="书名或文章标题"
            list="source-suggestions"
            autocomplete="off"
          >
          <datalist id="source-suggestions">${sourceOptions}</datalist>
          <span class="field-hint">必填，会用于来源分组与导出。</span>
        </div>

        <div class="field" data-field="author">
          <label class="field-label" for="excerpt-author">
            作者 <span class="optional-mark">选填</span>
          </label>
          <input
            id="excerpt-author"
            name="author"
            type="text"
            maxlength="100"
            value="${esc(author)}"
            placeholder="作者或译者"
            autocomplete="off"
          >
        </div>

        <div class="field" data-field="location">
          <label class="field-label" for="excerpt-location">
            阅读位置 <span class="optional-mark">选填</span>
          </label>
          <input
            id="excerpt-location"
            name="location"
            type="text"
            maxlength="100"
            value="${esc(location)}"
            placeholder="页码、章节或段落"
            autocomplete="off"
          >
        </div>

        <div class="field" data-field="tags">
          <label class="field-label" for="excerpt-tags">
            分类标签 <span class="optional-mark">选填</span>
          </label>
          <div class="tag-input-wrap">
            <input
              id="excerpt-tags"
              name="tags"
              type="text"
              value="${esc(tagNames)}"
              placeholder="例如：心理学, 成长, 待重读"
              autocomplete="off"
            >
          </div>
          <span class="field-hint">用中文或英文逗号分隔，重复标签会自动复用。</span>
          ${
            tagSuggestions
              ? `<div class="tag-suggestions"><span class="suggestion-label">已有：</span>${tagSuggestions}</div>`
              : ""
          }
        </div>

        <div class="form-divider" aria-hidden="true"></div>

        <div class="field field--full thoughts-field" data-field="thoughts">
          <label class="field-label" for="excerpt-thoughts">
            阅读感想 <span class="optional-mark">选填</span>
          </label>
          <textarea
            id="excerpt-thoughts"
            name="thoughts"
            rows="3"
            maxlength="20000"
            placeholder="此刻的理解、联想或疑问……导出时会以引用块的形式附在摘录后面。"
          >${esc(thoughts)}</textarea>
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="modal-footer">
      <span class="modal-footer-note">正文和来源为必填项</span>
      <button class="button button-quiet" type="button" data-action="close-modal">取消</button>
      <button class="button button-primary" type="submit">
        ${ICON(editing ? "check" : "plus")} ${editing ? "保存修改" : "收藏摘录"}
      </button>
    </div>
  `;

  showDialog(
    dialogShell({
      title: editing ? "编辑摘录" : "新建摘录",
      kicker: editing ? "Edit excerpt" : "New excerpt",
      body,
      footer,
      formId: "excerpt-form",
      formClass: "excerpt-form",
    }),
  );

  const dialog = $("#modal-root dialog");
  dialog.dataset.excerptId = editing ? String(excerpt.id) : "";
}

function detailTagMarkup(tag) {
  return `
    <button
      class="tag-chip tone-${toneFor(tag.name)}"
      type="button"
      data-action="filter-tag"
      data-tag-id="${tag.id}"
      data-tag-name="${esc(tag.name)}"
    ><span class="tag-hash">#</span>${esc(tag.name)}</button>
  `;
}

function openDetail(excerptId) {
  const excerpt = findExcerpt(excerptId);
  if (!excerpt) {
    showToast("没有找到这条摘录。", "error");
    return;
  }

  const tags = excerpt.tags || [];
  const metadata = [];
  if (excerpt.author) metadata.push(["作者", excerpt.author]);
  if (excerpt.location) metadata.push(["位置", excerpt.location]);
  metadata.push(["收录于", formatFullDateTime(excerpt.createdAt)]);
  if (excerpt.updatedAt && excerpt.updatedAt !== excerpt.createdAt) {
    metadata.push(["最后修改", formatFullDateTime(excerpt.updatedAt)]);
  }

  const body = `
    <div class="modal-body">
      <div class="detail-source">
        <span class="source-avatar source-avatar--large tone-${toneFor(
          excerpt.source,
        )}" aria-hidden="true">${esc(sourceInitial(excerpt.source))}</span>
        <div>
          <p class="detail-source-name">${esc(excerpt.source)}</p>
          <p class="detail-source-meta">${esc(
            [excerpt.author, excerpt.location].filter(Boolean).join(" · ") ||
              "作者与阅读位置未注明",
          )}</p>
        </div>
      </div>

      <div class="detail-main">
        <div class="detail-quote-text">${esc(excerpt.content)}</div>

        ${
          excerpt.thoughts
            ? `<div class="detail-thoughts">
                 ${ICON("quote")}
                 <span class="detail-thoughts-label">我的感想</span>
                 ${esc(excerpt.thoughts)}
               </div>`
            : ""
        }

        ${
          tags.length
            ? `<div class="detail-meta-grid">
                 <span class="detail-meta-key">标签</span>
                 <span class="detail-tag-row">${tags.map(detailTagMarkup).join("")}</span>
               </div>`
            : ""
        }

        <div class="detail-meta-grid">
          ${metadata
            .map(
              ([key, value]) => `
                <span class="detail-meta-key">${esc(key)}</span>
                <span class="detail-meta-value">${esc(value)}</span>
              `,
            )
            .join("")}
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="modal-footer">
      <div class="detail-actions">
        <button
          class="button button-quiet"
          type="button"
          data-action="export-excerpt"
          data-id="${excerpt.id}"
          title="导出为纯文本"
          aria-label="导出为纯文本"
        >${ICON("download")} <span>导出</span></button>
        <button
          class="button button-quiet"
          type="button"
          data-action="delete-excerpt"
          data-id="${excerpt.id}"
          title="移入回收站"
          aria-label="移入回收站"
        >${ICON("trash")} <span>删除</span></button>
      </div>
      <button class="button button-quiet" type="button" data-action="close-modal">关闭</button>
      <button
        class="button button-primary"
        type="button"
        data-action="edit-excerpt"
        data-id="${excerpt.id}"
      >${ICON("edit")} 编辑摘录</button>
    </div>
  `;

  showDialog(
    dialogShell({
      title: "摘录详情",
      kicker: "Reading note",
      body,
      footer,
    }),
  );
}

function openDeleteConfirm(excerpt) {
  const body = `
    <div class="modal-body">
      <span class="confirm-icon">${ICON("trash")}</span>
      <div class="confirm-copy">
        确定将这条来自
        <strong>「${esc(excerpt.source)}」</strong>
        的摘录移入回收站吗？
        <br>
        它不会立刻从本地数据中删除，你可以在回收站里随时恢复。
      </div>
    </div>
  `;
  const footer = `
    <div class="modal-footer">
      <button class="button button-quiet" type="button" data-action="close-modal">取消</button>
      <button
        class="button button-danger"
        type="button"
        data-action="confirm-delete"
        data-id="${excerpt.id}"
      >${ICON("trash")} 移入回收站</button>
    </div>
  `;

  showDialog(
    dialogShell({
      title: "移入回收站？",
      kicker: "Soft delete",
      body,
      footer,
      small: true,
    }),
  );
}

function openRenameTag(tagId) {
  const tag = state.tags.find((item) => item.id === Number(tagId));
  if (!tag) {
    showToast("没有找到这个标签。", "error");
    return;
  }

  const body = `
    <div class="modal-body">
      <div class="form-alert" role="alert" hidden></div>
      <div class="field" data-field="name">
        <label class="field-label" for="tag-name-input">
          新的标签名称 <span class="required-mark">*</span>
        </label>
        <input
          id="tag-name-input"
          name="name"
          type="text"
          maxlength="40"
          value="${esc(tag.name)}"
          autocomplete="off"
          autofocus
        >
        <span class="field-hint">
          这个标签关联了 ${formatNumber(tag.usageCount)} 条摘录，重命名后它们会同步更新。
        </span>
      </div>
      <div class="confirm-copy">标签名称不区分大小写，若已有同名标签，可以改用它下面的「合并」操作。</div>
    </div>
  `;
  const footer = `
    <div class="modal-footer">
      <button class="button button-quiet" type="button" data-action="close-modal">取消</button>
      <button class="button button-primary" type="submit">${ICON("check")} 保存名称</button>
    </div>
  `;

  const dialog = showDialog(
    dialogShell({
      title: "重命名标签",
      kicker: "Rename tag",
      body,
      footer,
      small: true,
      formId: "tag-rename-form",
    }),
  );
  dialog.dataset.tagId = String(tag.id);
}

function openMergeTag(tagId) {
  const tag = state.tags.find((item) => item.id === Number(tagId));
  if (!tag) {
    showToast("没有找到这个标签。", "error");
    return;
  }

  const targets = state.tags.filter((item) => item.id !== tag.id);
  if (!targets.length) {
    showToast("至少需要两个标签才能进行合并。", "error");
    return;
  }

  const body = `
    <div class="modal-body">
      <div class="form-alert" role="alert" hidden></div>
      <div class="merge-preview">
        ${ICON("merge")}
        <span>
          将标签 <strong>#${esc(tag.name)}</strong>（${formatNumber(
            tag.usageCount,
          )} 条摘录）合并到另一个标签。合并后，原标签会被移除，关联摘录不会丢失。
        </span>
      </div>
      <div class="field merge-select" data-field="targetId">
        <label class="field-label" for="merge-target">
          合并到 <span class="required-mark">*</span>
        </label>
        <select id="merge-target" name="targetId">
          <option value="">选择一个目标标签</option>
          ${targets
            .map(
              (target) => `
                <option value="${target.id}">
                  ${esc(target.name)}（${formatNumber(target.usageCount)} 条）
                </option>
              `,
            )
            .join("")}
        </select>
        <span class="field-hint">如果某条摘录同时拥有这两个标签，不会产生重复关联。</span>
      </div>
    </div>
  `;
  const footer = `
    <div class="modal-footer">
      <button class="button button-quiet" type="button" data-action="close-modal">取消</button>
      <button class="button button-primary" type="submit">${ICON("merge")} 确认合并</button>
    </div>
  `;

  const dialog = showDialog(
    dialogShell({
      title: "合并标签",
      kicker: "Merge tags",
      body,
      footer,
      small: true,
      formId: "tag-merge-form",
    }),
  );
  dialog.dataset.tagId = String(tag.id);
}

/* -------------------------------------------------------------------------- */
/*                                   Actions                                  */
/* -------------------------------------------------------------------------- */

function toggleSidebar(force) {
  const shouldOpen =
    typeof force === "boolean" ? force : !document.body.classList.contains("sidebar-open");
  document.body.classList.toggle("sidebar-open", shouldOpen);
  $("#sidebar-scrim").hidden = !shouldOpen;
  $(".mobile-menu").setAttribute("aria-expanded", String(shouldOpen));
}

function closeSidebar() {
  if (document.body.classList.contains("sidebar-open")) toggleSidebar(false);
}

function clearSearch() {
  clearTimeout(searchTimer);
  state.search = "";
  const input = $("#search-input");
  if (input) input.value = "";
  const clear = $(".search-clear");
  if (clear) clear.hidden = true;
  performSearch();
}

function scheduleSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => performSearch(), 260);
}

async function applyTagFilter(tagId, tagName) {
  const canonical = state.tags.find((tag) => tag.id === Number(tagId));
  const tag = canonical || { id: Number(tagId), name: tagName || "标签" };
  if (!tag.id) return;
  state.search = "";
  closeModal();
  if (state.route !== "home") {
    state.pendingTag = { id: tag.id, name: tag.name };
    window.location.hash = "#/home";
    return;
  }
  state.pendingTag = null;
  state.activeTag = { id: tag.id, name: tag.name };
  await loadHome();
  requestAnimationFrame(() => {
    $("#library-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

async function browseTag(tagId, tagName) {
  const canonical = state.tags.find((tag) => tag.id === Number(tagId));
  const tag = canonical || { id: Number(tagId), name: tagName || "标签" };
  if (!tag.id) return;
  state.search = "";
  closeSidebar();
  if (state.route === "home") {
    await applyTagFilter(tag.id, tag.name);
  } else {
    state.pendingTag = { id: tag.id, name: tag.name };
    window.location.hash = "#/home";
  }
}

async function resetFilters() {
  state.search = "";
  state.activeTag = null;
  closeModal();
  await loadHome();
}

function setView(view) {
  state.groupBySource = view === "source";
  savePreference(state.groupBySource);
  refreshLibraryDom();
}

async function restoreExcerpt(button) {
  const id = Number(button.dataset.id);
  if (!id) return;
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `${ICON("restore")} 恢复中…`;
  try {
    const result = await api.restoreExcerpt(id);
    showToast(result.message || "摘录已恢复到书架。");
    await reloadCurrentRoute();
  } catch (error) {
    button.disabled = false;
    button.innerHTML = original;
    showToast(error.message, "error");
  }
}

async function confirmDelete(button) {
  const id = Number(button.dataset.id);
  if (!id) return;
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = "正在移入…";
  try {
    const result = await api.deleteExcerpt(id);
    closeModal();
    showToast(result.message || "摘录已移入回收站。");
    await reloadCurrentRoute();
  } catch (error) {
    button.disabled = false;
    button.innerHTML = original;
    showToast(error.message, "error");
  }
}

function clearFormErrors(form) {
  $$(".field.has-error", form).forEach((field) => {
    field.classList.remove("has-error");
    const error = $(".field-error", field);
    if (error) error.remove();
  });
  const alert = $(".form-alert", form);
  if (alert) {
    alert.hidden = true;
    alert.textContent = "";
  }
}

function setFieldError(form, fieldName, message) {
  const field = form.querySelector(`[data-field="${fieldName}"]`);
  if (!field) return;
  field.classList.add("has-error");
  let error = $(".field-error", field);
  if (!error) {
    error = document.createElement("p");
    error.className = "field-error";
    field.appendChild(error);
  }
  error.textContent = message;
}

function setFormAlert(form, message) {
  const alert = $(".form-alert", form);
  if (!alert) {
    showToast(message, "error");
    return;
  }
  alert.textContent = message;
  alert.hidden = false;
}

function setButtonBusy(button, busy, busyText = "处理中…") {
  if (!button) return;
  if (busy) {
    button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.textContent = busyText;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

async function handleExcerptSubmit(form) {
  clearFormErrors(form);
  const dialog = form.closest("dialog");
  const excerptId = Number(dialog?.dataset.excerptId || 0);
  const content = form.elements.content.value.trim();
  const source = form.elements.source.value.trim();

  if (!content) {
    setFieldError(form, "content", "请填写摘录正文。");
    form.elements.content.focus();
    return;
  }
  if (!source) {
    setFieldError(form, "source", "请填写资料来源。");
    form.elements.source.focus();
    return;
  }

  const submit = form.querySelector('button[type="submit"]');
  setButtonBusy(submit, true, excerptId ? "保存中…" : "收藏中…");

  const payload = {
    content: form.elements.content.value,
    source: form.elements.source.value,
    author: form.elements.author.value,
    location: form.elements.location.value,
    tags: form.elements.tags.value,
    thoughts: form.elements.thoughts.value,
  };

  try {
    if (excerptId) {
      await api.updateExcerpt(excerptId, payload);
      showToast("摘录已更新。");
    } else {
      await api.createExcerpt(payload);
      showToast("新的摘录已放进书架。");
    }
    closeModal();
    await reloadCurrentRoute();
  } catch (error) {
    setButtonBusy(submit, false);
    if (error.field) setFieldError(form, error.field, error.message);
    setFormAlert(form, error.message);
    if (!error.field) showToast(error.message, "error");
  }
}

async function handleRenameSubmit(form) {
  clearFormErrors(form);
  const dialog = form.closest("dialog");
  const tagId = Number(dialog?.dataset.tagId || 0);
  const name = form.elements.name.value.trim();
  if (!name) {
    setFieldError(form, "name", "标签名称不能为空。");
    form.elements.name.focus();
    return;
  }
  const submit = form.querySelector('button[type="submit"]');
  setButtonBusy(submit, true, "保存中…");
  try {
    const tag = await api.renameTag(tagId, name);
    closeModal();
    showToast(`标签已重命名为「${tag.name}」。`);
    await loadTagsPage();
  } catch (error) {
    setButtonBusy(submit, false);
    if (error.field === "name") setFieldError(form, "name", error.message);
    setFormAlert(form, error.message);
  }
}

async function handleMergeSubmit(form) {
  clearFormErrors(form);
  const dialog = form.closest("dialog");
  const sourceId = Number(dialog?.dataset.tagId || 0);
  const targetId = Number(form.elements.targetId.value);
  if (!targetId) {
    setFieldError(form, "targetId", "请选择一个目标标签。");
    form.elements.targetId.focus();
    return;
  }
  const submit = form.querySelector('button[type="submit"]');
  setButtonBusy(submit, true, "合并中…");
  try {
    const tag = await api.mergeTag(sourceId, targetId);
    closeModal();
    showToast(tag.message || `标签已合并到「${tag.name}」。`);
    await loadTagsPage();
  } catch (error) {
    setButtonBusy(submit, false);
    if (error.field === "targetId") setFieldError(form, "targetId", error.message);
    setFormAlert(form, error.message);
  }
}

async function handleRouteChange() {
  const nextRoute = routeFromHash();
  const changed = nextRoute !== state.route;

  if (changed) {
    clearTimeout(searchTimer);
    composingSearch = false;
    closeModal();
    closeSidebar();
    state.search = "";
    state.activeTag =
      nextRoute === "home" && state.pendingTag ? state.pendingTag : null;
    state.pendingTag = null;
    state.route = nextRoute;
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  setNavigation();

  if (nextRoute === "home") await loadHome();
  else if (nextRoute === "tags") await loadTagsPage();
  else await loadTrashPage();
}

/* -------------------------------------------------------------------------- */
/*                                   Toasts                                   */
/* -------------------------------------------------------------------------- */

function showToast(message, type = "success") {
  const region = $("#toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " toast--error" : ""}`;
  toast.insertAdjacentHTML("afterbegin", ICON(type === "error" ? "alert" : "check"));
  const text = document.createElement("span");
  text.textContent = message;
  toast.appendChild(text);
  region.appendChild(toast);

  while (region.children.length > 3) region.firstElementChild.remove();

  const duration = type === "error" ? 4800 : 3000;
  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 200);
  }, duration);
}

/* -------------------------------------------------------------------------- */
/*                                  Event wiring                              */
/* -------------------------------------------------------------------------- */

function findButtonAction(target) {
  return target.closest("[data-action]");
}

async function handleClick(event) {
  const navLink = event.target.closest(".nav-link");
  if (navLink) closeSidebar();

  const actionElement = findButtonAction(event.target);
  if (!actionElement) return;

  const action = actionElement.dataset.action;
  if (!action) return;

  if (actionElement.tagName === "BUTTON" || actionElement.tagName === "A") {
    event.preventDefault();
  }

  switch (action) {
    case "toggle-sidebar":
      toggleSidebar();
      break;
    case "close-sidebar":
      closeSidebar();
      break;
    case "new-excerpt":
      closeSidebar();
      openExcerptForm();
      break;
    case "open-excerpt":
      openDetail(Number(actionElement.dataset.id));
      break;
    case "edit-excerpt": {
      const excerpt = findExcerpt(actionElement.dataset.id);
      if (excerpt) openExcerptForm(excerpt);
      break;
    }
    case "delete-excerpt": {
      const excerpt = findExcerpt(actionElement.dataset.id);
      if (excerpt) {
        closeModal();
        openDeleteConfirm(excerpt);
      }
      break;
    }
    case "confirm-delete":
      await confirmDelete(actionElement);
      break;
    case "restore-excerpt":
      await restoreExcerpt(actionElement);
      break;
    case "export-all":
      download("/api/export/markdown");
      showToast("正在导出全部摘录…");
      break;
    case "export-excerpt": {
      const id = Number(actionElement.dataset.id);
      if (id) {
        download(`/api/excerpts/${id}/export`);
        showToast("正在导出这条摘录…");
      }
      break;
    }
    case "filter-tag":
      await applyTagFilter(actionElement.dataset.tagId, actionElement.dataset.tagName);
      break;
    case "browse-tag":
      await browseTag(actionElement.dataset.tagId, actionElement.dataset.tagName);
      break;
    case "clear-tag-filter":
      state.activeTag = null;
      await loadHome();
      break;
    case "clear-search":
      clearSearch();
      $("#search-input")?.focus();
      break;
    case "reset-filters":
      await resetFilters();
      break;
    case "set-view":
      setView(actionElement.dataset.view);
      break;
    case "retry-load":
      await reloadCurrentRoute();
      break;
    case "rename-tag":
      openRenameTag(actionElement.dataset.id);
      break;
    case "merge-tag":
      openMergeTag(actionElement.dataset.id);
      break;
    case "close-modal":
      closeModal();
      break;
    case "add-tag-suggestion": {
      const input = $("#excerpt-tags");
      if (!input) break;
      const name = actionElement.dataset.name || "";
      const existing = input.value
        .split(/[,，]/)
        .map((part) => part.trim().toLocaleLowerCase())
        .filter(Boolean);
      if (name && !existing.includes(name.toLocaleLowerCase())) {
        const separator = input.value.trim() ? ", " : "";
        input.value = `${input.value.trim()}${separator}${name}`;
        input.focus();
      }
      break;
    }
    default:
      break;
  }
}

function handleSearchInput(event) {
  if (event.target.id !== "search-input") return;
  state.search = event.target.value;
  const clear = $(".search-clear");
  if (clear) clear.hidden = !event.target.value;
  if (!composingSearch) scheduleSearch();
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    handleClick(event).catch((error) => {
      console.error(error);
      showToast(error.message || "操作失败，请稍后再试。", "error");
    });
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "search-input") {
      handleSearchInput(event);
      return;
    }
    const field = event.target.closest(".field.has-error");
    if (field) {
      field.classList.remove("has-error");
      const error = $(".field-error", field);
      if (error) error.remove();
    }
  });

  document.addEventListener("compositionstart", (event) => {
    if (event.target.id === "search-input") composingSearch = true;
  });

  document.addEventListener("compositionend", (event) => {
    if (event.target.id === "search-input") {
      composingSearch = false;
      scheduleSearch();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.target.id === "search-input" && event.key === "Enter") {
      event.preventDefault();
      clearTimeout(searchTimer);
      performSearch();
      return;
    }

    const openCard = event.target.closest('[data-action="open-excerpt"]');
    if (
      openCard &&
      (event.key === "Enter" || event.key === " ") &&
      event.target === openCard
    ) {
      event.preventDefault();
      openDetail(Number(openCard.dataset.id));
      return;
    }

    if (event.key === "Escape" && document.body.classList.contains("sidebar-open")) {
      closeSidebar();
    }
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.id === "excerpt-form") {
      event.preventDefault();
      handleExcerptSubmit(form).catch((error) => {
        console.error(error);
        showToast(error.message || "保存失败。", "error");
      });
    } else if (form.id === "tag-rename-form") {
      event.preventDefault();
      handleRenameSubmit(form).catch((error) => {
        console.error(error);
        showToast(error.message || "重命名失败。", "error");
      });
    } else if (form.id === "tag-merge-form") {
      event.preventDefault();
      handleMergeSubmit(form).catch((error) => {
        console.error(error);
        showToast(error.message || "合并失败。", "error");
      });
    }
  });

  $("#sidebar-scrim").addEventListener("click", closeSidebar);
  window.addEventListener("hashchange", () => {
    handleRouteChange().catch((error) => {
      console.error(error);
      renderRouteError(error.message);
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 960) closeSidebar();
  });
}

function init() {
  bindEvents();
  handleRouteChange().catch((error) => {
    console.error(error);
    renderRouteError(error.message);
  });
}

init();
