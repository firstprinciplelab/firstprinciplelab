
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { stableStringify, throwIfAborted } from '../internal/utils.js';
import { signal } from '../libs/reactivity.js';
import { RadixRouteTable } from './RadixRouteTable.js';
import { RouteBuilder } from './RouteBuilder.js';
import { NavigationTransaction } from './NavigationTransaction.js';
import { ComponentInstance } from '../components/ComponentInstance.js';

export class EnterpriseRouter extends EventBus {
  constructor(options = {}) {
    super({ maxListeners: options.maxListeners || 500, errorHandler: options.onError });
    this.runtime = options.runtime || null; this.base = options.base || '/'; this.mode = options.mode || 'history'; this.outlet = options.outlet || null;
    this.table = new RadixRouteTable(options.routes || []); this.middleware = [...(options.middleware || [])]; this.beforeEachHooks = []; this.afterEachHooks = [];
    this.current = signal(null, { name: options.signalName || `router:${this.runtime?.id || 'default'}` }); this.status = signal('idle');
    this.activeNavigation = null; this.currentScope = null; this.currentComponent = null; this.currentAssetOwner = null; this.prefetchCache = new Map(); this.keepAlive = new Map(); this.closed = false; this.started = false;
    this.serverSpa = options.serverSpa || null; this.render = options.render || null; this.notFound = options.notFound || null; this.errorBoundary = options.errorBoundary || null;
    if (this.runtime) { this.runtime.router = this; this.runtime.provide('router', this); }
  }
  add(input, component = null) { const route = input instanceof RouteBuilder ? input.build() : this.table.add(typeof input === 'string' ? { path: input, component } : input); if (input instanceof RouteBuilder) this.table.add(route); return route; }
  group(options, callback) {
    const routes = []; const api = { route: (path, component) => { const builder = new RouteBuilder({ path: `${options.prefix || ''}${path}`, component, middleware: options.middleware, meta: options.meta }); routes.push(builder); return builder; } };
    callback(api); for (const builder of routes) this.add(builder); return this;
  }
  beforeEach(fn) { this.beforeEachHooks.push(fn); return () => this.beforeEachHooks.splice(this.beforeEachHooks.indexOf(fn), 1); }
  afterEach(fn) { this.afterEachHooks.push(fn); return () => this.afterEachHooks.splice(this.afterEachHooks.indexOf(fn), 1); }
  use(fn) { this.middleware.push(fn); return this; }
  match(url) { const base = typeof location !== 'undefined' ? location.origin : 'http://rawnode.local'; return this.table.match(new URL(String(url), base)); }
  url(name, params, query) { return this.table.url(name, params, query); }

