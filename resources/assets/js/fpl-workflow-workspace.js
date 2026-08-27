'use strict';

const BOOT_KEY = Symbol.for('FirstPrincipleLab.WorkflowWorkspace');
const existing = globalThis[BOOT_KEY];

if (!existing?.started) {
  const runtime = createWorkflowWorkspaceRuntime();
  globalThis[BOOT_KEY] = runtime;
  runtime.start();
}

function createWorkflowWorkspaceRuntime() {
  const state = {
    started: false,
    menuOpen: false,
    listeners: [],
    submitting: new WeakSet(),
  };

  function listen(target, name, handler, options) {
    target?.addEventListener?.(name, handler, options);
    state.listeners.push([target, name, handler, options]);
  }

  function shell() {
    return document.querySelector('[data-fpl-workspace-shell]');
  }

  function announce(message) {
    const target = document.querySelector('[data-workspace-announcer]');
    if (!target) return;
    target.textContent = String(message || '');
    if (message) setTimeout(() => {
      if (target.textContent === message) target.textContent = '';
    }, 4500);
  }

  function setMenu(open, options = {}) {
    const root = shell();
    if (!root) return false;
    state.menuOpen = Boolean(open);
    root.setAttribute('data-menu-open', String(state.menuOpen));
    document.querySelector('[data-workspace-open]')
      ?.setAttribute('aria-expanded', String(state.menuOpen));
    if (!state.menuOpen && options.restoreFocus) {
      document.querySelector('[data-workspace-open]')?.focus?.();
    }
    return state.menuOpen;
  }

  function idempotencyValue() {
    if (globalThis.crypto?.randomUUID) {
      return `workflow-http:${globalThis.crypto.randomUUID()}`;
    }
    const bytes = new Uint8Array(16);
    globalThis.crypto?.getRandomValues?.(bytes);
    const random = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
    return `workflow-http:${Date.now().toString(36)}:${random || Math.random().toString(36).slice(2)}`;
  }

  function prepareForms(root = document) {
    for (const form of root.querySelectorAll?.('[data-workflow-form]') || []) {
      const input = form.querySelector('[data-idempotency-key]');
      if (input && !input.value) input.value = idempotencyValue();
    }
  }

  function onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest('[data-workspace-open]')) {
      setMenu(true);
      return;
    }
    if (
      target.closest('[data-workspace-close]')
      || target.closest('[data-workspace-overlay]')
    ) {
      setMenu(false, { restoreFocus: true });
      return;
    }
    if (target.closest('[data-workspace-sidebar] a[href]')) setMenu(false);
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.menuOpen) {
      setMenu(false, { restoreFocus: true });
    }
  }

  function onSubmit(event) {
    const form = event.target instanceof HTMLFormElement
      ? event.target
      : null;
    if (!form?.matches('[data-workflow-form]')) return;

    if (state.submitting.has(form)) {
      event.preventDefault();
      return;
    }

    const destructive = form.querySelector('[data-destructive="true"]');
    if (
      destructive
      && !globalThis.confirm('This transition changes the institutional record state. Continue?')
    ) {
      event.preventDefault();
      return;
    }

    const key = form.querySelector('[data-idempotency-key]');
    if (key && !key.value) key.value = idempotencyValue();

    state.submitting.add(form);
    form.setAttribute('aria-busy', 'true');
    for (const button of form.querySelectorAll('button[type="submit"]')) {
      button.disabled = true;
      button.setAttribute('data-loading', 'true');
      button.dataset.originalLabel ||= button.textContent;
      button.textContent = 'Committing…';
    }
    announce('Workflow transition is being committed.');
  }

  function resetForms() {
    for (const form of document.querySelectorAll('[data-workflow-form]')) {
      state.submitting.delete(form);
      form.removeAttribute('aria-busy');
      const key = form.querySelector('[data-idempotency-key]');
      if (key) key.value = idempotencyValue();
      for (const button of form.querySelectorAll('button[type="submit"]')) {
        button.disabled = false;
        button.removeAttribute('data-loading');
        if (button.dataset.originalLabel) {
          button.textContent = button.dataset.originalLabel;
        }
      }
    }
  }

  function start() {
    if (state.started || typeof document === 'undefined') return runtime;
    state.started = true;
    document.documentElement.classList.remove('fpl-workspace-no-js');
    document.documentElement.classList.add('fpl-workspace-js');

    listen(document, 'click', onClick);
    listen(document, 'keydown', onKeydown);
    listen(document, 'submit', onSubmit);
    listen(globalThis, 'pageshow', resetForms);
    listen(globalThis, 'resize', () => {
      if (globalThis.matchMedia('(min-width: 70.001rem)').matches) setMenu(false);
    }, { passive: true });

    prepareForms();
    return runtime;
  }

  function stop() {
    for (const [target, name, handler, options] of state.listeners.splice(0)) {
      try { target.removeEventListener(name, handler, options); } catch {}
    }
    state.started = false;
    setMenu(false);
    return runtime;
  }

  const runtime = Object.freeze({
    get started() { return state.started; },
    start,
    stop,
    refresh(root = document) {
      prepareForms(root);
      return runtime;
    },
    snapshot() {
      return Object.freeze({
        started: state.started,
        menuOpen: state.menuOpen,
        listeners: state.listeners.length,
      });
    },
  });

  return runtime;
}
