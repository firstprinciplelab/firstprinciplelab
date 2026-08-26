import { AssetRuntime } from '../assets/AssetRuntime.js';
import { DomCommitter } from '../dom/DomCommitter.js';
import { FocusScrollManager } from '../dom/FocusScrollManager.js';
import { HeadManager } from '../dom/HeadManager.js';
import { IntegrationManager } from '../integrations/IntegrationManager.js';
import { NavigationExperience } from '../experience/NavigationExperience.js';
import { ResponseParser } from '../protocol/ResponseParser.js';
import { EventBus } from '../support/EventBus.js';
import { SdspaNavigationCancelled, SdspaProtocolError } from '../support/errors.js';
import { shouldInterceptAnchor, shouldInterceptForm } from '../support/dom.js';
import { HistoryState } from './HistoryState.js';
import { NavigationStateMachine } from './NavigationStateMachine.js';
import { PageCache } from './PageCache.js';
import { PrefetchManager } from './PrefetchManager.js';

const VERSION = 3;
const SINGLETON_KEY = '__RAWNODE_SDSPA__';

export class SdspaClient {
  constructor(options = {}) {
    this.config = mergeConfig(defaultConfig(), globalThis.__RAWNODE_SDSPA_CONFIG__ || {}, options);
    this.document = options.document || document;
    this.window = options.window || window;
    this.fetch = options.fetch || globalThis.fetch.bind(globalThis);
    this.events = options.events || new EventBus({ namespace: 'sdspa', document: this.document });
    this.parser = options.parser || new ResponseParser(this.config.security);
    this.cache = options.cache || new PageCache(this.config.cache);
    this.history = options.historyManager || new HistoryState({ history: this.window.history });
    this.state = new NavigationStateMachine({ historyLimit: this.config.trace.historyLimit, onTransition: (phase, navigation, data) => this._onTransition(phase, navigation, data) });
    this.assetRuntime = options.assetRuntime || null;
    this.dom = options.dom || new DomCommitter({ document: this.document, target: this.config.target, layoutTarget: this.config.layoutTarget });
    this.head = options.head || new HeadManager({ document: this.document });
    this.focus = options.focus || new FocusScrollManager({ document: this.document, window: this.window });
    this.integrations = options.integrations || null;
    this.experience = options.experience || null;
    this.prefetchManager = null;
    this.currentPage = null;
    this.currentActivation = null;
    this.started = false;
    this.destroyed = false;
    this.listeners = [];
    this.activeNavigation = null;
    this.commitLock = Promise.resolve();
    this.traces = [];
    this.metrics = {
      initialActivations: 0, navigations: 0, ready: 0, cancelled: 0, failed: 0,
      networkRequests: 0, cacheHits: 0, prefetches: 0, hardFallbacks: 0,
    };
  }

  static async create(options = {}) {
    const client = new SdspaClient(options);
    client.assetRuntime = client.assetRuntime || await AssetRuntime.create({ document: client.document });
    client.integrations = client.integrations || new IntegrationManager({ assetRuntime: client.assetRuntime, document: client.document });
    client.experience = client.experience || new NavigationExperience({
      client,
      events: client.events,
      document: client.document,
      window: client.window,
      config: client.config.experience,
    });
    client.prefetchManager = new PrefetchManager({ ...client.config.prefetch, prefetch: (url, prefetchOptions) => client.prefetchUrl(url, prefetchOptions) });
    return client;
  }

  static instance() { return globalThis[SINGLETON_KEY]?.client || globalThis[SINGLETON_KEY] || null; }

