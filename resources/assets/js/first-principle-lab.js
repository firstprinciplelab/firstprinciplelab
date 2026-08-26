'use strict';

const BOOT_KEY = Symbol.for('FirstPrincipleLab.PublicShell');
const existing = globalThis[BOOT_KEY];

if (!existing?.started) {
  const runtime = createPublicShellRuntime();
  globalThis[BOOT_KEY] = runtime;
  runtime.start();
}

function createPublicShellRuntime() {
  const state = {
    started: false,
    navOpen: false,
    scrollFrame: 0,
    listeners: [],
  };

  function listen(target, event, handler, options) {
    if (!target?.addEventListener) return;
    target.addEventListener(event, handler, options);
    state.listeners.push([target, event, handler, options]);
  }

  function elements() {
    return {
      root: document.documentElement,
      body: document.body,
      header: document.querySelector('[data-fpl-header]'),
      toggle: document.querySelector('[data-fpl-nav-toggle]'),
      navigation: document.querySelector('[data-fpl-nav]'),
      main: document.querySelector('#app'),
    };
  }

  function setNavigation(open, options = {}) {
    const { toggle, navigation } = elements();
    if (!toggle || !navigation) return false;

    state.navOpen = Boolean(open);
    toggle.setAttribute('aria-expanded', String(state.navOpen));
    toggle.setAttribute('aria-label', state.navOpen ? 'Close navigation' : 'Open navigation');
    navigation.setAttribute('data-open', String(state.navOpen));

    if (!state.navOpen && options.restoreFocus === true) toggle.focus({ preventScroll: true });
    return state.navOpen;
  }

  function updateHeader() {
    state.scrollFrame = 0;
    const { header } = elements();
    if (header) header.setAttribute('data-scrolled', String(globalThis.scrollY > 8));
  }

  function scheduleHeaderUpdate() {
    if (state.scrollFrame) return;
    state.scrollFrame = requestAnimationFrame(updateHeader);
  }

  function normalizedPath(value) {
    try {
      const path = new URL(value, globalThis.location.href).pathname.replace(/\/+$/, '');
      return path || '/';
    } catch {
      return '/';
    }
  }

  function updateCurrentNavigation() {
    const current = normalizedPath(globalThis.location.href);
    for (const link of document.querySelectorAll('[data-fpl-nav-link][href]')) {
      const target = normalizedPath(link.href);
      const active = target === '/'
        ? current === '/'
        : current === target || current.startsWith(`${target}/`);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function navigationStarted() {
    const { body } = elements();
    body?.setAttribute('data-navigation', 'pending');
    setNavigation(false);
  }

  function navigationFinished() {
    const { body, main } = elements();
    body?.removeAttribute('data-navigation');
    updateCurrentNavigation();
    setNavigation(false);
    main?.setAttribute('aria-busy', 'false');
  }

  function onDocumentClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest('[data-fpl-nav-toggle]')) {
      setNavigation(!state.navOpen);
      return;
    }

    const navigation = target.closest('[data-fpl-nav]');
    if (navigation && target.closest('a[href]')) setNavigation(false);

    if (state.navOpen && !target.closest('[data-fpl-nav]') && !target.closest('[data-fpl-nav-toggle]')) {
      setNavigation(false);
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.navOpen) setNavigation(false, { restoreFocus: true });
  }

  function onResize() {
    if (globalThis.matchMedia('(min-width: 60.001rem)').matches) setNavigation(false);
  }

  function start() {
    if (state.started || typeof document === 'undefined') return runtime;
    state.started = true;

    document.documentElement.classList.remove('fpl-no-js');
    document.documentElement.classList.add('fpl-js');

    listen(document, 'click', onDocumentClick);
    listen(document, 'keydown', onKeydown);
    listen(globalThis, 'resize', onResize, { passive: true });
    listen(globalThis, 'scroll', scheduleHeaderUpdate, { passive: true });
    listen(globalThis, 'popstate', updateCurrentNavigation);

    for (const eventName of [
      'sdspa:navigation:before',
      'sdspa:navigation:started',
    ]) listen(document, eventName, navigationStarted);

    for (const eventName of [
      'sdspa:navigation:ready',
      'sdspa:navigation:cancelled',
      'sdspa:navigation:error',
      'rawnode:page:load',
      'rawnode:sdspa:page:load',
    ]) listen(document, eventName, navigationFinished);

    updateHeader();
    updateCurrentNavigation();
    return runtime;
  }

  function stop() {
    for (const [target, event, handler, options] of state.listeners.splice(0)) {
      try { target.removeEventListener(event, handler, options); } catch {}
    }
    if (state.scrollFrame) cancelAnimationFrame(state.scrollFrame);
    state.scrollFrame = 0;
    state.started = false;
    return runtime;
  }

  const runtime = Object.freeze({
    get started() { return state.started; },
    start,
    stop,
    close: stop,
    refresh() {
      updateHeader();
      updateCurrentNavigation();
      return runtime;
    },
    snapshot() {
      return Object.freeze({
        started: state.started,
        navOpen: state.navOpen,
        listeners: state.listeners.length,
        path: typeof location === 'undefined' ? null : location.pathname,
      });
    },
  });

  return runtime;
}
