'use strict';

(() => {
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const toastRoot = document.getElementById('toast-root');

  const ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none"><circle cx="10.8" cy="10.8" r="6.6" stroke="currentColor" stroke-width="1.7"/><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4.5 20h15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none"><path d="m14.5 5.5 4 4M4.5 19.5l1-5L16.7 3.3a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2L9.5 18.5l-5 1Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V4.8c0-.7.5-1.3 1.2-1.3h3.6c.7 0 1.2.6 1.2 1.3V7M6.5 7l.8 12.1c0 .8.7 1.4 1.5 1.4h6.4c.8 0 1.5-.6 1.5-1.4L17.5 7M10 11v6M14 11v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    restore: '<svg viewBox="0 0 24 24" fill="none"><path d="M4.5 10.2A8 8 0 1 1 6 16.9M4.5 5v5.2H9.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 5.3c2.9-1 5.9-.7 8.5 1 2.6-1.7 5.6-2 8.5-1v14c-2.9-1-5.9-.7-8.5 1-2.6-1.7-5.6-2-8.5-1v-14Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 6.3v14" stroke="currentColor" stroke-width="1.6"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none"><path d="m20.1 13.1-7 7a1.8 1.8 0 0 1-2.5 0L3.8 13.3a1.8 1.8 0 0 1-.5-1.2V4.7c0-1 .8-1.8 1.8-1.8h7.4c.5 0 .9.2 1.2.5l6.4 6.4c.7.7.7 1.8 0 2.5Z" stroke="currentColor" stroke-width="1.6"/><circle cx="8.4" cy="8.4" r="1.35" fill="currentColor"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.5 6.2c-3.2 1.2-5 3.7-5 7.6v4h5.8v-5.6H7.1c.2-1.7 1.2-2.9 3.1-3.6L9.5 6.2Zm9 0c-3.2 1.2-5 3.7-5 7.6v4h5.8v-5.6h-3.2c.2-1.7 1.2-2.9 3.1-3.6l-.7-2.4Z"/></svg>',
    group: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 5.5h6.2c.8 0 1.5.7 1.5 1.5v11.5H5.5c-.8 0-1.5-.7-1.5-1.5V5.5ZM11.7 9h8.3v9c0 .8-.7 1.5-1.5 1.5h-6.8V9Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none"><path d="M8.5 6h11M8.5 12h11M8.5 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    merge: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 5h3c3.3 0 5 1.7 5 5v4c0 3.3 1.7 5 5 5h1M15 15.5l3.5 3.5-3.5 3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m18.5 5 3.5 3.5-3.5 3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 5H5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 12h15m0 0-5-5m5 5-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.8" y="5.5" width="16.4" height="14.7" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M8 3.5v4M16 3.5v4M3.8 10.2h16.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.2V12l3.2 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    layers: '<svg viewBox="0 0 24 24" fill="none"><path d="m12 3.5 8.5 4.7L12 12.9 3.5 8.2 12 3.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m4 12 8 4.4 8-4.4M4 15.8l8 4.4 8-4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" fill="none"><path d="m6.5 9.3 5.5 5.4 5.5-5.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none"><path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 8v5M12 16.3v.1M10.3 4.4 3.2 17a2 2 0 0 0 1.7 3h14.2a2 2 0 0 0 1.7-3L13.7 4.4a2 2 0 0 0-3.4 0Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none"><path d="M19.7 9.4A8.2 8.2 0 1 0 20 14M19.7 4.5v4.9h-4.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 3.5h7l5 5v12H6v-17ZM13 3.5v5h5M9 13h6M9 16.5h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none"><path d="M20 4.5C12 4.2 5.5 7.5 4.4 13.2c-.7 3.5 1.8 6.2 5.2 5.8 5.5-.7 8.8-6.6 10.4-14.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 20c2.2-4.1 5-7.1 9.2-9.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  };

  const state = {
    route: 'home',
    renderToken: 0,
    resultSeq: 0,
    searchTimer: null,
    stats: null,
    tags: [],
    excerpts: [],
    excerptMap: new Map(),
    trash: [],
    query: '',
    activeTag: null,
    viewMode: 'list',
  };

  try {
    const savedView = localStorage.getItem('shiye-view-mode');
    if (savedView === 'source' || savedView === 'list') state.viewMode = savedView;
  } catch (_) {
    // localStorage may be disabled; the default view still works.
  }

  // ---------- small helpers ----------

  function icon(name, extraClass = '') {
    return `<span class="icon ${extraClass}" aria-hidden="true">${ICONS[name] || ''}</span>`;
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character]));
  }

  function escapeAttribute(value) {
    return escapeHTML(value).replace(/\n/g, ' ');
  }

  function numberLabel(value) {
    return new Intl.NumberFormat('zh-CN').format(Number(value) || 0);
  }

  function parseDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function dateBits(value) {
    const date = parseDate(value);
    if (!date) return { short: '', full: '', datetime: '' };
    const now = new Date();
    const monthDay = `${date.getMonth() + 1}月${date.getDate()}日`;
    const short = date.getFullYear() === now.getFullYear()
      ? monthDay
      : `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
    const full = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return { short, full, datetime: date.toISOString() };
  }

  function todayLabel() {
    return new Intl.DateTimeFormat('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date());
  }

  function greeting() {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '午间好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  function truncateText(value, limit = 100) {
    const normalized = String(value ?? '').replace(/\s+/g, ' ').trim();
    const characters = Array.from(normalized);
    return {
      text: characters.slice(0, limit).join(''),
      truncated: characters.length > limit,
    };
  }

  function sourceInitial(source) {
    const characters = Array.from(String(source || '').trim());
    return characters.find((character) => !/[《》「」『』“”"'（(【\s]/.test(character)) || characters[0] || '书';
  }

  function errorMessage(error) {
    if (error instanceof TypeError) return '无法连接本地服务，请确认程序仍在运行。';
    return error?.message || '发生了一点问题，请稍后重试。';
  }

  function selectedTagById(id) {
    return state.tags.find((tag) => tag.id === Number(id))
      || (state.stats?.top_tags || []).find((tag) => tag.id === Number(id))
      || null;
  }

  function setRouteTitle(route) {
    const titles = {
      home: '拾页 · 阅读摘录',
      tags: '标签管理 · 拾页',
      trash: '回收站 · 拾页',
    };
    document.title = titles[route] || titles.home;
  }

  function setActiveNav(route) {
    document.querySelectorAll('[data-nav]').forEach((link) => {
      if (link.dataset.nav === route) {
        link.setAttribute('aria-current', 'page');
        link.classList.add('is-active');
      } else {
        link.removeAttribute('aria-current');
        link.classList.remove('is-active');
      }
    });
  }

  function currentRouteName() {
    const raw = (window.location.hash || '#/').replace(/^#/, '').replace(/^\/+|\/+$/g, '');
    if (raw === 'tags') return 'tags';
    if (raw === 'trash') return 'trash';
    return 'home';
  }

  async function api(path, options = {}) {
    const requestOptions = { ...options };
    const headers = new Headers(requestOptions.headers || {});
    if (requestOptions.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json; charset=utf-8');
    }
    headers.set('Accept', 'application/json');
    requestOptions.headers = headers;

    const response = await fetch(path, requestOptions);
    let payload = null;
    try {
      payload = await response.json();
    } catch (_) {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(payload?.error || `请求失败（${response.status}）`);
    }
    return payload;
  }

  function showToast(message, type = 'success') {
    while (toastRoot.children.length >= 4) {
      toastRoot.firstElementChild?.remove();
    }
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = `${icon(type === 'error' ? 'alert' : 'check')}<span>${escapeHTML(message)}</span>`;
    toastRoot.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    window.setTimeout(() => {
      toast.classList.remove('is-visible');
      window.setTimeout(() => toast.remove(), 280);
    }, 3200);
  }

  function triggerDownload(path) {
    const anchor = document.createElement('a');
    anchor.href = path;
    anchor.download = '';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    showToast('正在准备下载…');
  }

  function showRouteLoader(message = '正在翻开书页…') {
    app.innerHTML = `
      <div class="route-loader" aria-label="${escapeAttribute(message)}">
        <span class="loader-mark"></span>
        <p>${escapeHTML(message)}</p>
      </div>
    `;
  }

  function renderRouteError(error) {
    app.innerHTML = `
      <section class="route-error">
        <span class="route-error-icon">${icon('alert')}</span>
        <p class="eyebrow">SOMETHING WENT WRONG</p>
        <h1>这一页暂时打不开</h1>
        <p>${escapeHTML(errorMessage(error))}</p>
        <button class="btn btn-primary" type="button" data-action="retry-route">${icon('refresh')}重新加载</button>
      </section>
    `;
  }

  // ---------- data loading ----------

  async function loadHomeResults({ scrollToResults = false } = {}) {
    const container = document.getElementById('excerpt-results');
    if (!container) return;
    const routeToken = state.renderToken;
    const requestId = ++state.resultSeq;
    container.classList.add('is-refreshing');
    container.setAttribute('aria-busy', 'true');

    const params = new URLSearchParams();
    if (state.query.trim()) params.set('q', state.query.trim());
    if (state.activeTag) params.set('tag_id', String(state.activeTag.id));

    try {
      const queryString = params.toString();
      const data = await api(`/api/excerpts${queryString ? `?${queryString}` : ''}`);
      if (routeToken !== state.renderToken || requestId !== state.resultSeq) return;
      state.excerpts = data.excerpts || [];
      state.excerptMap = new Map(state.excerpts.map((excerpt) => [excerpt.id, excerpt]));
      renderResults();
      if (scrollToResults) {
        document.getElementById('library')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      if (routeToken !== state.renderToken || requestId !== state.resultSeq) return;
      container.classList.remove('is-refreshing');
      container.setAttribute('aria-busy', 'false');
      container.innerHTML = `
        <div class="inline-error">
          ${icon('alert')}
          <p>${escapeHTML(errorMessage(error))}</p>
          <button class="btn btn-subtle" type="button" data-action="retry-results">${icon('refresh')}再试一次</button>
        </div>
      `;
      showToast(errorMessage(error), 'error');
    }
  }

  async function renderHomePage(token) {
    showRouteLoader('正在整理你的书房…');
    const [stats, tagData] = await Promise.all([
      api('/api/stats'),
      api('/api/tags'),
    ]);
    if (token !== state.renderToken) return;

    state.stats = stats;
    state.tags = tagData.tags || [];
    state.excerpts = [];
    state.excerptMap = new Map();

    if (state.activeTag) {
      const refreshedTag = state.tags.find((tag) => tag.id === state.activeTag.id);
      state.activeTag = refreshedTag ? { ...refreshedTag } : null;
    }

    app.innerHTML = homeTemplate();
    wireHomeEvents();
    await loadHomeResults();
  }

  async function renderTagsPage(token) {
    showRouteLoader('正在整理标签…');
    const data = await api('/api/tags');
    if (token !== state.renderToken) return;
    state.tags = data.tags || [];
    app.innerHTML = tagsTemplate();
  }

  async function renderTrashPage(token) {
    showRouteLoader('正在打开回收站…');
    const data = await api('/api/trash');
    if (token !== state.renderToken) return;
    state.trash = data.excerpts || [];
    app.innerHTML = trashTemplate();
  }

  // ---------- templates: home ----------

  function homeTemplate() {
    const stats = state.stats || { total: 0, sources: 0, tags: 0, recent: 0, top_tags: [] };
    const topTags = stats.top_tags || [];
    const tagOptions = state.tags.map((tag) => `
      <option value="${tag.id}" ${state.activeTag?.id === tag.id ? 'selected' : ''}>
        ${escapeHTML(tag.name)}（${tag.count}）
      </option>
    `).join('');

    const topTagsMarkup = topTags.length
      ? topTags.map((tag, index) => `
          <button class="rank-tag" type="button" data-action="filter-tag" data-id="${tag.id}">
            <span class="rank-number">0${index + 1}</span>
            <span class="rank-name">${escapeHTML(tag.name)}</span>
            <span class="rank-count">${tag.count}</span>
          </button>
        `).join('')
      : `<p class="empty-rank">还没有常用标签，<button class="inline-link" type="button" data-action="new-excerpt">从第一条摘录开始</button>。</p>`;

    return `
      <div class="page home-page">
        <section class="hero" aria-labelledby="hero-title">
          <div class="hero-copy">
            <p class="hero-date"><span class="date-rule"></span>${escapeHTML(todayLabel())} · ${greeting()}</p>
            <h1 id="hero-title">把读过的句子，<br><em>妥帖留下来。</em></h1>
            <p class="hero-lead">摘录一段文字，记下它的来处，也记下那一刻的你。这里是只属于你的阅读书房。</p>
            <div class="hero-actions">
              <button class="btn btn-primary btn-lg" type="button" data-action="new-excerpt">
                ${icon('plus')}收下一条摘录
              </button>
              <button class="btn btn-ghost btn-lg" type="button" data-action="export-all">
                ${icon('download')}导出全部
              </button>
            </div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="paper-sheet">
              <span class="paper-topline"></span>
              <span class="paper-glyph">读</span>
              <span class="paper-words">读书有得</span>
              <span class="paper-line line-one"></span>
              <span class="paper-line line-two"></span>
              <span class="paper-line line-three"></span>
            </div>
            <div class="wax-seal"><span>拾</span><span>页</span></div>
            <span class="hero-leaf">${icon('leaf')}</span>
          </div>
        </section>

        <section class="overview" aria-labelledby="overview-title">
          <div class="section-heading compact">
            <div>
              <p class="eyebrow">AT A GLANCE</p>
              <h2 id="overview-title">书房概览</h2>
            </div>
            <a class="quiet-link" href="#/tags">管理全部标签 ${icon('arrowRight')}</a>
          </div>

          <div class="overview-grid">
            <article class="stat-card stat-card-accent">
              <div class="stat-label">${icon('book')}<span>摘录总数</span></div>
              <strong class="stat-number">${numberLabel(stats.total)}</strong>
              <p class="stat-note">条被收藏的句子</p>
              <span class="stat-watermark" aria-hidden="true">頁</span>
            </article>
            <article class="stat-card">
              <div class="stat-label">${icon('layers')}<span>阅读来源</span></div>
              <strong class="stat-number">${numberLabel(stats.sources)}</strong>
              <p class="stat-note">个不同的来源</p>
            </article>
            <article class="stat-card">
              <div class="stat-label">${icon('tag')}<span>使用标签</span></div>
              <strong class="stat-number">${numberLabel(stats.tags)}</strong>
              <p class="stat-note">枚正在使用的标签</p>
            </article>
            <article class="stat-card">
              <div class="stat-label">${icon('clock')}<span>近 7 天</span></div>
              <strong class="stat-number">${numberLabel(stats.recent)}</strong>
              <p class="stat-note">段新的阅读痕迹</p>
            </article>
            <article class="stat-card top-tags-card">
              <div class="stat-label">${icon('quote')}<span>最常使用</span></div>
              <div class="top-tags-list">${topTagsMarkup}</div>
            </article>
          </div>
        </section>

        <section class="library" id="library" aria-labelledby="library-title">
          <div class="library-head">
            <div>
              <p class="eyebrow">THE LIBRARY</p>
              <h2 id="library-title">我的摘录</h2>
            </div>
            <div class="view-toggle" role="group" aria-label="摘录排列方式">
              <button class="${state.viewMode === 'list' ? 'is-active' : ''}" type="button"
                      data-action="set-view" data-view="list" aria-pressed="${state.viewMode === 'list'}">
                ${icon('list')}列表
              </button>
              <button class="${state.viewMode === 'source' ? 'is-active' : ''}" type="button"
                      data-action="set-view" data-view="source" aria-pressed="${state.viewMode === 'source'}">
                ${icon('group')}按来源
              </button>
            </div>
          </div>

          <div class="toolbar">
            <div class="search-field">
              ${icon('search', 'search-icon')}
              <label class="sr-only" for="search-input">搜索摘录正文、来源或感想</label>
              <input id="search-input" type="search" autocomplete="off" spellcheck="false"
                     placeholder="搜索正文、来源或阅读感想…" value="${escapeAttribute(state.query)}">
              <button id="clear-search" class="search-clear ${state.query ? '' : 'is-hidden'}" type="button"
                      data-action="clear-search" aria-label="清除搜索">
                ${icon('close')}
              </button>
            </div>
            <div class="select-field">
              ${icon('tag', 'select-icon')}
              <label class="sr-only" for="tag-select">按标签筛选</label>
              <select id="tag-select">
                <option value="">全部标签</option>
                ${tagOptions}
              </select>
              ${icon('chevronDown', 'select-chevron')}
            </div>
          </div>

          <div class="results-meta">
            <p id="result-summary" class="result-summary">正在整理摘录…</p>
            <div id="active-filter-bar" class="active-filter-bar"></div>
          </div>

          <div id="excerpt-results" class="results-region" aria-busy="true">
            ${skeletonCards(4)}
          </div>
        </section>
      </div>
    `;
  }

  function skeletonCards(count) {
    return `<div class="excerpt-grid" aria-hidden="true">${
      Array.from({ length: count }, (_, index) => `
        <div class="skeleton-card" style="--delay:${index * 70}ms">
          <span class="skeleton-line skeleton-short"></span>
          <span class="skeleton-line skeleton-title"></span>
          <span class="skeleton-line"></span>
          <span class="skeleton-line skeleton-medium"></span>
          <span class="skeleton-line skeleton-tiny"></span>
        </div>
      `).join('')
    }</div>`;
  }

  function tagPill(tag, interactive = true) {
    const inner = `<span class="tag-hash" aria-hidden="true">#</span>${escapeHTML(tag.name)}`;
    if (!interactive) {
      return `<span class="tag-pill tag-static">${inner}</span>`;
    }
    return `
      <button class="tag-pill" type="button" data-action="filter-tag" data-id="${tag.id}"
              aria-label="筛选标签 ${escapeAttribute(tag.name)}">
        ${inner}
      </button>
    `;
  }

  function excerptCard(item) {
    const summary = truncateText(item.body, 100);
    const reflection = truncateText(item.reflection, 54);
    const created = dateBits(item.created_at);
    const visibleTags = (item.tags || []).slice(0, 4);
    const extraTags = Math.max(0, (item.tags || []).length - visibleTags.length);
    const meta = [
      item.author ? escapeHTML(item.author) : '',
      item.location ? escapeHTML(item.location) : '',
    ].filter(Boolean).join(' · ');
    const tone = (item.id % 5) + 1;

    return `
      <article class="excerpt-card tone-${tone}" data-action="open-excerpt" data-id="${item.id}"
               tabindex="0" role="button" aria-label="查看来自${escapeAttribute(item.source)}的摘录">
        <div class="card-top">
          <div class="source-lockup">
            <span class="source-avatar" aria-hidden="true">${escapeHTML(sourceInitial(item.source))}</span>
            <div class="source-copy">
              <h3>${escapeHTML(item.source)}</h3>
              <p>${meta || '一段阅读摘录'}</p>
            </div>
          </div>
          <time class="card-date" datetime="${created.datetime}" title="${escapeAttribute(created.full)}">${created.short}</time>
        </div>

        <p class="card-excerpt">${escapeHTML(summary.text)}${summary.truncated ? '<span class="ellipsis">…</span>' : ''}</p>

        ${item.reflection ? `
          <div class="card-reflection">
            <span class="reflection-mark">${icon('quote')}有感</span>
            <p>${escapeHTML(reflection.text)}${reflection.truncated ? '…' : ''}</p>
          </div>
        ` : ''}

        <div class="card-tags">
          ${visibleTags.map(tagPill).join('')}
          ${extraTags ? `<button class="tag-pill tag-more" type="button" data-action="open-excerpt" data-id="${item.id}">+${extraTags}</button>` : ''}
        </div>

        <div class="card-footer">
          <span class="read-more">展开阅读 ${icon('arrowRight')}</span>
          <div class="card-actions">
            <button class="icon-button soft" type="button" data-action="edit-excerpt" data-id="${item.id}"
                    aria-label="编辑摘录" title="编辑">${icon('edit')}</button>
            <button class="icon-button soft" type="button" data-action="export-excerpt" data-id="${item.id}"
                    aria-label="导出为纯文本" title="导出纯文本">${icon('file')}</button>
            <button class="icon-button soft danger" type="button" data-action="delete-excerpt" data-id="${item.id}"
                    aria-label="移入回收站" title="移入回收站">${icon('trash')}</button>
          </div>
        </div>
      </article>
    `;
  }

  function emptyResultsTemplate() {
    const filtered = Boolean(state.query.trim() || state.activeTag);
    if (filtered) {
      return `
        <div class="empty-state compact-empty">
          <span class="empty-icon">${icon('search')}</span>
          <p class="eyebrow">NOTHING FOUND</p>
          <h3>没有找到相符的摘录</h3>
          <p>换一个更短的关键词，或清除筛选后再看看吧。</p>
          <button class="btn btn-subtle" type="button" data-action="clear-filters">清除全部筛选</button>
        </div>
      `;
    }
    return `
      <div class="empty-state">
        <span class="empty-icon">${icon('book')}</span>
        <p class="eyebrow">A BLANK PAGE</p>
        <h3>书房的这一页还空着</h3>
        <p>从一段让你停顿的文字开始，收下第一条摘录。</p>
        <button class="btn btn-primary" type="button" data-action="new-excerpt">${icon('plus')}新建第一条摘录</button>
      </div>
    `;
  }

  function renderResults() {
    const container = document.getElementById('excerpt-results');
    const summaryNode = document.getElementById('result-summary');
    const filterBar = document.getElementById('active-filter-bar');
    if (!container || !summaryNode || !filterBar) return;

    const total = state.excerpts.length;
    const query = state.query.trim();
    const activeTag = state.activeTag;
    container.classList.remove('is-refreshing');
    container.setAttribute('aria-busy', 'false');

    let summary = '';
    if (total === 0 && (query || activeTag)) {
      summary = '没有匹配的摘录';
    } else if (query && activeTag) {
      summary = `「${query}」· #${activeTag.name} · 共 ${total} 条`;
    } else if (query) {
      summary = `「${query}」的搜索结果 · 共 ${total} 条`;
    } else if (activeTag) {
      summary = `标签 #${activeTag.name} · 共 ${total} 条`;
    } else {
      summary = `共 ${total} 条摘录 · 按收藏时间排列`;
    }
    summaryNode.textContent = summary;

    filterBar.innerHTML = activeTag ? `
      <span class="filter-label">正在筛选</span>
      <button class="active-filter-chip" type="button" data-action="clear-tag-filter"
              aria-label="清除标签筛选 ${escapeAttribute(activeTag.name)}">
        <span>#${escapeHTML(activeTag.name)}</span>${icon('close')}
      </button>
    ` : '';

    const select = document.getElementById('tag-select');
    if (select) select.value = activeTag ? String(activeTag.id) : '';
    const clearSearch = document.getElementById('clear-search');
    if (clearSearch) clearSearch.classList.toggle('is-hidden', !query);

    if (!total) {
      container.innerHTML = emptyResultsTemplate();
      return;
    }

    if (state.viewMode === 'source') {
      const groups = new Map();
      state.excerpts.forEach((item) => {
        if (!groups.has(item.source)) groups.set(item.source, []);
        groups.get(item.source).push(item);
      });
      container.innerHTML = `
        <div class="source-groups">
          ${Array.from(groups.entries()).map(([source, items], index) => `
            <section class="source-group" aria-labelledby="source-group-${index}">
              <header class="source-group-head">
                <span class="source-index">${String(index + 1).padStart(2, '0')}</span>
                <h3 id="source-group-${index}">${escapeHTML(source)}</h3>
                <span class="source-count">${items.length} 条</span>
                <span class="source-rule" aria-hidden="true"></span>
              </header>
              <div class="excerpt-grid">
                ${items.map(excerptCard).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      `;
    } else {
      container.innerHTML = `<div class="excerpt-grid">${state.excerpts.map(excerptCard).join('')}</div>`;
    }
  }

  // ---------- templates: tags ----------

  function tagsTemplate() {
    const tags = state.tags;
    const maxCount = Math.max(1, ...tags.map((tag) => tag.count));

    let content;
    if (!tags.length) {
      content = `
        <div class="empty-state">
          <span class="empty-icon">${icon('tag')}</span>
          <p class="eyebrow">NO TAGS YET</p>
          <h3>还没有用过标签</h3>
          <p>在新建或编辑摘录时填写标签，它们会自动汇集到这里。</p>
          <button class="btn btn-primary" type="button" data-action="new-excerpt">${icon('plus')}新建摘录</button>
        </div>
      `;
    } else {
      content = `
        <div class="tag-table" role="list">
          ${tags.map((tag, index) => {
            const width = Math.max(7, Math.round((tag.count / maxCount) * 100));
            return `
              <article class="tag-row" role="listitem">
                <span class="tag-rank">${String(index + 1).padStart(2, '0')}</span>
                <div class="tag-identity">
                  <span class="tag-mark" aria-hidden="true">#</span>
                  <h3>${escapeHTML(tag.name)}</h3>
                </div>
                <div class="tag-usage">
                  <strong>${tag.count}</strong>
                  <span>条摘录</span>
                </div>
                <div class="tag-bar" aria-hidden="true"><span style="width:${width}%"></span></div>
                <div class="tag-actions">
                  <button class="btn btn-small btn-ghost" type="button" data-action="rename-tag" data-id="${tag.id}">
                    ${icon('edit')}重命名
                  </button>
                  <button class="btn btn-small btn-ghost" type="button" data-action="merge-tag" data-id="${tag.id}"
                          ${tags.length < 2 ? 'disabled title="至少需要两个标签才能合并"' : ''}>
                    ${icon('merge')}合并
                  </button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
    }

    return `
      <div class="page tags-page">
        <header class="page-heading">
          <p class="eyebrow">TAXONOMY</p>
          <div class="page-heading-row">
            <div>
              <h1>标签管理</h1>
              <p class="page-lede">把散落在书页间的线索收束成自己的索引。重命名会同步给所有摘录，合并则会把关联完整迁移。</p>
            </div>
            <a class="btn btn-ghost" href="#/">${icon('arrowRight')}回到摘录</a>
          </div>
        </header>

        <section class="tag-panel" aria-labelledby="tag-list-title">
          <header class="tag-panel-head">
            <div class="tag-total">
              <strong>${tags.length}</strong>
              <span>个标签正在使用</span>
            </div>
            <div class="tag-panel-note">
              ${icon('layers')}
              <p>标签名称不区分大小写，重复创建时会自动复用已有标签。</p>
            </div>
          </header>
          <h2 class="sr-only" id="tag-list-title">全部标签</h2>
          ${content}
        </section>
      </div>
    `;
  }

  // ---------- templates: trash ----------

  function trashCard(item) {
    const summary = truncateText(item.body, 150);
    const deleted = dateBits(item.deleted_at);
    const created = dateBits(item.created_at);
    return `
      <article class="trash-card">
        <div class="trash-card-head">
          <div class="source-lockup">
            <span class="source-avatar" aria-hidden="true">${escapeHTML(sourceInitial(item.source))}</span>
            <div class="source-copy">
              <h3>${escapeHTML(item.source)}</h3>
              <p>${item.author ? escapeHTML(item.author) : '原摘录'}</p>
            </div>
          </div>
          <span class="deleted-badge">已删除 · ${deleted.short}</span>
        </div>
        <p class="trash-excerpt">${escapeHTML(summary.text)}${summary.truncated ? '…' : ''}</p>
        <div class="card-tags">${(item.tags || []).slice(0, 5).map((tag) => tagPill(tag, false)).join('')}</div>
        <footer class="trash-footer">
          <span>创建于 ${escapeHTML(created.full)}</span>
          <button class="btn btn-small btn-primary" type="button" data-action="restore-excerpt" data-id="${item.id}">
            ${icon('restore')}恢复这条摘录
          </button>
        </footer>
      </article>
    `;
  }

  function trashTemplate() {
    const items = state.trash;
    return `
      <div class="page trash-page">
        <header class="page-heading">
          <p class="eyebrow">THE ARCHIVE</p>
          <div class="page-heading-row">
            <div>
              <h1>回收站</h1>
              <p class="page-lede">删掉的摘录并没有真正消失。它们会安静地留在这里，等你回心转意。</p>
            </div>
            <a class="btn btn-ghost" href="#/">${icon('arrowRight')}回到摘录</a>
          </div>
        </header>

        <div class="archive-note">
          ${icon('restore')}
          <p>回收站中的内容仍保存在本地数据库中。点击“恢复”，它会回到原来的位置。</p>
        </div>

        ${items.length ? `
          <div class="trash-meta">共 ${items.length} 条已删除的摘录</div>
          <div class="trash-grid">${items.map(trashCard).join('')}</div>
        ` : `
          <div class="empty-state trash-empty">
            <span class="empty-icon">${icon('leaf')}</span>
            <p class="eyebrow">ALL CLEAR</p>
            <h3>回收站是空的</h3>
            <p>没有遗失的句子，书房里一切安好。</p>
            <a class="btn btn-subtle" href="#/">回到我的摘录</a>
          </div>
        `}
      </div>
    `;
  }

  // ---------- home events ----------

  function wireHomeEvents() {
    const input = document.getElementById('search-input');
    const select = document.getElementById('tag-select');

    if (input) {
      input.addEventListener('input', () => {
        state.query = input.value;
        const clearButton = document.getElementById('clear-search');
        clearButton?.classList.toggle('is-hidden', !state.query.trim());
        window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(() => loadHomeResults(), 260);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          window.clearTimeout(state.searchTimer);
          state.query = input.value;
          loadHomeResults();
        }
      });
    }

    if (select) {
      select.addEventListener('change', () => {
        const tagId = Number(select.value);
        state.activeTag = tagId ? selectedTagById(tagId) : null;
        if (tagId && !state.activeTag) state.activeTag = { id: tagId, name: '标签' };
        loadHomeResults();
      });
    }
  }

  function filterByTag(tagId) {
    const tag = selectedTagById(tagId);
    if (!tag) {
      showToast('这个标签已不存在。', 'error');
      return;
    }
    closeAllDialogs();
    state.activeTag = { ...tag };
    if (state.route !== 'home') {
      window.location.hash = '#/';
      return;
    }
    const select = document.getElementById('tag-select');
    if (select) select.value = String(tag.id);
    loadHomeResults({ scrollToResults: true });
  }

  function clearFilters() {
    state.query = '';
    state.activeTag = null;
    const input = document.getElementById('search-input');
    const select = document.getElementById('tag-select');
    if (input) input.value = '';
    if (select) select.value = '';
    document.getElementById('clear-search')?.classList.add('is-hidden');
    loadHomeResults();
  }

  // ---------- detail modal ----------

  function detailModalTemplate(item) {
    const created = dateBits(item.created_at);
    const updated = dateBits(item.updated_at);
    const edited = item.updated_at && item.created_at
      && Math.abs(new Date(item.updated_at).getTime() - new Date(item.created_at).getTime()) > 1500;
    const meta = [
      item.author ? `<span class="meta-chip">${icon('edit')}${escapeHTML(item.author)}</span>` : '',
      item.location ? `<span class="meta-chip">${icon('book')}${escapeHTML(item.location)}</span>` : '',
      `<span class="meta-chip">${icon('calendar')}${escapeHTML(created.full)}</span>`,
    ].filter(Boolean).join('');

    return `
      <dialog class="modal detail-modal" aria-labelledby="detail-title">
        <div class="modal-card">
          <header class="modal-head detail-head">
            <div>
              <p class="eyebrow">EXCERPT · NO. ${String(item.id).padStart(3, '0')}</p>
              <h2 id="detail-title">${escapeHTML(item.source)}</h2>
              <div class="detail-meta">${meta}${edited ? `<span class="meta-chip subtle-chip">${icon('clock')}编辑于 ${escapeHTML(updated.full)}</span>` : ''}</div>
            </div>
            <button class="icon-button modal-close" type="button" data-close-dialog aria-label="关闭">${icon('close')}</button>
          </header>

          <div class="detail-scroll">
            <div class="detail-excerpt">${escapeHTML(item.body)}</div>

            ${item.reflection ? `
              <section class="reflection-block" aria-label="我的阅读感想">
                <div class="reflection-heading">${icon('quote')}<span>我的感想</span></div>
                <blockquote>${escapeHTML(item.reflection)}</blockquote>
              </section>
            ` : ''}

            ${(item.tags || []).length ? `<div class="detail-tags">${item.tags.map(tagPill).join('')}</div>` : ''}
          </div>

          <footer class="modal-foot detail-foot">
            <span class="detail-id">收藏于 ${escapeHTML(created.full)}</span>
            <div class="modal-actions">
              <button class="btn btn-subtle" type="button" data-action="export-excerpt" data-id="${item.id}">
                ${icon('download')}导出纯文本
              </button>
              <button class="btn btn-ghost" type="button" data-action="edit-excerpt" data-id="${item.id}">
                ${icon('edit')}编辑
              </button>
              <button class="btn btn-danger-ghost" type="button" data-action="delete-excerpt" data-id="${item.id}">
                ${icon('trash')}移入回收站
              </button>
            </div>
          </footer>
        </div>
      </dialog>
    `;
  }

  async function openDetail(excerptId) {
    let item = state.excerptMap.get(excerptId);
    if (!item) {
      try {
        const data = await api(`/api/excerpts/${excerptId}`);
        item = data.excerpt;
      } catch (error) {
        showToast(errorMessage(error), 'error');
        return;
      }
    }
    closeAllDialogs();
    modalRoot.innerHTML = detailModalTemplate(item);
    const dialog = modalRoot.querySelector('dialog');
    mountDialog(dialog);
    dialog.querySelector('[data-close-dialog]')?.focus();
  }

  // ---------- editor modal ----------

  function editorModalTemplate(item) {
    const editing = Boolean(item);
    return `
      <dialog class="modal editor-modal" aria-labelledby="editor-title">
        <div class="modal-card editor-card">
          <header class="modal-head">
            <div>
              <p class="eyebrow">${editing ? 'EDIT EXCERPT' : 'NEW EXCERPT'}</p>
              <h2 id="editor-title">${editing ? '修改这条摘录' : '收下一条摘录'}</h2>
            </div>
            <button class="icon-button modal-close" type="button" data-close-dialog aria-label="关闭">${icon('close')}</button>
          </header>

          <form id="excerpt-form" class="excerpt-form" novalidate>
            <div class="field">
              <div class="field-label-row">
                <label for="body">摘录正文 <span class="required">*</span></label>
                <span class="field-hint" id="body-count">0 字</span>
              </div>
              <textarea id="body" name="body" rows="6" required
                        placeholder="把让你停顿的那段文字，放在这里…">${editing ? escapeHTML(item.body) : ''}</textarea>
              <p class="field-error" data-error-for="body"></p>
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="source">资料来源 <span class="required">*</span></label>
                <span class="field-hint">书名、文章名或出处</span>
              </div>
              <input id="source" name="source" type="text" required autocomplete="off"
                     placeholder="例如：《我与地坛》" value="${editing ? escapeAttribute(item.source) : ''}">
              <p class="field-error" data-error-for="source"></p>
            </div>

            <div class="form-grid">
              <div class="field">
                <div class="field-label-row"><label for="author">作者信息</label><span class="field-hint">选填</span></div>
                <input id="author" name="author" type="text" autocomplete="off" placeholder="例如：史铁生"
                       value="${editing ? escapeAttribute(item.author) : ''}">
              </div>
              <div class="field">
                <div class="field-label-row"><label for="location">阅读位置</label><span class="field-hint">选填</span></div>
                <input id="location" name="location" type="text" autocomplete="off" placeholder="页码、章节或段落"
                       value="${editing ? escapeAttribute(item.location) : ''}">
              </div>
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="tags">分类标签</label>
                <span class="field-hint">用逗号分隔多个标签</span>
              </div>
              <input id="tags" name="tags" type="text" autocomplete="off"
                     placeholder="例如：文学, 时间, 孤独"
                     value="${editing ? escapeAttribute((item.tags || []).map((tag) => tag.name).join(', ')) : ''}">
              <p class="field-error" data-error-for="tags"></p>
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="reflection">阅读感想</label>
                <span class="field-hint">选填 · 写下此刻的理解</span>
              </div>
              <textarea id="reflection" name="reflection" rows="3"
                        placeholder="它为什么打动了你？">${editing ? escapeHTML(item.reflection) : ''}</textarea>
            </div>

            <div class="form-error" role="alert" hidden></div>

            <footer class="modal-foot form-foot">
              <button class="btn btn-ghost" type="button" data-close-dialog>取消</button>
              <button class="btn btn-primary" type="submit" data-submit-button>
                ${editing ? '保存修改' : '保存摘录'}
              </button>
            </footer>
          </form>
        </div>
      </dialog>
    `;
  }

  function setFieldError(form, fieldName, message) {
    const field = form.elements.namedItem(fieldName);
    const errorNode = form.querySelector(`[data-error-for="${fieldName}"]`);
    if (field instanceof HTMLElement) {
      field.classList.toggle('is-invalid', Boolean(message));
      field.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
    if (errorNode) errorNode.textContent = message || '';
  }

  function updateBodyCount(form) {
    const body = form.elements.namedItem('body');
    const count = form.querySelector('#body-count');
    if (body instanceof HTMLTextAreaElement && count) {
      count.textContent = `${Array.from(body.value).length} 字`;
    }
  }

  function openEditor(item = null) {
    const editing = Boolean(item);
    closeAllDialogs();
    modalRoot.innerHTML = editorModalTemplate(item);
    const dialog = modalRoot.querySelector('dialog');
    const form = dialog.querySelector('#excerpt-form');
    const submitButton = form.querySelector('[data-submit-button]');
    mountDialog(dialog);
    updateBodyCount(form);

    ['body', 'source'].forEach((name) => {
      form.elements.namedItem(name)?.addEventListener('input', () => setFieldError(form, name, ''));
    });
    form.elements.namedItem('body')?.addEventListener('input', () => updateBodyCount(form));

    window.setTimeout(() => {
      form.elements.namedItem('body')?.focus();
      if (editing) {
        const body = form.elements.namedItem('body');
        if (body instanceof HTMLTextAreaElement) body.setSelectionRange(body.value.length, body.value.length);
      }
    }, 30);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submitButton.disabled) return;
      const formError = form.querySelector('.form-error');
      formError.hidden = true;
      let firstInvalid = null;

      const payload = {
        body: form.elements.namedItem('body').value,
        source: form.elements.namedItem('source').value,
        author: form.elements.namedItem('author').value,
        location: form.elements.namedItem('location').value,
        tags: form.elements.namedItem('tags').value,
        reflection: form.elements.namedItem('reflection').value,
      };

      if (!payload.body.trim()) {
        setFieldError(form, 'body', '请填写摘录正文。');
        firstInvalid ||= form.elements.namedItem('body');
      }
      if (!payload.source.trim()) {
        setFieldError(form, 'source', '请填写资料来源。');
        firstInvalid ||= form.elements.namedItem('source');
      }
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      submitButton.disabled = true;
      const submitLabel = submitButton.innerHTML;
      submitButton.textContent = editing ? '正在保存…' : '正在收藏…';
      try {
        const data = await api(
          editing ? `/api/excerpts/${item.id}` : '/api/excerpts',
          {
            method: editing ? 'PUT' : 'POST',
            body: JSON.stringify(payload),
          },
        );
        dialog.close();
        showToast(editing ? '摘录已更新。' : '新摘录已收进书房。');
        if (state.route === 'home') {
          if (!editing) {
            state.query = '';
            state.activeTag = null;
          }
          await route();
        } else {
          state.query = '';
          state.activeTag = null;
          window.location.hash = '#/';
        }
        return data;
      } catch (error) {
        formError.textContent = errorMessage(error);
        formError.hidden = false;
        submitButton.disabled = false;
        submitButton.innerHTML = submitLabel;
        showToast(errorMessage(error), 'error');
      }
    });
  }

  // ---------- dialogs, confirm, tags ----------

  function mountDialog(dialog) {
    if (!(dialog instanceof HTMLDialogElement)) return;
    dialog.querySelectorAll('[data-close-dialog]').forEach((button) => {
      button.addEventListener('click', () => dialog.close());
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.isConnected) dialog.remove();
    });
    dialog.showModal();
  }

  function closeAllDialogs() {
    modalRoot.querySelectorAll('dialog').forEach((dialog) => {
      try {
        if (dialog.open) dialog.close();
      } catch (_) {
        // Ignore dialogs that are already closing.
      }
    });
    modalRoot.innerHTML = '';
  }

  function askConfirm({ title, message, confirmLabel = '确认', danger = true }) {
    closeAllDialogs();
    const template = `
      <dialog class="modal confirm-modal" aria-labelledby="confirm-title">
        <div class="modal-card confirm-card">
          <button class="icon-button modal-close" type="button" data-close-dialog aria-label="关闭">${icon('close')}</button>
          <span class="confirm-icon ${danger ? 'danger' : ''}">${icon(danger ? 'trash' : 'book')}</span>
          <h2 id="confirm-title">${escapeHTML(title)}</h2>
          <p>${escapeHTML(message)}</p>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" data-confirm-cancel>再想想</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm-ok>${escapeHTML(confirmLabel)}</button>
          </div>
        </div>
      </dialog>
    `;
    modalRoot.innerHTML = template;
    const dialog = modalRoot.querySelector('dialog');
    const cancelButton = dialog.querySelector('[data-confirm-cancel]');
    const okButton = dialog.querySelector('[data-confirm-ok]');

    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
        if (dialog.open) dialog.close();
      };
      mountDialog(dialog);
      cancelButton.addEventListener('click', () => finish(false));
      okButton.addEventListener('click', () => finish(true));
      dialog.addEventListener('close', () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      });
      window.setTimeout(() => okButton.focus(), 30);
    });
  }

  async function deleteExcerpt(excerptId) {
    const item = state.excerptMap.get(excerptId);
    const sourceLabel = item?.source ? `《${item.source}》` : '这条摘录';
    const confirmed = await askConfirm({
      title: '要把它移入回收站吗？',
      message: `${sourceLabel}不会立刻从数据库中清除。你可以随时在回收站中找回它。`,
      confirmLabel: '移入回收站',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api(`/api/excerpts/${excerptId}/delete`, { method: 'POST' });
      showToast('已移入回收站，可随时恢复。');
      closeAllDialogs();
      await route();
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  async function restoreExcerpt(excerptId) {
    try {
      await api(`/api/excerpts/${excerptId}/restore`, { method: 'POST' });
      showToast('摘录已恢复，回到了书房。');
      await route();
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  function openRenameTag(tag) {
    closeAllDialogs();
    modalRoot.innerHTML = `
      <dialog class="modal tag-modal" aria-labelledby="rename-title">
        <div class="modal-card small-card">
          <header class="modal-head">
            <div>
              <p class="eyebrow">RENAME TAG</p>
              <h2 id="rename-title">重命名标签</h2>
            </div>
            <button class="icon-button modal-close" type="button" data-close-dialog aria-label="关闭">${icon('close')}</button>
          </header>
          <form id="rename-form" novalidate>
            <div class="field">
              <div class="field-label-row"><label for="tag-name">新的标签名称</label><span class="field-hint">所有关联摘录同步更新</span></div>
              <input id="tag-name" name="name" type="text" autocomplete="off" value="${escapeAttribute(tag.name)}" required>
              <p class="field-error" data-error-for="name"></p>
            </div>
            <div class="form-error" role="alert" hidden></div>
            <footer class="modal-foot form-foot">
              <button class="btn btn-ghost" type="button" data-close-dialog>取消</button>
              <button class="btn btn-primary" type="submit">保存新名称</button>
            </footer>
          </form>
        </div>
      </dialog>
    `;
    const dialog = modalRoot.querySelector('dialog');
    const form = dialog.querySelector('#rename-form');
    mountDialog(dialog);
    const input = form.elements.namedItem('name');
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 30);

    input.addEventListener('input', () => setFieldError(form, 'name', ''));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      const name = input.value.trim();
      if (!name) {
        setFieldError(form, 'name', '标签名称不能为空。');
        input.focus();
        return;
      }
      submit.disabled = true;
      try {
        await api(`/api/tags/${tag.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name }),
        });
        dialog.close();
        showToast('标签已重命名，关联摘录已同步。');
        await route();
      } catch (error) {
        const formError = form.querySelector('.form-error');
        formError.textContent = errorMessage(error);
        formError.hidden = false;
        setFieldError(form, 'name', errorMessage(error));
        submit.disabled = false;
      }
    });
  }

  function openMergeTag(tag) {
    const targets = state.tags.filter((candidate) => candidate.id !== tag.id);
    if (!targets.length) {
      showToast('至少需要两个标签才能合并。', 'error');
      return;
    }
    closeAllDialogs();
    modalRoot.innerHTML = `
      <dialog class="modal tag-modal" aria-labelledby="merge-title">
        <div class="modal-card small-card">
          <header class="modal-head">
            <div>
              <p class="eyebrow">MERGE TAGS</p>
              <h2 id="merge-title">合并标签</h2>
            </div>
            <button class="icon-button modal-close" type="button" data-close-dialog aria-label="关闭">${icon('close')}</button>
          </header>
          <form id="merge-form">
            <div class="merge-summary">
              <div><span>源标签</span><strong>#${escapeHTML(tag.name)}</strong><small>${tag.count} 条摘录</small></div>
              <span class="merge-arrow">${icon('arrowRight')}</span>
              <div class="merge-target-preview">
                <span>目标标签</span>
                <strong id="merge-preview">#${escapeHTML(targets[0].name)}</strong>
                <small>${targets[0].count} 条摘录</small>
              </div>
            </div>
            <div class="field">
              <label for="merge-target">选择合并到</label>
              <div class="select-field wide-select">
                <select id="merge-target" name="target_id">
                  ${targets.map((candidate) => `<option value="${candidate.id}">${escapeHTML(candidate.name)}（${candidate.count} 条）</option>`).join('')}
                </select>
                ${icon('chevronDown', 'select-chevron')}
              </div>
            </div>
            <div class="merge-note">
              ${icon('alert')}
              <p>合并后，源标签会被移除；所有关联摘录会迁移到目标标签，重复关联会自动去重。此操作不会删除任何摘录。</p>
            </div>
            <div class="form-error" role="alert" hidden></div>
            <footer class="modal-foot form-foot">
              <button class="btn btn-ghost" type="button" data-close-dialog>取消</button>
              <button class="btn btn-primary" type="submit">确认合并</button>
            </footer>
          </form>
        </div>
      </dialog>
    `;
    const dialog = modalRoot.querySelector('dialog');
    const form = dialog.querySelector('#merge-form');
    const select = form.elements.namedItem('target_id');
    const preview = form.querySelector('#merge-preview');
    const previewCount = preview.nextElementSibling;
    mountDialog(dialog);

    select.addEventListener('change', () => {
      const target = targets.find((candidate) => candidate.id === Number(select.value));
      if (!target) return;
      preview.textContent = `#${target.name}`;
      previewCount.textContent = `${target.count} 条摘录`;
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const targetId = Number(select.value);
      if (!targetId) return;
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await api(`/api/tags/${tag.id}/merge`, {
          method: 'POST',
          body: JSON.stringify({ target_id: targetId }),
        });
        dialog.close();
        showToast('标签已合并，全部关联已迁移。');
        await route();
      } catch (error) {
        const formError = form.querySelector('.form-error');
        formError.textContent = errorMessage(error);
        formError.hidden = false;
        submit.disabled = false;
      }
    });
  }

  // ---------- routing ----------

  async function route() {
    closeAllDialogs();
    const routeName = currentRouteName();
    state.route = routeName;
    setRouteTitle(routeName);
    setActiveNav(routeName);
    state.renderToken += 1;
    const token = state.renderToken;
    try {
      if (routeName === 'tags') {
        await renderTagsPage(token);
      } else if (routeName === 'trash') {
        await renderTrashPage(token);
      } else {
        await renderHomePage(token);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (error) {
      if (token !== state.renderToken) return;
      renderRouteError(error);
    }
  }

  // ---------- global click / keyboard ----------

  document.addEventListener('click', (event) => {
    const closeButton = event.target.closest('[data-close-dialog]');
    if (closeButton) {
      const dialog = closeButton.closest('dialog');
      if (dialog) dialog.close();
      return;
    }

    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;
    const id = Number(trigger.dataset.id || 0);

    switch (action) {
      case 'new-excerpt':
        openEditor();
        break;
      case 'export-all':
        triggerDownload('/api/export/markdown');
        break;
      case 'open-excerpt':
        if (id) openDetail(id);
        break;
      case 'edit-excerpt': {
        const item = state.excerptMap.get(id);
        if (item) openEditor(item);
        else showToast('没有找到这条摘录。', 'error');
        break;
      }
      case 'delete-excerpt':
        if (id) deleteExcerpt(id);
        break;
      case 'export-excerpt':
        if (id) triggerDownload(`/api/excerpts/${id}/export.txt`);
        break;
      case 'restore-excerpt':
        if (id) restoreExcerpt(id);
        break;
      case 'filter-tag':
        filterByTag(id);
        break;
      case 'clear-tag-filter':
        state.activeTag = null;
        loadHomeResults();
        break;
      case 'clear-search': {
        const input = document.getElementById('search-input');
        if (input) {
          input.value = '';
          input.focus();
        }
        state.query = '';
        document.getElementById('clear-search')?.classList.add('is-hidden');
        loadHomeResults();
        break;
      }
      case 'clear-filters':
        clearFilters();
        break;
      case 'set-view': {
        const view = trigger.dataset.view;
        if (view !== 'list' && view !== 'source') break;
        state.viewMode = view;
        try {
          localStorage.setItem('shiye-view-mode', view);
        } catch (_) {
          // View preference is optional.
        }
        document.querySelectorAll('[data-action="set-view"]').forEach((button) => {
          const active = button.dataset.view === view;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        if (state.route === 'home') renderResults();
        break;
      }
      case 'rename-tag': {
        const tag = state.tags.find((candidate) => candidate.id === id);
        if (tag) openRenameTag(tag);
        break;
      }
      case 'merge-tag': {
        const tag = state.tags.find((candidate) => candidate.id === id);
        if (tag) openMergeTag(tag);
        break;
      }
      case 'retry-route':
        route();
        break;
      case 'retry-results':
        loadHomeResults();
        break;
      default:
        break;
    }
  });

  document.addEventListener('keydown', (event) => {
    const card = event.target.closest?.('.excerpt-card[data-action="open-excerpt"]');
    if (!card || event.target !== card) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const id = Number(card.dataset.id || 0);
      if (id) openDetail(id);
    }
  });

  window.addEventListener('hashchange', () => {
    route();
  });

  route();
})();
