/**
 * RawNode Learn course catalog
 * REST-backed, SDSPA-safe, zero external dependencies.
 */

'use strict';

(() => {
  const GLOBAL_KEY = '__rawnodeLearnCourses';
  const VERSION = 1;
  const previous = window[GLOBAL_KEY];

  if (previous?.version >= VERSION) {
    previous.refresh?.();
    return;
  }

  try {
    previous?.destroy?.();
  } catch {}

  const runtime = {
    version: VERSION,
    controller: null,
    requestController: null,
    cacheTtlMs: 45_000,
    refresh: () => scheduleBoot(),
    destroy: () => destroy(),
  };

  window[GLOBAL_KEY] = runtime;

  function $(selector, root = document) {
    return root?.querySelector?.(selector) || null;
  }

  function $$(selector, root = document) {
    return [...(root?.querySelectorAll?.(selector) || [])];
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function clean(value, max = 500) {
    return String(value ?? '').trim().slice(0, max);
  }

  function bool(value) {
    return value === true || ['1', 'true', 'yes', 'on'].includes(
      String(value || '').toLowerCase(),
    );
  }

  function safeAccent(value) {
    const accent = clean(value, 16);
    return /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#69b957';
  }

  function safeIcon(value) {
    const icon = clean(value, 80);
    return /^tabler-[a-z0-9-]+$/i.test(icon)
      ? icon
      : 'tabler-school';
  }

  function parseJsonScript(id, fallback = {}) {
    const node = document.getElementById(id);
    if (!node) return fallback;

    try {
      return JSON.parse(node.textContent || '{}');
    } catch (error) {
      console.warn(`[RawNode Learn] Invalid JSON in #${id}.`, error);
      return fallback;
    }
  }

  function endpoint(template, id) {
    return String(template || '').replace(
      ':id',
      encodeURIComponent(String(id || '')),
    );
  }

  function formatCount(value) {
    const count = Math.max(0, Number(value || 0));

    try {
      return new Intl.NumberFormat(undefined, {
        notation: count >= 1000 ? 'compact' : 'standard',
        maximumFractionDigits: 1,
      }).format(count);
    } catch {
      return String(count);
    }
  }

  function debounce(callback, wait = 250) {
    let timer = null;

    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => callback(...args), wait);
    };
  }

  function cacheKey(url) {
    return `rawnode:learn:courses:${url}`;
  }

  function readCache(url) {
    try {
      const raw = sessionStorage.getItem(cacheKey(url));
      if (!raw) return null;

      const entry = JSON.parse(raw);

      if (
        !entry ||
        Date.now() - Number(entry.created_at || 0) > runtime.cacheTtlMs
      ) {
        sessionStorage.removeItem(cacheKey(url));
        return null;
      }

      return entry.value || null;
    } catch {
      return null;
    }
  }

  function writeCache(url, value) {
    try {
      sessionStorage.setItem(
        cacheKey(url),
        JSON.stringify({
          created_at: Date.now(),
          value,
        }),
      );
    } catch {}
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.body
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(options.headers || {}),
      },
      ...options,
    });

    let payload = null;

    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || payload?.ok === false) {
      const error = new Error(
        payload?.message ||
        `Request failed with status ${response.status}.`,
      );

      error.status = response.status;
      error.code = payload?.code || null;
      error.payload = payload;
      throw error;
    }

    return payload;
  }

  function showAlert(root, tone, message) {
    const target = $('#learn-course-alert', root) || $('#learn-course-alert');
    if (!target) return;

    if (!message) {
      target.innerHTML = '';
      return;
    }

    target.innerHTML = `
      <div class="alert alert-${escapeHtml(tone)} alert-dismissible" role="alert">
        ${escapeHtml(message)}
        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
      </div>
    `;
  }

  function setButtonLoading(button, loading, label = '') {
    if (!button) return;

    if (loading) {
      if (!button.dataset.originalHtml) {
        button.dataset.originalHtml = button.innerHTML;
      }

      button.disabled = true;
      button.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
        ${escapeHtml(label || 'Working…')}
      `;
      return;
    }

    button.disabled = false;

    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }

  function courseCard(course, authenticated) {
    const accent = safeAccent(course.accent);
    const icon = safeIcon(course.icon);
    const progress = Math.max(
      0,
      Math.min(100, Number(course.progress_percent || 0)),
    );
    const enrollment = course.enrollment || null;
    const isEnrolled = course.is_enrolled === true;
    const bookmarked = course.is_bookmarked === true;
    const rating = Number(course.rating_average || 0).toFixed(1);

    const cover = course.cover_image
      ? `<img src="${escapeHtml(course.cover_image)}" alt="${escapeHtml(course.cover_alt || course.title)}" loading="lazy" decoding="async" />`
      : `<span class="rn-course-cover-pattern" aria-hidden="true"></span><i class="icon-base ti ${escapeHtml(icon)}" aria-hidden="true"></i>`;

    const progressBlock = isEnrolled && enrollment
      ? `
        <div class="rn-course-progress mt-4">
          <div class="d-flex align-items-center justify-content-between mb-2">
            <span>${progress}% complete</span>
            <span>${Number(enrollment.completed_lessons || 0)}/${Number(enrollment.total_lessons || course.lesson_count || 0)}</span>
          </div>
          <div class="progress" style="height: 7px;">
            <div class="progress-bar" style="width: ${progress}%;" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"></div>
          </div>
        </div>
      `
      : '';

    const cta = isEnrolled
      ? `
        <a href="${escapeHtml(course.details_url)}" class="btn btn-primary btn-sm flex-grow-1">
          ${escapeHtml(course.cta_label || 'Continue learning')}
          <i class="icon-base ti tabler-arrow-right ms-1"></i>
        </a>
      `
      : `
        <button
          type="button"
          class="btn btn-primary btn-sm flex-grow-1"
          data-course-action="enroll"
          data-course-id="${escapeHtml(course.id)}">
          ${authenticated ? 'Start course' : 'Sign in to start'}
          <i class="icon-base ti ${authenticated ? 'tabler-player-play' : 'tabler-login'} ms-1"></i>
        </button>
      `;

    return `
      <div class="col-md-6 col-xl-4" data-course-column>
        <article
          class="rn-course-card"
          data-course-id="${escapeHtml(course.id)}"
          style="--rn-course-accent: ${escapeHtml(accent)};">
          <a href="${escapeHtml(course.details_url)}" class="rn-course-cover" aria-label="Open ${escapeHtml(course.title)}">
            ${cover}
            <span class="rn-course-format">${escapeHtml(course.format_label || course.format)}</span>
            ${course.featured ? `<span class="rn-course-featured"><i class="icon-base ti tabler-sparkles"></i>Featured</span>` : ''}
          </a>

          <div class="rn-course-card-body">
            <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
              <span class="badge bg-label-primary">${escapeHtml(course.category_label || course.category)}</span>

              <button
                type="button"
                class="btn btn-sm btn-icon btn-text-secondary rn-course-bookmark ${bookmarked ? 'is-active' : ''}"
                data-course-action="bookmark"
                data-course-id="${escapeHtml(course.id)}"
                aria-label="${bookmarked ? 'Remove saved course' : 'Save course'}"
                aria-pressed="${bookmarked ? 'true' : 'false'}">
                <i class="icon-base ti ${bookmarked ? 'tabler-bookmark-filled' : 'tabler-bookmark'}"></i>
              </button>
            </div>

            <a href="${escapeHtml(course.details_url)}" class="rn-course-title">${escapeHtml(course.title)}</a>
            <p class="rn-course-summary">${escapeHtml(course.summary)}</p>

            <div class="rn-course-meta">
              <span><i class="icon-base ti tabler-chart-bar"></i>${escapeHtml(course.level_label || course.level)}</span>
              <span><i class="icon-base ti tabler-clock"></i>${escapeHtml(course.duration_display)}</span>
              <span><i class="icon-base ti tabler-list-details"></i>${Number(course.lesson_count || 0)} lessons</span>
            </div>

            ${progressBlock}

            <div class="rn-course-card-footer">
              <div class="rn-course-rating" title="Course rating">
                <i class="icon-base ti tabler-star-filled"></i>
                <strong>${escapeHtml(rating)}</strong>
                <span>(${formatCount(course.rating_count)})</span>
              </div>
              ${cta}
            </div>
          </div>
        </article>
      </div>
    `;
  }

  function pagination(meta) {
    const current = Math.max(1, Number(meta?.current_page || 1));
    const last = Math.max(0, Number(meta?.last_page || 0));

    if (last <= 1) return '';

    const pages = new Set([1, last, current - 1, current, current + 1]);
    const valid = [...pages]
      .filter((page) => page >= 1 && page <= last)
      .sort((a, b) => a - b);

    const items = [];

    items.push(`
      <li class="page-item ${current <= 1 ? 'disabled' : ''}">
        <button class="page-link" type="button" data-page="${current - 1}" aria-label="Previous page">
          <i class="icon-base ti tabler-chevron-left"></i>
        </button>
      </li>
    `);

    let previous = null;

    for (const page of valid) {
      if (previous !== null && page - previous > 1) {
        items.push('<li class="page-item disabled"><span class="page-link">…</span></li>');
      }

      items.push(`
        <li class="page-item ${page === current ? 'active' : ''}">
          <button class="page-link" type="button" data-page="${page}" ${page === current ? 'aria-current="page"' : ''}>${page}</button>
        </li>
      `);

      previous = page;
    }

    items.push(`
      <li class="page-item ${current >= last ? 'disabled' : ''}">
        <button class="page-link" type="button" data-page="${current + 1}" aria-label="Next page">
          <i class="icon-base ti tabler-chevron-right"></i>
        </button>
      </li>
    `);

    return items.join('');
  }

  function createCatalog(root) {
    const initial = parseJsonScript('learn-courses-initial', {});
    const authenticated = bool(root.dataset.authenticated || initial.viewer?.authenticated);
    const endpoints = {
      catalog: root.dataset.catalogUrl || initial.config?.catalog_url || '/learn/api/courses',
      enroll: root.dataset.enrollUrl || initial.config?.enroll_url || '/learn/api/courses/:id/enroll',
      bookmark: root.dataset.bookmarkUrl || initial.config?.bookmark_url || '/learn/api/courses/:id/bookmark',
      restart: root.dataset.restartUrl || initial.config?.restart_url || '/learn/api/courses/:id/restart',
      login: root.dataset.loginUrl || initial.config?.login_url || '/auth-login-cover',
    };

    const state = {
      q: clean(initial.catalog?.filters?.q, 160),
      category: clean(initial.catalog?.filters?.category, 80),
      learning_path: clean(initial.catalog?.filters?.learningPath, 120),
      level: clean(initial.catalog?.filters?.level, 32),
      format: clean(initial.catalog?.filters?.format, 32),
      mode: clean(initial.catalog?.filters?.mode, 32) || 'all',
      sort: clean(initial.catalog?.filters?.sort, 32) || 'featured',
      hide_completed: bool(initial.catalog?.filters?.hideCompleted),
      page: Number(initial.catalog?.meta?.current_page || 1),
      per_page: Number(initial.catalog?.meta?.per_page || initial.config?.per_page || 9),
    };

    const grid = $('#learn-course-grid', root);
    const loading = $('#learn-course-loading', root);
    const empty = $('#learn-course-empty', root);
    const pager = $('#learn-course-pagination', root);
    const resultSummary = $('#learn-course-result-summary', root);
    const search = $('#learn-course-search', root);
    const filters = $('#learn-course-filters', root);

    function applyStateToForm() {
      if (search) search.value = state.q;

      const mapping = {
        '#learn-filter-mode': state.mode,
        '#learn-filter-category': state.category,
        '#learn-filter-level': state.level,
        '#learn-filter-format': state.format,
        '#learn-filter-sort': state.sort,
      };

      for (const [selector, value] of Object.entries(mapping)) {
        const input = $(selector, root);
        if (input) input.value = value;
      }

      const hide = $('#learn-hide-completed', root);
      if (hide) hide.checked = state.hide_completed;
    }

    function queryUrl() {
      const params = new URLSearchParams();

      for (const [key, value] of Object.entries(state)) {
        if (value === '' || value === false || value === null || value === undefined) continue;
        params.set(key, String(value));
      }

      return `${endpoints.catalog}?${params.toString()}`;
    }

    function syncAddressBar() {
      try {
        const url = new URL(window.location.href);
        const publicKeys = ['q', 'category', 'learning_path', 'level', 'format', 'mode', 'sort', 'hide_completed', 'page'];

        for (const key of publicKeys) url.searchParams.delete(key);

        for (const key of publicKeys) {
          const value = state[key];
          if (value === '' || value === false || value === null || value === undefined) continue;
          if (key === 'mode' && value === 'all') continue;
          if (key === 'sort' && value === 'featured') continue;
          if (key === 'page' && Number(value) === 1) continue;
          url.searchParams.set(key, String(value));
        }

        history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {}
    }

    function render(payload) {
      const courses = Array.isArray(payload?.data) ? payload.data : [];
      const meta = payload?.meta || {};

      if (grid) {
        grid.innerHTML = courses
          .map((course) => courseCard(course, authenticated))
          .join('');
      }

      empty?.classList.toggle('d-none', courses.length > 0);

      if (pager) pager.innerHTML = pagination(meta);

      if (resultSummary) {
        const total = Number(meta.total || 0);
        const from = Number(meta.from || 0);
        const to = Number(meta.to || 0);
        resultSummary.textContent = total
          ? `Showing ${from}–${to} of ${total} courses.`
          : 'No courses matched the current filters.';
      }
    }

    async function load(options = {}) {
      runtime.requestController?.abort();
      runtime.requestController = new AbortController();

      const url = queryUrl();
      const cached = options.force ? null : readCache(url);

      if (cached) {
        render(cached);
        syncAddressBar();
        return cached;
      }

      loading?.classList.remove('d-none');
      grid?.classList.add('d-none');
      empty?.classList.add('d-none');
      root.setAttribute('aria-busy', 'true');

      try {
        const payload = await request(url, {
          signal: runtime.requestController.signal,
        });

        writeCache(url, payload);
        render(payload);
        syncAddressBar();
        showAlert(root, '', '');
        return payload;
      } catch (error) {
        if (error?.name === 'AbortError') return null;

        showAlert(
          root,
          'danger',
          error?.message || 'Could not load courses.',
        );

        throw error;
      } finally {
        loading?.classList.add('d-none');
        grid?.classList.remove('d-none');
        root.setAttribute('aria-busy', 'false');
      }
    }

    function updateFromFilters() {
      if (!filters) return;
      const data = new FormData(filters);

      state.mode = clean(data.get('mode'), 32) || 'all';
      state.category = clean(data.get('category'), 80);
      state.level = clean(data.get('level'), 32);
      state.format = clean(data.get('format'), 32);
      state.sort = clean(data.get('sort'), 32) || 'featured';
      state.hide_completed = Boolean(data.get('hide_completed'));
      state.page = 1;

      void load({ force: true });
    }

    const debouncedSearch = debounce(() => {
      state.q = clean(search?.value, 160);
      state.page = 1;
      void load({ force: true });
    }, 320);

    root.addEventListener('submit', (event) => {
      if (event.target?.id !== 'learn-course-search-form') return;
      event.preventDefault();
      state.q = clean(search?.value, 160);
      state.page = 1;
      void load({ force: true });
    }, { signal: runtime.controller.signal });

    search?.addEventListener('input', debouncedSearch, {
      signal: runtime.controller.signal,
    });

    filters?.addEventListener('change', updateFromFilters, {
      signal: runtime.controller.signal,
    });

    filters?.addEventListener('reset', () => {
      setTimeout(() => {
        state.q = '';
        state.category = '';
        state.learning_path = '';
        state.level = '';
        state.format = '';
        state.mode = 'all';
        state.sort = 'featured';
        state.hide_completed = false;
        state.page = 1;
        applyStateToForm();
        void load({ force: true });
      }, 0);
    }, { signal: runtime.controller.signal });

    root.addEventListener('click', (event) => {
      const pageButton = event.target.closest?.('[data-page]');
      if (pageButton && !pageButton.closest('.disabled')) {
        event.preventDefault();
        state.page = Math.max(1, Number(pageButton.dataset.page || 1));
        void load({ force: true });
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const quick = event.target.closest?.('[data-quick-search]');
      if (quick) {
        state.q = clean(quick.dataset.quickSearch, 160);
        state.page = 1;
        applyStateToForm();
        void load({ force: true });
        return;
      }

      const mode = event.target.closest?.('[data-set-mode]');
      if (mode) {
        state.mode = clean(mode.dataset.setMode, 32) || 'all';
        state.page = 1;
        applyStateToForm();
        void load({ force: true });
        return;
      }

      if (event.target.closest?.('[data-reset-catalog]')) {
        filters?.reset();
      }
    }, { signal: runtime.controller.signal });

    applyStateToForm();

    return {
      root,
      authenticated,
      endpoints,
      state,
      load,
      render,
    };
  }

  function updateSummary(summary = {}) {
    const mapping = {
      '#learn-stat-total': summary.total_courses,
      '#learn-stat-progress': summary.in_progress,
      '#learn-stat-completed': summary.completed,
      '#learn-stat-saved': summary.saved,
    };

    for (const [selector, value] of Object.entries(mapping)) {
      const node = $(selector);
      if (node && Number.isFinite(Number(value))) {
        node.textContent = String(Math.max(0, Number(value)));
      }
    }
  }

  async function performCourseAction(button, action, id, catalog) {
    if (!catalog?.authenticated) {
      const intended = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.assign(`${catalog?.endpoints?.login || '/auth-login-cover'}?intended=${intended}`);
      return;
    }

    const template = catalog.endpoints[action];
    if (!template) return;

    setButtonLoading(button, true, action === 'bookmark' ? 'Saving…' : 'Starting…');

    try {
      const payload = await request(endpoint(template, id), {
        method: 'POST',
        body: JSON.stringify({}),
      });

      showAlert(
        catalog.root,
        'success',
        payload?.message || 'Course updated.',
      );

      updateSummary(payload?.summary || {});
      await catalog.load({ force: true });
    } catch (error) {
      showAlert(
        catalog.root,
        'danger',
        error?.message || 'Could not update the course.',
      );
    } finally {
      setButtonLoading(button, false);
    }
  }

  function boot() {
    const root = document.getElementById('learn-course-catalog');
    const detail = document.querySelector('.rn-learn-course-detail');

    if (!root && !detail) return;

    destroy();
    runtime.controller = new AbortController();

    const catalog = root ? createCatalog(root) : {
      root: detail || document,
      authenticated: bool(detail?.dataset?.authenticated),
      endpoints: {
        enroll: detail?.dataset?.enrollUrl || '/learn/api/courses/:id/enroll',
        bookmark: detail?.dataset?.bookmarkUrl || '/learn/api/courses/:id/bookmark',
        restart: detail?.dataset?.restartUrl || '/learn/api/courses/:id/restart',
        login: detail?.dataset?.loginUrl || '/auth-login-cover',
      },
      load: async () => {
        if (window.RawNode?.sdspa?.navigate) {
          return window.RawNode.sdspa.navigate(window.location.href);
        }
        window.location.reload();
        return null;
      },
    };

    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('[data-course-action][data-course-id]');
      if (!button) return;

      event.preventDefault();
      const action = clean(button.dataset.courseAction, 32);
      const id = clean(button.dataset.courseId, 120);

      if (!['enroll', 'bookmark', 'restart'].includes(action) || !id) return;

      void performCourseAction(button, action, id, catalog);
    }, { signal: runtime.controller.signal });

    runtime.instance = catalog;
  }

  function destroy() {
    runtime.requestController?.abort();
    runtime.requestController = null;

    runtime.controller?.abort();
    runtime.controller = null;
    runtime.instance = null;
  }

  let bootQueued = false;

  function scheduleBoot() {
    if (bootQueued) return;
    bootQueued = true;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        bootQueued = false;
        boot();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
  } else {
    scheduleBoot();
  }

  [
    'raw:updated',
    'raw:page',
    'rawnode:page:load',
    'rawnode:sdspa:page:load',
    'rawnode:sdspa:page:ready',
    'rawnode:sdspa:success',
  ].forEach((name) => {
    document.addEventListener(name, scheduleBoot);
  });
})();