  async start() {
    if (this.started) return this;
    if (this.destroyed) throw new Error('Destroyed SDSPA client cannot be restarted.');
    this._claimAuthority();
    this._installListeners();
    this.experience?.start?.();
    try {
      await this._activateInitialPage();
      this.started = true;
      return this;
    } catch (error) {
      this.experience?.destroy?.();
      for (const remove of this.listeners.splice(0)) {
        try { remove(); } catch {}
      }
      if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
      globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
      try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
      throw error;
    }
  }

  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.activeNavigation?.controller?.abort?.('destroyed');
    this.prefetchManager?.clear?.();
    this.experience?.destroy?.();
    for (const remove of this.listeners.splice(0)) remove();
    try { await this.integrations?.deactivate?.(this.currentActivation, { reason: 'destroyed', client: this }); } catch {}
    this.currentActivation = null;
    if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
    try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
    this.events.emit('sdspa:stopped', { client: this });
  }

  async navigate(url, options = {}) {
    if (!this.started) await this.start();
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) {
      this._hardNavigate(target.href);
      return null;
    }
    const method = String(options.method || 'GET').toUpperCase();
    if (target.href === this.window.location.href && !options.force && !options.form) return this.currentPage;
    if (
      !options.force &&
      this.activeNavigation?.navigation?.metadata?.url === target.href &&
      this.activeNavigation?.navigation?.metadata?.method === method
    ) {
      return await this.activeNavigation.promise;
    }
    this.activeNavigation?.controller?.abort?.(new SdspaNavigationCancelled('Superseded by a newer navigation.'));
    const controller = new AbortController();
    const navigation = this.state.begin({
      id: options.navigationId,
      url: target.href,
      method,
      popstate: options.popstate === true,
      prefetch: false,
      source: options.source || null,
      sourceElement: options.sourceElement || null,
    });
    const operation = this._performNavigation(target, { ...options, controller, navigation, signal: controller.signal });
    this.activeNavigation = { controller, navigation, promise: operation };
    try { return await operation; }
    finally { if (this.activeNavigation?.navigation.id === navigation.id) this.activeNavigation = null; }
  }

  async prefetch(url, options = {}) { return await this.prefetchUrl(url, options); }

  async prefetchUrl(url, options = {}) {
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) return null;
    const cached = this.cache.get(target.href);
    if (cached) return cached;
    const controller = new AbortController();
    try {
      const page = await this._fetchPage(target, {
        method: 'GET', signal: controller.signal, navigationId: `prefetch-${Date.now()}-${Math.random().toString(36).slice(2)}`, prefetch: true,
      });
      if (page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs });
      this.metrics.prefetches++;
      this.events.emit('sdspa:navigation:prefetched', { page, url: target.href, client: this });
      return page;
    } catch { return null; }
  }

  async prefetchPage(url, options = {}) { return await this.prefetchUrl(url, options); }
  async prefetchResource(url, options = {}) { return await this.prefetchUrl(url, options); }
  async reload(options = {}) { return await this.navigate(this.window.location.href, { ...options, force: true, replace: true }); }
  back() { this.window.history.back(); return this; }
  forward() { this.window.history.forward(); return this; }
  async stop() { return await this.destroy(); }
  clearCache() { return this.cache.clear(); }
  on(name, listener, options) { return this.events.on(name, listener, options); }
  snapshot() { return this.status(); }
  trace() { return this.traces.slice(-this.config.trace.historyLimit).map((entry) => ({ ...entry, timeline: [...(entry.timeline || [])] })); }
  get currentNavigation() { return this.activeNavigation?.navigation || null; }
  get currentLayout() { return this.currentPage?.layout || null; }
  get currentAssets() { return this.currentPage?.assets || []; }

  status() {
    return {
      version: VERSION,
      started: this.started,
      destroyed: this.destroyed,
      authority: globalThis.__RAWNODE_NAVIGATION_OWNER__,
      currentPage: this.currentPage ? summaryPage(this.currentPage) : null,
      state: this.state.snapshot(),
      cache: this.cache.snapshot(),
      assets: this.assetRuntime?.snapshot?.() || null,
      integrations: this.integrations?.snapshot?.() || null,
      experience: this.experience?.snapshot?.() || null,
      metrics: { ...this.metrics },
      listeners: this.listeners.length,
      traces: this.traces.slice(-this.config.trace.historyLimit),
    };
  }

  async _activateInitialPage() {
    const page = this.parser.initial(this.document);
    this.currentPage = page;
    const transaction = this.assetRuntime.begin(page);
    await this.assetRuntime.prepare(transaction);
    const prepared = await this.integrations.prepare(page);
    this.assetRuntime.commit(transaction);
    try {
      this.currentActivation = await this.integrations.activate(page, prepared, { client: this, initial: true, navigationId: page.navigationId, events: this.events });
      await this.assetRuntime.prepareDeferred(transaction);
      this.assetRuntime.finalize(transaction);
    } catch (error) {
      this.assetRuntime.rollback(transaction);
      throw error;
    }
    const ui = this.focus.capture(page);
    this.history.replace(page, ui, { initial: true });
    this.metrics.initialActivations++;
    this._emitReady(page, { initial: true, navigation: null });
  }

  async _performNavigation(target, options) {
    const { navigation, signal } = options;
    const trace = this._trace(navigation);
    const previousPage = this.currentPage;
    const previousActivation = this.currentActivation;
    const previousUi = previousPage ? this.focus.capture(previousPage) : null;
    let page = null;
    let assetTransaction = null;
    let preparedModules = null;
    let domTransaction = null;
    let headSnapshot = null;
    let deactivated = false;
    let activated = false;

    try {
      const allowed = await this.events.emitAsync('sdspa:navigation:before', { url: target.href, options, navigation, currentPage: previousPage, client: this }, { cancelable: true });
      if (!allowed) throw new SdspaNavigationCancelled('SDSPA navigation was cancelled by a before hook.', { navigationId: navigation.id });
      this.state.assert(navigation);
      this.state.transition('fetching');
      this.history.saveCurrent(previousUi || {});

      const method = String(options.method || 'GET').toUpperCase();
      const cached = method === 'GET' && !options.force ? this.cache.get(target.href) : null;
      if (cached) { page = cached; this.metrics.cacheHits++; }
      else {
        page = await this._fetchPage(target, { ...options, method, signal, navigationId: navigation.id });
        if (method === 'GET' && page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs, tags: page.cache.tags });
      }
      this.state.assert(navigation);
      this.state.transition('validated', { pageId: page.id, componentOnly: page.componentOnly });
      this.events.emit('sdspa:navigation:validated', { page, navigation, client: this });

      this.state.transition('preparing');
      assetTransaction = this.assetRuntime.begin(page);
      [preparedModules] = await Promise.all([
        this.integrations.prepare(page, { signal, client: this, navigationId: navigation.id }),
        this.assetRuntime.prepare(assetTransaction, { signal }),
      ]);
      this.state.assert(navigation);
      this.events.emit('sdspa:assets:prepared', { page, navigation, transaction: assetTransaction, client: this });

      await this._serializeCommit(async () => {
        this.state.assert(navigation);
        this.state.transition('leaving');
        await this.events.emitAsync('sdspa:page:leaving', { page: previousPage, nextPage: page, navigation, client: this });
        if (previousActivation) {
          await this.integrations.deactivate(previousActivation, { client: this, nextPage: page, navigationId: navigation.id, reason: 'navigation' });
          deactivated = true;
        }
        this.currentActivation = null;

        this.state.assert(navigation);
        this.state.transition('committing');
        headSnapshot = this.head.commit(page);
        domTransaction = this.dom.commit(previousPage, page);
        this.assetRuntime.commit(assetTransaction);
        this.events.emit('sdspa:dom:committed', { page, previousPage, navigation, transaction: domTransaction, client: this });

        this.state.transition('activating');
        this.events.emit('sdspa:page:activating', { page, previousPage, navigation, client: this });
        this.currentActivation = await this.integrations.activate(page, preparedModules, { client: this, previousPage, navigationId: navigation.id, events: this.events });
        activated = true;
        this.currentPage = page;
        this._writeHistory(page, previousUi, options);
        await this.focus.afterCommit(page, {
          popstate: options.popstate === true,
          saved: options.historyState?.ui || null,
          preserve: page.scroll?.preserve !== false ? previousUi : null,
        });
        await this.assetRuntime.prepareDeferred(assetTransaction, { signal });
        this.assetRuntime.finalize(assetTransaction);
      });

      this.state.ready({ pageId: page.id });
      this.metrics.navigations++;
      this.metrics.ready++;
      this._emitReady(page, { initial: false, navigation, previousPage });
      trace.status = 'ready';
      return page;
    } catch (error) {
      const aborted = signal.aborted || error?.name === 'AbortError' || error instanceof SdspaNavigationCancelled;
      if (activated && this.currentActivation) {
        try { await this.integrations.deactivate(this.currentActivation, { client: this, reason: 'rollback', navigationId: navigation.id }); } catch {}
      }
      if (domTransaction) try { domTransaction.rollback(); } catch {}
      if (headSnapshot) try { this.head.rollback(headSnapshot); } catch {}
      if (assetTransaction) try { this.assetRuntime.rollback(assetTransaction); } catch {}
      this.currentPage = previousPage;
      this.currentActivation = null;
      if (deactivated && previousPage) {
        try { this.currentActivation = await this.integrations.restore(previousPage, { client: this, reason: 'rollback', navigationId: navigation.id, events: this.events }); }
        catch (restoreError) {
          this._reportError(restoreError, navigation, previousPage);
          if (this.config.fallback.hardReload) this._hardNavigate(target.href);
        }
      } else this.currentActivation = previousActivation;

      if (aborted) {
        try { this.state.cancel(error?.message || 'aborted'); } catch {}
        this.metrics.cancelled++;
        this.events.emit('sdspa:navigation:cancelled', { error, navigation, page, currentPage: previousPage, client: this });
        trace.status = 'cancelled';
        return null;
      }
      try { this.state.fail(error); } catch {}
      this.metrics.failed++;
      this._reportError(error, navigation, page);
      trace.status = 'failed';
      if (this.config.fallback.hardReload && error?.recoverable !== false && !options.popstate) this._hardNavigate(target.href);
      throw error;
    } finally {
      trace.finishedAt = performance.now();
      trace.durationMs = trace.finishedAt - trace.startedAt;
      while (this.traces.length > this.config.trace.historyLimit) this.traces.shift();
    }
  }

  async _fetchPage(target, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/vnd.rawnode.sdspa+json, text/vnd.rawnode.sdspa+html;q=0.9, text/html;q=0.5');
    headers.set('X-RawNode-SDSPA', '1');
    headers.set('X-RawNode-SDSPA-Version', String(VERSION));
    headers.set('X-RawNode-SDSPA-Navigation', String(options.navigationId || `navigation-${Date.now()}`));
    headers.set('X-Requested-With', 'RawNodeSDSPA');
    if (options.prefetch) headers.set('X-RawNode-SDSPA-Prefetch', '1');
    if (this.currentPage) {
      headers.set('X-RawNode-SDSPA-Layout', this.currentPage.layout.key === false ? 'false' : String(this.currentPage.layout.key));
      if (this.currentPage.layout.build) headers.set('X-RawNode-SDSPA-Layout-Build', String(this.currentPage.layout.build));
      if (this.currentPage.importMap) headers.set('X-RawNode-SDSPA-Import-Map', String(this.currentPage.importMap));
      if (this.currentPage.build) headers.set('X-RawNode-SDSPA-Build', String(this.currentPage.build));
    }
    const csrf = this.document.querySelector('meta[name="csrf-token"]')?.content;
    if (csrf && method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-TOKEN', csrf);
    this.metrics.networkRequests++;
    const response = await this.fetch(target.href, {
      method,
      headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : options.body,
      credentials: this.config.client.fetchCredentials,
      redirect: 'follow',
      signal: options.signal,
    });
    if (!response.ok) {
      const error = new SdspaProtocolError(`SDSPA navigation failed with HTTP ${response.status}.`, {
        code: 'SDSPA_HTTP_ERROR',
        navigationId: options.navigationId,
        details: { status: response.status, url: response.url },
      });
      error.status = response.status;
      throw error;
    }
    const accepted = response.headers.get('x-rawnode-sdspa-accepted');
    const contentType = String(response.headers.get('content-type') || '');
    if (accepted === '0' || (!contentType.includes('rawnode.sdspa') && !contentType.includes('json') && !contentType.includes('html'))) {
      throw new SdspaProtocolError('Server response did not satisfy the SDSPA protocol contract.', { code: 'SDSPA_RESPONSE_NOT_ACCEPTED', navigationId: options.navigationId });
    }
    return await this.parser.response(response, { navigationId: options.navigationId, responseUrl: response.url, status: response.status });
  }

  _writeHistory(page, previousUi, options) {
    if (options.popstate) {
      this.history.replace(page, options.historyState?.ui || {}, { popstate: true });
      return;
    }
    const state = {};
    if (options.replace) this.history.replace(page, state);
    else this.history.push(page, state);
  }

  _installListeners() {
    const listen = (target, name, listener, options) => {
      target.addEventListener(name, listener, options);
      this.listeners.push(() => target.removeEventListener(name, listener, options));
    };
    listen(this.document, 'click', (event) => {
      const anchor = event.target?.closest?.('a');
      if (!shouldInterceptAnchor(anchor, event)) return;
      event.preventDefault();
      this.navigate(anchor.href, { source: 'click', sourceElement: anchor }).catch(() => {});
    }, true);
    listen(this.document, 'submit', (event) => {
      const form = event.target;
      if (!shouldInterceptForm(form)) return;
      event.preventDefault();
      const submitter = event.submitter;
      const method = String(submitter?.formMethod || form.method || 'GET').toUpperCase();
      const action = new URL(submitter?.formAction || form.action || this.window.location.href, this.window.location.href);
      const data = new FormData(form, submitter || undefined);
      if (method === 'GET') {
        action.search = new URLSearchParams([...data].map(([key, value]) => [key, String(value)])).toString();
        this.navigate(action.href, { method, form, source: 'form', sourceElement: submitter || form }).catch(() => {});
      } else this.navigate(action.href, { method, body: data, form, source: 'form', sourceElement: submitter || form }).catch(() => {});
    }, true);
    listen(this.window, 'popstate', (event) => {
      const state = this.history.read(event.state);
      this.navigate(this.window.location.href, { popstate: true, replace: true, force: true, historyState: state, source: 'popstate' }).catch(() => {});
    });
    listen(this.document, 'pointerover', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'pointerover' });
    }, { passive: true, capture: true });
    listen(this.document, 'focusin', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'focusin', delayMs: 0 });
    }, true);
    listen(this.window, 'beforeunload', () => {
      if (this.currentPage) this.history.saveCurrent(this.focus.capture(this.currentPage));
    });
  }

  _claimAuthority() {
    globalThis.__RAWNODE_NAVIGATION_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = true;
    globalThis.__RAWNODE_LIVE_SPA_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_REACTIVE_SPA_OWNER__ = 'sdspa';
    const live = globalThis.RawNodeLive || globalThis.rawnodeLive;
    try { live?.disableSpaNavigation?.('sdspa'); live?.setNavigationOwner?.('sdspa'); } catch {}
    this.document.documentElement.dataset.rnNavigationOwner = 'sdspa';
  }

  _emitReady(page, context) {
    const detail = { page, ...context, client: this, url: page.url, title: page.title, navigationId: context.navigation?.id || page.navigationId || null };
    this.events.emit('sdspa:navigation:ready', detail);
    for (const name of ['rawnode:spa:navigated', 'rawpress:spa:navigated', 'rawnode:sdspa:navigated', 'live:navigated']) {
      this.document.dispatchEvent(new CustomEvent(name, { detail }));
    }
  }

  _reportError(error, navigation, page) {
    const detail = { error, navigation, page, currentPage: this.currentPage, client: this };
    this.events.emit('sdspa:navigation:error', detail);
    if (this.config.client.debug) console.error('[RawNode SDSPA]', error);
  }

  _hardNavigate(url) {
    this.metrics.hardFallbacks++;
    this.window.location.assign(String(url));
  }

  _serializeCommit(operation) {
    const next = this.commitLock.catch(() => {}).then(operation);
    this.commitLock = next.catch(() => {});
    return next;
  }

  _trace(navigation) {
    const record = { id: navigation.id, url: navigation.metadata.url, method: navigation.metadata.method, startedAt: performance.now(), finishedAt: null, durationMs: null, status: 'running', timeline: navigation.timeline };
    this.traces.push(record);
    return record;
  }

  _onTransition(phase, navigation, data) {
    if (this.config.client.debug) console.debug('[RawNode SDSPA]', navigation.id, phase, data);
    this.events.emit(`sdspa:navigation:${phase}`, { navigation, phase, data, client: this }, { document: phase !== 'ready' });
  }
}