  async start(options = {}) {
    if (this.started) return this; this.started = true;
    if (typeof window !== 'undefined') {
      this._onPopState = () => void this.navigate(location.href, { source: 'popstate', replace: true, history: false }); window.addEventListener('popstate', this._onPopState);
      this._onClick = (event) => this._captureClick(event); document.addEventListener('click', this._onClick, true);
      this._onIntent = (event) => this._captureIntent(event); document.addEventListener('pointerover', this._onIntent, { passive: true, capture: true }); document.addEventListener('focusin', this._onIntent, true);
    }
    const initial = options.url || (typeof location !== 'undefined' ? location.href : '/'); if (options.navigate !== false) await this.navigate(initial, { source: 'start', replace: true, history: false }); return this;
  }
  _captureClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target?.closest?.('a[href]'); if (!anchor || anchor.target && anchor.target !== '_self' || anchor.hasAttribute('download') || anchor.dataset.router === 'false') return;
    const url = new URL(anchor.href, location.href); if (url.origin !== location.origin) return; event.preventDefault(); void this.navigate(url.href, { source: 'link', replace: anchor.dataset.replace === 'true' });
  }
  _captureIntent(event) { const anchor = event.target?.closest?.('a[href]'); if (!anchor) return; const url = new URL(anchor.href, location.href); if (url.origin === location.origin) void this.prefetch(url.href).catch(() => {}); }

  async navigate(target, options = {}) {
    if (this.closed) throw new Error('Router is closed.');
    this.activeNavigation?.abort(new Error('Navigation superseded by a newer request.'));
    const transaction = new NavigationTransaction(this, target, options); this.activeNavigation = transaction; this.status.set('navigating'); this.emit('navigation:start', transaction);
    const trace = this.runtime?.traces?.start?.('router.navigation', { attributes: { navigationId: transaction.id, target: String(target) } });
    try {
      transaction.setPhase('match');
      let match = this.match(target);
      if (!match && this.serverSpa?.enabled) return await this._navigateServerSpa(transaction, target, options, trace);
      if (!match) { if (this.notFound) match = { route: this.notFound, chain: [this.notFound], params: {}, query: {}, url: new URL(String(target), 'http://rawnode.local') }; else throw Object.assign(new Error(`No route matched ${target}`), { code: 'ROUTER_NOT_FOUND' }); }
      transaction.match = match;
      const context = this._context(transaction, match, options);
      transaction.setPhase('leave-guards'); await this._runLeaveGuards(context);
      transaction.setPhase('guards'); await this._runGuards(context);
      transaction.setPhase('middleware'); await runMiddleware([...this.middleware, ...match.route.middleware], context);
      transaction.setPhase('scope'); transaction.scope = this.runtime?.scope?.('navigation', { id: transaction.id, signal: transaction.signal });
      transaction.setPhase('assets');
      if (match.route.assets.length && this.runtime?.assets) { transaction.assetTransaction = this.runtime.assets.begin({ owner: transaction.id, previousOwner: this.currentAssetOwner, signal: transaction.signal, context }); transaction.assetTransaction.plan(match.route.assets); await transaction.assetTransaction.preload(); await transaction.assetTransaction.acquire(); }
      transaction.setPhase('loader');
      const cached = this.prefetchCache.get(cacheKey(match));
      transaction.data = cached?.data ?? (match.route.loader ? await match.route.loader(context) : null); transaction.assertCurrent();
      context.data = transaction.data;
      transaction.setPhase('render'); await this._renderMatch(context); transaction.assertCurrent();
      transaction.setPhase('head'); const head = await match.route.resolveHead(context); if (head) this.runtime?.assets?.head?.apply?.(head, transaction.id);
      transaction.setPhase('history'); if (options.history !== false && typeof history !== 'undefined') history[transaction.replace ? 'replaceState' : 'pushState'](options.state || {}, '', match.url.pathname + match.url.search + match.url.hash);
      transaction.setPhase('commit'); await transaction.assetTransaction?.commit?.({ head, releasePrevious: true });
      const previousScope = this.currentScope; this.currentScope = transaction.scope; this.currentAssetOwner = transaction.id; this.current.set({ ...match, data: transaction.data, navigationId: transaction.id, state: options.state || null }); transaction.commit();
      if (previousScope && previousScope !== this.currentScope) await previousScope.close();
      await this._after(context); this._applyScroll(match.route.scroll, options); this.status.set('idle'); this.emit('navigation:complete', transaction, context); trace?.end('ok', { route: match.route.name || match.route.path }); return this.current();
    } catch (error) {
      await transaction.rollback(); this.status.set(transaction.signal.aborted ? 'idle' : 'error'); trace?.end(transaction.signal.aborted ? 'aborted' : 'error', { message: error?.message });
      if (transaction.signal.aborted) { this.emit('navigation:aborted', transaction, error); return null; }
      this.emit('navigation:error', error, transaction); if (this.errorBoundary) return this.errorBoundary(error, { router: this, transaction }); if (transaction.match?.route?.errorBoundary) return transaction.match.route.errorBoundary(error, this._context(transaction, transaction.match, options)); throw error;
    } finally { if (this.activeNavigation === transaction) this.activeNavigation = null; }
  }

  _context(transaction, match, options) { return { router: this, runtime: this.runtime, transaction, signal: transaction.signal, route: match.route, chain: match.chain, params: match.params, query: match.query, url: match.url, from: this.current(), data: transaction.data, options, redirect: (to, opts = {}) => this.navigate(to, { ...opts, source: 'redirect', replace: true }) }; }
  async _runLeaveGuards(context) { const current = this.current(); if (!current?.chain) return; for (const route of [...current.chain].reverse()) for (const guard of route.beforeLeave || []) await evaluateGuard(guard, context); }
  async _runGuards(context) { for (const guard of this.beforeEachHooks) await evaluateGuard(guard, context); for (const route of context.chain) for (const guard of route.beforeEnter || []) await evaluateGuard(guard, context); }
  async _after(context) { for (const hook of this.afterEachHooks) await hook(context); }

  async _renderMatch(context) {
    const route = context.route; const outlet = typeof this.outlet === 'string' ? document?.querySelector?.(this.outlet) : this.outlet;
    if (this.render) return this.render(context, outlet);
    if (!outlet || typeof document === 'undefined') return route.component || route.view;
    if (route.pending && context.transaction.data instanceof Promise) outlet.replaceChildren(normalizeNode(route.pending));
    if (this.currentComponent) { if (route.keepAlive) this.keepAlive.set(this.current().route.name || this.current().route.path, this.currentComponent); else await this.currentComponent.close(); this.currentComponent = null; }
    if (route.component) {
      const key = route.name || route.path; let instance = route.keepAlive ? this.keepAlive.get(key) : null;
      if (!instance) { instance = new ComponentInstance(route.component, { runtime: this.runtime, scope: context.transaction.scope }); await instance.mount(outlet, { route: context, data: context.data }); }
      else { outlet.replaceChildren(instance.root); await instance.update({ route: context, data: context.data }); }
      this.currentComponent = instance; return instance;
    }
    if (typeof route.view === 'function') return renderValue(outlet, await route.view(context));
    if (route.view != null) return renderValue(outlet, route.view);
  }

  async prefetch(target, options = {}) {
    const match = this.match(target); if (!match || match.route.prefetch.mode === false || match.route.prefetch.mode === 'none') return null;
    const key = cacheKey(match); const existing = this.prefetchCache.get(key); if (existing && (!existing.expiresAt || existing.expiresAt > Date.now())) return existing;
    const controller = new AbortController(); const context = this._context({ id: `prefetch:${key}`, signal: controller.signal, assertCurrent() {}, transaction: null }, match, { ...options, prefetch: true });
    const promise = (async () => {
      if (match.route.assets.length && this.runtime?.assets) { const tx = this.runtime.assets.begin({ owner: `prefetch:${key}`, signal: controller.signal }); tx.plan(match.route.assets); await tx.preload(); await tx.rollback(); }
      const data = match.route.loader ? await match.route.loader(context) : null; const entry = { data, createdAt: Date.now(), expiresAt: match.route.cache.ttlMs ? Date.now() + match.route.cache.ttlMs : 0 }; this.prefetchCache.set(key, entry); return entry;
    })();
    this.prefetchCache.set(key, { promise, controller, createdAt: Date.now() }); try { return await promise; } catch (error) { this.prefetchCache.delete(key); throw error; }
  }

  async _navigateServerSpa(transaction, target, options, trace) {
    transaction.setPhase('server-spa:fetch'); const url = new URL(String(target), location.href); url.searchParams.set(this.serverSpa.queryParam || '__raw_spa_mode', '1');
    const response = await fetch(url, { signal: transaction.signal, headers: { [this.serverSpa.header || 'X-RawNode-SPA']: '1', Accept: 'text/html' } }); if (!response.ok) throw new Error(`SPA response failed (${response.status})`);
    const html = await response.text(); transaction.assertCurrent(); const parser = new DOMParser(); const doc = parser.parseFromString(html, 'text/html');
    const outlet = typeof this.outlet === 'string' ? document.querySelector(this.outlet) : this.outlet; const selector = this.serverSpa.selector || this.outlet || '#app'; const incoming = doc.querySelector(selector); if (!outlet || !incoming) throw new Error(`SPA outlet not found: ${selector}`);
    const assetTemplate = doc.querySelector('template[data-rn-assets]'); let assets = []; if (assetTemplate) { try { assets = JSON.parse(assetTemplate.innerHTML); } catch {} }
    if (assets.length && this.runtime?.assets) { transaction.assetTransaction = this.runtime.assets.begin({ owner: transaction.id, previousOwner: this.currentAssetOwner, signal: transaction.signal }); transaction.assetTransaction.plan(assets); await transaction.assetTransaction.preload(); await transaction.assetTransaction.acquire(); }
    transaction.setPhase('server-spa:render'); outlet.replaceChildren(...[...incoming.childNodes].map((node) => document.importNode(node, true))); document.title = doc.title || document.title;
    transaction.setPhase('server-spa:commit'); await transaction.assetTransaction?.commit?.({ releasePrevious: true }); if (options.history !== false) history[transaction.replace ? 'replaceState' : 'pushState']({}, '', new URL(String(target), location.href));
    this.currentAssetOwner = transaction.id; this.current.set({ route: { path: url.pathname, name: null }, chain: [], params: {}, query: Object.fromEntries(url.searchParams), url, data: null, navigationId: transaction.id, serverSpa: true }); transaction.commit(); this.status.set('idle'); trace?.end('ok', { serverSpa: true }); return this.current();
  }

  _applyScroll(policy, options) { if (typeof window === 'undefined' || options.scroll === false) return; if (policy === 'preserve') return; if (typeof policy === 'function') return policy(this.current()); if (policy && typeof policy === 'object') return window.scrollTo(policy); window.scrollTo({ top: 0, left: 0, behavior: policy === 'smooth' ? 'smooth' : 'auto' }); }
  snapshot() { return { started: this.started, closed: this.closed, status: this.status(), current: this.current(), activeNavigation: this.activeNavigation?.snapshot() || null, routes: this.table.snapshot(), prefetchEntries: this.prefetchCache.size, keepAlive: this.keepAlive.size }; }
  async close() { if (this.closed) return; this.closed = true; this.activeNavigation?.abort(new Error('Router closed.')); if (typeof window !== 'undefined') { window.removeEventListener('popstate', this._onPopState); document.removeEventListener('click', this._onClick, true); document.removeEventListener('pointerover', this._onIntent, true); document.removeEventListener('focusin', this._onIntent, true); } await this.currentComponent?.close?.(); await this.currentScope?.close?.(); for (const component of this.keepAlive.values()) await component.close?.(); this.keepAlive.clear(); this.prefetchCache.clear(); super.close(); }
}

