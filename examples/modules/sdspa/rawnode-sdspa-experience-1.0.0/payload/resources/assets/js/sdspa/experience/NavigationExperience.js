'use strict';

export class NavigationExperience {
  constructor(options = {}) {
    this.client = options.client || null;
    this.events = options.events || this.client?.events || null;
    this.document = options.document || globalThis.document || null;
    this.window = options.window || globalThis.window || null;
    this.config = normalizeConfig(options.config || {});
    this.started = false;
    this.listeners = [];
    this.dirtyForms = new Set();
    this.progressTimer = null;
    this.progressShownAt = 0;
    this.current = null;
    this.lastError = null;
  }

  start() {
    if (this.started || !this.document || !this.events) return this;
    this.started = true;
    this._listenBus('sdspa:navigation:intercepted', (event) => this.begin(event.detail));
    this._listenBus('sdspa:navigation:fetching', (event) => this.pending(event.detail));
    this._listenBus('sdspa:navigation:ready', (event) => this.finish('ready', event.detail));
    this._listenBus('sdspa:navigation:cancelled', (event) => this.finish('cancelled', event.detail));
    this._listenBus('sdspa:navigation:error', (event) => this.fail(event.detail));
    this._listenBus('sdspa:navigation:before', (event) => this.guard(event));
    this._listenDom(this.document, 'input', (event) => this.markDirty(event.target), true);
    this._listenDom(this.document, 'change', (event) => this.markDirty(event.target), true);
    this._listenDom(this.document, 'reset', (event) => this.clearDirty(event.target), true);
    this._listenDom(this.document, 'submit', (event) => this.clearDirty(event.target), true);
    this._listenDom(this.window, 'online', () => this.setOnline(true));
    this._listenDom(this.window, 'offline', () => this.setOnline(false));
    this.setOnline(this.window?.navigator?.onLine !== false);
    return this;
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this._clearProgressTimer();
    for (const remove of this.listeners.splice(0)) {
      try { remove(); } catch {}
    }
    this.dirtyForms.clear();
    this._setBusy(false);
    this._setProgress(false);
  }

  begin(detail = {}) {
    this.current = detail.navigation || null;
    this.lastError = null;
    this.document.documentElement.dataset.rnSdspaState = 'pending';
    if (this.config.feedback.enabled === false) return;
    this._setBusy(true);
    this._markTrigger(detail.navigation?.metadata?.sourceElement || null, true);
    this._clearProgressTimer();
    this.progressTimer = this.window.setTimeout(() => {
      this.progressTimer = null;
      this.progressShownAt = performance.now();
      this._setProgress(true);
    }, this.config.feedback.delayMs);
  }

  pending() {
    if (!this.started) return;
    this.document.documentElement.dataset.rnSdspaState = 'loading';
  }

  async finish(state, detail = {}) {
    this.document.documentElement.dataset.rnSdspaState = state;
    if (this.config.feedback.enabled === false) {
      this.current = null;
      return;
    }
    this._clearProgressTimer();
    const remaining = this.progressShownAt
      ? Math.max(0, this.config.feedback.minimumVisibleMs - (performance.now() - this.progressShownAt))
      : 0;
    if (remaining) await new Promise((resolve) => this.window.setTimeout(resolve, remaining));
    this._setProgress(false);
    this._setBusy(false);
    this._clearPendingTriggers();
    this.progressShownAt = 0;
    this.current = null;
    if (state === 'ready') {
      this.clearDetachedDirtyForms();
      this.announce(detail.page?.title ? `${detail.page.title} loaded` : 'Page loaded');
    }
  }

  fail(detail = {}) {
    this.lastError = detail.error || null;
    this.finish('error', detail).catch(() => {});
    this.announce(this.lastError?.message || 'Navigation failed');
    const feedback = this.feedbackNode();
    if (feedback) {
      feedback.hidden = false;
      feedback.dataset.rnSdspaFeedbackState = 'error';
      const message = feedback.querySelector('[data-rn-sdspa-feedback-message]');
      if (message) message.textContent = this.lastError?.message || 'Navigation failed.';
    }
  }

  guard(event) {
    if (this.config.dirtyForms.enabled === false || this.dirtyForms.size === 0) return;
    const detail = event.detail || {};
    const submitted = detail.options?.form || null;
    const dirty = [...this.dirtyForms].filter((form) => form?.isConnected && form !== submitted);
    if (!dirty.length) return;
    const allowed = typeof this.config.dirtyForms.confirm === 'function'
      ? this.config.dirtyForms.confirm({ forms: dirty, detail, client: this.client })
      : this.window.confirm(this.config.dirtyForms.message);
    if (allowed === false) event.preventDefault();
  }

  markDirty(target) {
    const form = target?.closest?.('form[data-rn-dirty-guard], form[data-sdspa-dirty-guard]');
    if (!form) return;
    this.dirtyForms.add(form);
    form.dataset.rnDirty = 'true';
  }