function defaultConfig() {
  return {
    target: '#app',
    layoutTarget: '#rn-layout',
    client: { debug: false, navigationTimeoutMs: 20_000, fetchCredentials: 'same-origin' },
    cache: { enabled: true, ttlMs: 30_000, maxEntries: 32, maxBytes: 8 * 1024 * 1024 },
    prefetch: { enabled: true, intentDelayMs: 65, maxConcurrent: 2, dataSaver: true },
    security: { sameOrigin: true, allowedModulePrefixes: ['#', '/', './', '../'] },
    trace: { enabled: false, historyLimit: 100 },
    fallback: { hardReload: true },
    experience: {
      feedback: {
        enabled: true,
        delayMs: 120,
        minimumVisibleMs: 180,
        progressSelector: '#rn-sdspa-progress,[data-rn-sdspa-progress]',
        announce: true,
        errorUi: true,
      },
      duplicateWindowMs: 750,
      dirtyForms: {
        enabled: true,
        message: 'You have unsaved changes. Leave this page?',
      },
    },
  };
}
function mergeConfig(...values) {
  const merge = (left, right) => {
    const output = { ...(left || {}) };
    for (const [key, value] of Object.entries(right || {})) {
      if (value && typeof value === 'object' && !Array.isArray(value) && left?.[key] && typeof left[key] === 'object' && !Array.isArray(left[key])) output[key] = merge(left[key], value);
      else output[key] = value;
    }
    return output;
  };
  return values.reduce(merge, {});
}
function summaryPage(page) { return { id: page.id, url: page.url, title: page.title, layout: page.layout, componentOnly: page.componentOnly, assets: page.assets.length, modules: page.modules.length }; }

export default SdspaClient;