async function evaluateGuard(guard, context) { throwIfAborted(context.signal); const result = await guard(context); if (result === false) throw Object.assign(new Error('Navigation blocked by guard.'), { code: 'ROUTER_GUARD_REJECTED' }); if (typeof result === 'string' || result instanceof URL) { await context.redirect(result); throw Object.assign(new Error('Navigation redirected.'), { code: 'ROUTER_REDIRECTED' }); } }
async function runMiddleware(stack, context) { let index = -1; const dispatch = async (position) => { if (position <= index) throw new Error('Router middleware called next() more than once.'); index = position; const middleware = stack[position]; if (!middleware) return; return middleware(context, () => dispatch(position + 1)); }; return dispatch(0); }
function cacheKey(match) { return `${match.route.name || match.route.path}:${stableStringify(match.params)}:${stableStringify(match.query)}`; }
function normalizeNode(value) { if (value?.nodeType != null) return value; const node = document.createTextNode(String(value ?? '')); return node; }
function renderValue(outlet, value) { if (value?.nodeType != null) outlet.replaceChildren(value); else if (value == null) outlet.replaceChildren(); else if (typeof value === 'string' && value.trim().startsWith('<')) { const template = document.createElement('template'); template.innerHTML = value; outlet.replaceChildren(template.content.cloneNode(true)); } else outlet.textContent = String(value); return outlet; }

export function createEnterpriseRouter(options = {}) { return new EnterpriseRouter(options); }