  clearDirty(form) {
    if (!form?.matches?.('form')) return;
    this.dirtyForms.delete(form);
    delete form.dataset.rnDirty;
  }

  clearDetachedDirtyForms() {
    for (const form of this.dirtyForms) if (!form?.isConnected) this.dirtyForms.delete(form);
  }

  setOnline(online) {
    const value = online === true;
    this.document.documentElement.dataset.rnSdspaOnline = value ? 'true' : 'false';
    this.document.documentElement.classList.toggle('rn-sdspa-offline', !value);
    this.events.emit(value ? 'sdspa:network:online' : 'sdspa:network:offline', {
      online: value,
      client: this.client,
    });
    if (!value) this.announce('You are offline. Cached pages remain available.');
  }

  announce(text) {
    if (!this.config.feedback.announce) return;
    const node = this.document.getElementById('rn-sdspa-announcer')
      || this.document.querySelector('[data-rn-sdspa-announcer]');
    if (node) node.textContent = String(text || '');
  }

  feedbackNode() {
    if (this.config.feedback.errorUi === false) return null;
    let node = this.document.querySelector('[data-rn-sdspa-feedback]');
    if (node) return node;
    node = this.document.createElement('div');
    node.hidden = true;
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    node.dataset.rnSdspaFeedback = 'true';
    node.innerHTML = '<span data-rn-sdspa-feedback-message></span><button type="button" data-rn-sdspa-retry>Retry</button>';
    node.querySelector('[data-rn-sdspa-retry]')?.addEventListener('click', () => {
      node.hidden = true;
      this.client?.reload?.().catch(() => {});
    });
    this.document.body?.appendChild(node);
    return node;
  }

  snapshot() {
    return Object.freeze({
      started: this.started,
      state: this.document?.documentElement?.dataset?.rnSdspaState || 'idle',
      online: this.window?.navigator?.onLine !== false,
      dirtyForms: this.dirtyForms.size,
      progressVisible: this.progressShownAt > 0,
      lastError: this.lastError ? {
        name: this.lastError.name || 'Error',
        code: this.lastError.code || null,
        message: this.lastError.message || String(this.lastError),
      } : null,
    });
  }

  _setBusy(value) {
    const target = this.document.querySelector(this.client?.currentPage?.target || this.client?.config?.target || '#app');
    if (target) {
      if (value) target.setAttribute('aria-busy', 'true');
      else target.removeAttribute('aria-busy');
    }
  }

  _setProgress(value) {
    const selector = this.config.feedback.progressSelector;
    for (const element of this.document.querySelectorAll(selector)) {
      element.hidden = !value;
      element.setAttribute('aria-hidden', value ? 'false' : 'true');
      element.dataset.rnSdspaProgress = value ? 'visible' : 'hidden';
    }
  }

  _markTrigger(element, value) {
    if (!element?.setAttribute) return;
    if (value) {
      element.setAttribute('aria-busy', 'true');
      element.dataset.rnSdspaPending = 'true';
    } else {
      element.removeAttribute('aria-busy');
      delete element.dataset.rnSdspaPending;
    }
  }

  _clearPendingTriggers() {
    for (const element of this.document.querySelectorAll('[data-rn-sdspa-pending]')) this._markTrigger(element, false);
  }

  _clearProgressTimer() {
    if (this.progressTimer != null) this.window.clearTimeout(this.progressTimer);
    this.progressTimer = null;
  }

  _listenBus(name, listener) {
    const remove = this.events.on(name, listener);
    this.listeners.push(remove);
  }

  _listenDom(target, name, listener, options) {
    target?.addEventListener?.(name, listener, options);
    this.listeners.push(() => target?.removeEventListener?.(name, listener, options));
  }
}

function normalizeConfig(value) {
  return {
    feedback: {
      enabled: value.feedback?.enabled !== false,
      delayMs: bounded(value.feedback?.delayMs, 120, 0, 10_000),
      minimumVisibleMs: bounded(value.feedback?.minimumVisibleMs, 180, 0, 10_000),
      progressSelector: String(value.feedback?.progressSelector || '#rn-sdspa-progress,[data-rn-sdspa-progress]'),
      announce: value.feedback?.announce !== false,
      errorUi: value.feedback?.errorUi !== false,
    },
    duplicateWindowMs: bounded(value.duplicateWindowMs, 750, 0, 30_000),
    dirtyForms: {
      enabled: value.dirtyForms?.enabled !== false,
      message: String(value.dirtyForms?.message || 'You have unsaved changes. Leave this page?'),
      confirm: typeof value.dirtyForms?.confirm === 'function' ? value.dirtyForms.confirm : null,
    },
  };
}

function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

export default NavigationExperience;
