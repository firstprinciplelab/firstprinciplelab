'use strict';

// public/assets/js/learn-course-details.js

(() => {
  const GLOBAL = window;
  const RUNTIME_KEY = '__rawnodeLearnCourseDetail';
  const VERSION = 2;
  const LIFECYCLE_EVENTS = [
    'raw:updated',
    'raw:page',
    'rawnode:page:load',
    'rawnode:sdspa:page:load',
    'rawnode:sdspa:page:ready',
    'rawnode:sdspa:success',
  ];

  const previous = GLOBAL[RUNTIME_KEY];
  if (previous?.version >= VERSION) {
    previous.boot?.();
    return;
  }

  try {
    previous?.destroy?.();
  } catch {}

  const runtime = {
    version: VERSION,
    page: null,
    controller: null,
    player: null,
    bootTimer: null,
    globalController: new AbortController(),
  };

  GLOBAL[RUNTIME_KEY] = runtime;

  function clean(value, max = 500) {
    return String(value ?? '').trim().slice(0, max);
  }

  function bool(value) {
    return String(value || '').toLowerCase() === 'true';
  }

  function number(value, fallback = 0) {
    const output = Number(value);
    return Number.isFinite(output) ? output : fallback;
  }

  function templateUrl(template, values = {}) {
    return Object.entries(values).reduce(
      (url, [key, value]) => url.replace(
        new RegExp(`:${key}(?=/|$)`, 'g'),
        encodeURIComponent(String(value ?? '')),
      ),
      String(template || ''),
    );
  }

  function csrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.content || '';
  }

  function alertMessage(type, message) {
    const target = runtime.page?.querySelector('#learn-course-detail-alert');
    if (!target) return;

    target.replaceChildren();

    if (!message) return;

    const alert = document.createElement('div');
    alert.className = `alert alert-${type} d-flex align-items-start gap-3`;
    alert.setAttribute('role', 'alert');

    const icon = document.createElement('i');
    icon.className = `icon-base ti ${type === 'success' ? 'tabler-circle-check' : 'tabler-alert-circle'} icon-lg flex-shrink-0`;

    const text = document.createElement('div');
    text.textContent = String(message);

    alert.append(icon, text);
    target.append(alert);
  }

  async function request(url, options = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    const token = csrfToken();
    if (token) headers['X-CSRF-TOKEN'] = token;

    let body = options.body;
    if (body !== undefined && body !== null && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }

    const response = await fetch(url, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      signal: options.signal || runtime.controller?.signal,
      headers,
      body,
    });

    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json()
      : { message: await response.text() };

    if (!response.ok || payload?.ok === false) {
      const error = new Error(
        payload?.message || `Request failed with ${response.status}.`,
      );
      error.status = response.status;
      error.code = payload?.code || null;
      error.details = payload?.details || null;
      throw error;
    }

    return payload;
  }

  function setButtonLoading(button, loading, label = '') {
    if (!button) return;

    if (loading) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
        ${label || 'Working…'}
      `;
      return;
    }

    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }

  function currentCourseId() {
    return clean(runtime.page?.dataset.courseId, 100);
  }

  function isAuthenticated() {
    return bool(runtime.page?.dataset.authenticated);
  }

  function login() {
    const base = runtime.page?.dataset.loginUrl || '/auth-login-cover';
    const intended = `${location.pathname}${location.search}${location.hash}`;
    const url = new URL(base, location.origin);
    url.searchParams.set('intended', intended);
    location.assign(url.href);
  }

  async function refreshPage() {
    const sdspa = GLOBAL.RawNode?.sdspa;

    if (typeof sdspa?.navigate === 'function') {
      try {
        await sdspa.navigate(location.href, {
          replace: true,
          preserveScroll: true,
        });
        return;
      } catch {}
    }

    location.reload();
  }

  function updateBookmark(bookmarked) {
    if (!runtime.page) return;

    runtime.page.dataset.bookmarked = bookmarked ? 'true' : 'false';

    const button = runtime.page.querySelector('[data-course-action="bookmark"]');
    if (!button) return;

    button.setAttribute('aria-pressed', bookmarked ? 'true' : 'false');

    const icon = button.querySelector('[data-bookmark-icon]');
    const label = button.querySelector('[data-bookmark-label]');

    if (icon) {
      icon.classList.toggle('tabler-bookmark-filled', bookmarked);
      icon.classList.toggle('tabler-bookmark', !bookmarked);
    }

    if (label) label.textContent = bookmarked ? 'Saved' : 'Save';
  }

  function updateCourseProgress(course = {}) {
    const progress = Math.max(0, Math.min(100, number(course.progress_percent, 0)));
    const completed = Math.max(0, Math.trunc(number(course.completed_lessons, 0)));
    const total = Math.max(0, Math.trunc(number(course.total_lessons, 0)));

    runtime.page?.querySelectorAll('[data-course-progress-label]').forEach((node) => {
      node.textContent = `${progress}%`;
    });

    runtime.page?.querySelectorAll('[data-course-progress-bar]').forEach((node) => {
      node.style.width = `${progress}%`;
      node.setAttribute('aria-valuenow', String(progress));
    });

    runtime.page?.querySelectorAll('[data-course-completed-lessons]').forEach((node) => {
      node.textContent = String(completed);
    });

    runtime.page?.querySelectorAll('[data-course-total-lessons]').forEach((node) => {
      node.textContent = String(total);
    });
  }

  function updateSectionProgress(sectionId) {
    const section = runtime.page?.querySelector(`[data-course-section="${CSS.escape(sectionId)}"]`);
    if (!section) return;

    const checked = section.querySelectorAll('[data-lesson-progress]:checked').length;
    const target = section.querySelector('[data-section-completed]');
    if (target) target.textContent = String(checked);
  }

  async function enroll(button) {
    if (!isAuthenticated()) return login();

    const url = templateUrl(runtime.page.dataset.enrollUrl, {
      id: currentCourseId(),
    });

    setButtonLoading(button, true, 'Starting course…');
    alertMessage('', '');

    try {
      const result = await request(url, { method: 'POST', body: {} });
      alertMessage('success', result.message || 'Course started.');
      await refreshPage();
    } catch (error) {
      alertMessage('danger', error.message || 'The course could not be started.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function bookmark(button) {
    if (!isAuthenticated()) return login();

    const next = !bool(runtime.page.dataset.bookmarked);
    const url = templateUrl(runtime.page.dataset.bookmarkUrl, {
      id: currentCourseId(),
    });

    setButtonLoading(button, true, next ? 'Saving…' : 'Removing…');

    try {
      const result = await request(url, {
        method: 'POST',
        body: { bookmarked: next },
      });

      updateBookmark(Boolean(result.bookmarked));
      alertMessage('success', result.message || (next ? 'Course saved.' : 'Course removed.'));
    } catch (error) {
      alertMessage('danger', error.message || 'The bookmark could not be updated.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function restart(button) {
    if (!isAuthenticated()) return login();

    if (!window.confirm('Restart this course and reset all lesson progress?')) {
      return;
    }

    const url = templateUrl(runtime.page.dataset.restartUrl, {
      id: currentCourseId(),
    });

    setButtonLoading(button, true, 'Restarting…');

    try {
      const result = await request(url, { method: 'POST', body: {} });
      alertMessage('success', result.message || 'Course restarted.');
      await refreshPage();
    } catch (error) {
      alertMessage('danger', error.message || 'The course could not be restarted.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function share() {
    const shareData = {
      title: document.title,
      text: runtime.page?.querySelector('#learn-course-title')?.textContent?.trim() || 'RawNode course',
      url: location.href,
    };

    try {
      if (typeof navigator.share === 'function') {
        await navigator.share(shareData);
        return;
      }

      await navigator.clipboard.writeText(location.href);
      alertMessage('success', 'Course link copied to your clipboard.');
    } catch (error) {
      if (error?.name !== 'AbortError') {
        alertMessage('danger', 'The course link could not be shared.');
      }
    }
  }

  async function lessonProgress(input) {
    if (!isAuthenticated()) {
      input.checked = !input.checked;
      return login();
    }

    const lessonId = clean(input.dataset.lessonId, 100);
    const item = input.closest('[data-lesson-id]');
    const sectionId = item?.dataset.sectionId || '';
    const previous = !input.checked;
    const url = templateUrl(runtime.page.dataset.lessonProgressUrl, {
      id: currentCourseId(),
      lessonId,
    });

    input.disabled = true;
    item?.classList.toggle('is-complete', input.checked);

    try {
      const result = await request(url, {
        method: 'PATCH',
        body: { completed: input.checked },
      });

      item?.classList.toggle('is-complete', Boolean(result.lesson?.completed));
      input.checked = Boolean(result.lesson?.completed);
      updateSectionProgress(sectionId);
      updateCourseProgress(result.course || {});
      alertMessage('success', result.message || 'Lesson progress updated.');
    } catch (error) {
      input.checked = previous;
      item?.classList.toggle('is-complete', previous);
      alertMessage('danger', error.message || 'Lesson progress could not be updated.');
    } finally {
      input.disabled = false;
    }
  }

  function initializePlyr() {
    const video = runtime.page?.querySelector('#learn-course-preview-player');
    if (!video || typeof GLOBAL.Plyr !== 'function') return null;

    try {
      const player = new GLOBAL.Plyr(video, {
        controls: [
          'play-large',
          'play',
          'progress',
          'current-time',
          'mute',
          'volume',
          'settings',
          'fullscreen',
        ],
      });

      runtime.player = player;

      return () => {
        try {
          player.destroy();
        } catch {}
        if (runtime.player === player) runtime.player = null;
      };
    } catch (error) {
      console.warn('[RawNode Learn] Preview player could not initialize.', error);
      return null;
    }
  }

  function updateStickyOffset() {
    const navbar = document.querySelector('#layout-navbar, .layout-navbar');
    const height = navbar?.getBoundingClientRect?.().height || 0;
    const offset = Math.max(16, Math.round(height + 16));
    runtime.page?.style.setProperty('--learn-course-sticky-top', `${offset}px`);
  }

  function bindPage() {
    const signal = runtime.controller.signal;

    runtime.page.addEventListener('click', (event) => {
      const button = event.target.closest('[data-course-action]');
      if (!button || !runtime.page.contains(button)) return;

      event.preventDefault();

      switch (button.dataset.courseAction) {
        case 'enroll':
          void enroll(button);
          break;
        case 'bookmark':
          void bookmark(button);
          break;
        case 'restart':
          void restart(button);
          break;
        case 'share':
          void share();
          break;
        default:
          break;
      }
    }, { signal });

    runtime.page.addEventListener('change', (event) => {
      const input = event.target.closest('[data-lesson-progress]');
      if (!input || !runtime.page.contains(input)) return;
      void lessonProgress(input);
    }, { signal });

    window.addEventListener('resize', updateStickyOffset, {
      signal,
      passive: true,
    });

    updateStickyOffset();
  }

  function boot() {
    clearTimeout(runtime.bootTimer);

    runtime.bootTimer = setTimeout(() => {
      const page = document.getElementById('learn-course-detail-page');

      if (!page) {
        runtime.controller?.abort();
        runtime.controller = null;
        runtime.page = null;
        return;
      }

      if (runtime.page === page && runtime.controller && !runtime.controller.signal.aborted) {
        updateStickyOffset();
        return;
      }

      runtime.controller?.abort();
      try {
        runtime.player?.destroy?.();
      } catch {}
      runtime.player = null;

      runtime.page = page;
      runtime.controller = new AbortController();

      bindPage();
      const cleanupPlayer = initializePlyr();

      if (cleanupPlayer) {
        runtime.controller.signal.addEventListener('abort', cleanupPlayer, { once: true });
      }
    }, 0);
  }

  function scheduleBoot() {
    requestAnimationFrame(() => requestAnimationFrame(boot));
  }

  function destroy() {
    clearTimeout(runtime.bootTimer);
    runtime.controller?.abort();
    runtime.globalController?.abort();

    try {
      runtime.player?.destroy?.();
    } catch {}

    runtime.page = null;
    runtime.player = null;
  }

  runtime.boot = scheduleBoot;
  runtime.destroy = destroy;

  document.addEventListener('DOMContentLoaded', scheduleBoot, {
    once: true,
    signal: runtime.globalController.signal,
  });

  for (const eventName of LIFECYCLE_EVENTS) {
    window.addEventListener(eventName, scheduleBoot, {
      signal: runtime.globalController.signal,
    });
  }

  if (document.readyState !== 'loading') scheduleBoot();
})();
