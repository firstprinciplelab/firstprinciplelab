/* resources/assets/js/rawnode-reactive.js */

// ============================================================================
// RawNode Reactive Runtime (Client)
// - Zero-dependency, import-map friendly
// - Component auto-discovery + manifest support
// - SSR hydration friendly
// - Leak-safe disposal for reactive templates
// ============================================================================

import { createWSClient } from '#ws-client';
import { HTTPClient, createStore, createPersistedStore } from '#raw-fetch';
import { createCache } from '#create-cache';
import { $, configureDomxAutoDispose } from '#domx';
import {
    signal,
    computed,
    effect,
    reactive,
    batch,
    untrack,
    startTransition
} from '#reactivity';
import { html, h, renderInto, hydrate, htmlUnsafe } from '#html';
import {
    reactiveComponents,
    bootReactiveComponents,
    stopReactiveComponents,
    reactiveComponentBootState
} from '#reactive/component';

const G = typeof globalThis !== 'undefined' ? globalThis : window;

const VERSION = '3.0.0';

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

const isFn = (v) => typeof v === 'function';
const isObj = (v) => v !== null && typeof v === 'object';
const isPlainObject = (v) => {
    if (!isObj(v)) return false;
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
};

function deepMerge(target, source) {
    if (!isPlainObject(target) || !isPlainObject(source)) return target;
    for (const [k, v] of Object.entries(source)) {
        if (isPlainObject(v)) {
            if (!isPlainObject(target[k])) target[k] = {};
            deepMerge(target[k], v);
        } else {
            target[k] = v;
        }
    }
    return target;
}

function safeJSONParse(str, fallback = null) {
    try {
        return JSON.parse(str);
    } catch {
        return fallback;
    }
}

function getMeta(name) {
    if (typeof document === 'undefined') return null;
    const el = document.querySelector(`meta[name="${name}"]`);
    return el ? el.getAttribute('content') : null;
}

function nextMicrotask(fn) {
    if (typeof queueMicrotask === 'function') return queueMicrotask(fn);
    return Promise.resolve().then(fn);
}

function idle(fn, timeout = 800) {
    if (typeof requestIdleCallback === 'function') {
        const id = requestIdleCallback(fn, { timeout });
        return () => cancelIdleCallback(id);
    }
    const id = setTimeout(fn, 0);
    return () => clearTimeout(id);
}

function normalizeComponentName(name) {
    return String(name || '').trim();
}

function nameToPath(name) {
    return normalizeComponentName(name).replace(/\./g, '/');
}

function parseDataset(el) {
    const out = {};
    if (!el || !el.dataset) return out;
    for (const [k, raw] of Object.entries(el.dataset)) {
        if (raw === 'true') out[k] = true;
        else if (raw === 'false') out[k] = false;
        else if (raw === 'null') out[k] = null;
        else if (raw === 'undefined') out[k] = undefined;
        else if (raw !== '' && !Number.isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw)) out[k] = Number(raw);
        else if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) out[k] = safeJSONParse(raw, raw);
        else out[k] = raw;
    }
    return out;
}

function createEmitter() {
    const map = new Map();
    return {
        on(evt, fn) {
            if (!map.has(evt)) map.set(evt, new Set());
            map.get(evt).add(fn);
            return () => this.off(evt, fn);
        },
        off(evt, fn) {
            map.get(evt)?.delete(fn);
        },
        emit(evt, payload) {
            for (const fn of map.get(evt) || []) {
                try {
                    fn(payload);
                } catch (e) {
                    console.error('[RawNode] listener error:', e);
                }
            }
        }
    };
}

function disposeNode(node) {
    if (!node) return;
    try {
        if (isFn(node.__rnr_dispose)) node.__rnr_dispose();
    } catch (e) {
        console.warn('[RawNode] dispose __rnr_dispose error:', e);
    }
    try {
        if (Array.isArray(node.__h_disposers)) {
            for (const fn of node.__h_disposers) {
                try {
                    fn();
                } catch (e) {
                    console.warn('[RawNode] dispose __h_disposers error:', e);
                }
            }
            node.__h_disposers.length = 0;
        }
    } catch (e) {
        console.warn('[RawNode] dispose __h_disposers error:', e);
    }
}

function disposeTree(root) {
    if (!root) return;
    disposeNode(root);
    if (root.querySelectorAll) {
        root.querySelectorAll('*').forEach(disposeNode);
    } else if (root.childNodes) {
        root.childNodes.forEach(disposeTree);
    }
}

function toJSONClone(v) {
    // Converts proxies/complex values into a JSON-safe clone for persistence.
    // Best practice: keep persisted state JSON-serializable.
    try {
        return JSON.parse(JSON.stringify(v));
    } catch {
        return null;
    }
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
    ws: {
        enabled: true,
        // Live owns realtime on Live pages. Set this to false only when a page
        // intentionally needs an independent Reactive socket as well.
        shareLiveTransport: true,
        url: null,
        port: 3000,
        room: 'general'
    },
    components: {
        base: './components',
        manifestUrl: null,
        hunt: true,
        candidates: ['.js', '/index.js', '/controller.js'],
        preloadMargin: '240px',
        client: {
            enabled: true,
            observe: true,
            freeze: false,
            duplicate: 'error',
            maxDefinitions: 4096,
            maxInstances: 100000,
            maxPropsBytes: 64 * 1024,
            maxStateBytes: 512 * 1024,
            mutationBatchSize: 256,
            mutationBudgetMs: 5,
            maxMutationQueue: 20000
        }
    },
    dom: {
        autoDispose: true
    },
    dev: {
        enabled: !!(G.$raw?.dev?.enabled),
        hud: true,
        verbose: false
    }
};

const clone = (v) => {
    if (typeof structuredClone === 'function') return structuredClone(v);
    return JSON.parse(JSON.stringify(v));
};

const CONFIG = deepMerge(clone(DEFAULT_CONFIG), G.$raw?.reactive || {});

// ---------------------------------------------------------------------------
// Core Services
// ---------------------------------------------------------------------------

if (CONFIG.dom.autoDispose) {
    try {
        configureDomxAutoDispose({ enabled: true });
    } catch {
        // ignore
    }
}

function liveOwnsRealtimeTransport() {
    const boot = G[Symbol.for('RawNode.Live.BootState')];
    if (boot?.state === 'booting' || boot?.state === 'running' || boot?.engine) return true;
    if (G.RawNode?.Live || G.RawNode?.livePage || G.RawNode?.live) return true;
    try {
        return typeof document !== 'undefined' && Boolean(document.getElementById('rn-live-page-config'));
    } catch {
        return false;
    }
}

const socketClient = (() => {
    if (!CONFIG.ws.enabled) return null;

    // A Live page already has one canonical reconnecting transport. Opening the
    // historical Reactive socket here creates competing physical connections
    // to the same endpoint and can trigger connection-replacement loops.
    if (CONFIG.ws.shareLiveTransport !== false && liveOwnsRealtimeTransport()) return null;

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const port = CONFIG.ws.port || window.location.port || 3000;
    const url = CONFIG.ws.url || `${protocol}://${window.location.hostname}${port ? `:${port}` : ''}`;
    try {
        return createWSClient({ url }).core;
    } catch (e) {
        console.warn('[RawNode] WS client init failed:', e);
        return null;
    }
})();

const httpClient = new HTTPClient();

const appCache = createCache({
    maxSize: 1000,
    ttl: 0,
    persist: true,
    persistKey: 'RawNode_app_v1',
    broadcast: true
});

const componentStateCache = createCache({
    maxSize: 1000,
    ttl: 0,
    persist: true,
    persistKey: 'RawNode_component_state_v1',
    broadcast: false
});

const uiCache = createCache({
    maxSize: 800,
    ttl: 0,
    persist: false,
    broadcast: false
});

const cacheFacade = {
    get: (k, d) => appCache.get(k, d),
    set: (k, v, o) => {
        appCache.set(k, v, o);
        return v;
    },
    del: (k) => appCache.del(k),
    select: (k, def) => appCache.select(k, def),
    subscribe: (k, fn) => appCache.subscribe(k, fn),
    info: () => appCache.info?.() || appCache.stats?.()
};

const storeFacade = {
    app: appCache,
    ui: uiCache,
    state: componentStateCache,
    get: (k, d) => appCache.get(k, d),
    set: (k, v, o) => {
        appCache.set(k, v, o);
        return v;
    },
    select: (k, def) => appCache.select(k, def),
    subscribe: (k, fn) => appCache.subscribe(k, fn),
    hydrate: (snapshot) => appCache.hydrate?.(snapshot),
    serialize: () => appCache.serialize?.()
};

// ---------------------------------------------------------------------------
// Server State
// ---------------------------------------------------------------------------

function readServerState() {
    if (isObj(G.__RAW_STATE__)) return G.__RAW_STATE__;
    if (isObj(G.__RAWNODE_STATE__)) return G.__RAWNODE_STATE__;
    if (typeof document !== 'undefined') {
        const el = document.getElementById('__RAWNODE_STATE__');
        if (el) {
            const parsed = safeJSONParse(el.textContent?.trim() || '', null);
            if (isObj(parsed)) return parsed;
        }
    }
    return {};
}

let ServerStateRaw = readServerState();
let ServerState = reactive(ServerStateRaw);

// ---------------------------------------------------------------------------
// Component Registry + Manifest
// ---------------------------------------------------------------------------

const Events = createEmitter();

/** @type {Set<Function>} */
const Plugins = new Set();

function use(plugin, options = {}) {
    if (!isFn(plugin) || Plugins.has(plugin)) return API;
    Plugins.add(plugin);
    try {
        plugin(API, options);
    } catch (e) {
        console.error('[RawNode] plugin error:', e);
    }
    return API;
}

/** @type {Map<string, Function>} */
const RegisteredLoaders = new Map();

/** @type {Map<string, any>} */
const Manifest = new Map();

/** @type {Map<string, Promise<any>>} */
const LoadCache = new Map();

function registerComponent(name, loader, meta = {}) {
    name = normalizeComponentName(name);
    if (!name) throw new Error('RawNode.component(name, loader): name required');

    if (typeof loader === 'string') {
        const url = loader;
        loader = () => import(url);
        meta = { ...meta, url };
    }

    if (!isFn(loader)) throw new Error(`RawNode.component('${name}'): loader must be a function or url string`);

    RegisteredLoaders.set(name, loader);
    if (meta && Object.keys(meta).length) Manifest.set(name, { ...(Manifest.get(name) || {}), ...meta });

    return API;
}

function registerManifest(manifest) {
    if (!manifest) return;

    // Support either { components: { name: { url, type } } } or direct map.
    const map = manifest.components && isObj(manifest.components) ? manifest.components : manifest;
    if (!isObj(map)) return;

    for (const [name, entry] of Object.entries(map)) {
        if (typeof entry === 'string') {
            registerComponent(name, entry);
        } else if (isObj(entry) && typeof entry.url === 'string') {
            registerComponent(name, entry.url, entry);
        }
    }
}

async function maybeLoadManifest() {
    const inline = G.__RAWNODE_COMPONENT_MANIFEST__ || G.__RAW_COMPONENT_MANIFEST__;
    if (inline) {
        registerManifest(inline);
        return;
    }

    const url =
        CONFIG.components.manifestUrl ||
        getMeta('rawnode:component-manifest') ||
        getMeta('rawnode:components-manifest') ||
        null;

    if (!url) return;

    try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const json = await res.json();
        registerManifest(json);
        if (CONFIG.dev.verbose) console.log('[RawNode] loaded component manifest:', url);
    } catch (e) {
        console.warn('[RawNode] failed to load component manifest:', url, e);
    }
}

async function importFirst(candidates) {
    const errors = [];
    for (const url of candidates) {
        try {
            return await import(url);
        } catch (e) {
            errors.push({ url, error: e });
        }
    }

    const err = new Error(
        `Component import failed. Tried: ${candidates.join(', ')}. See .cause for details.`
    );
    err.cause = errors;
    throw err;
}

function resolveCandidates(rawName, el) {
    const componentPath = nameToPath(rawName);

    // 1) Explicit entry override: r-entry / data-entry / r-module
    const explicit =
        el?.getAttribute('r-entry') ||
        el?.dataset?.entry ||
        el?.getAttribute('r-module') ||
        null;

    if (explicit) {
        // Allow '#alias' (import-map) or relative/absolute URLs
        return [explicit];
    }

    // 2) Registered loader metadata
    const meta = Manifest.get(rawName);
    if (meta?.url) return [meta.url];

    // 3) Strategy hints
    const type = el?.dataset?.type;
    const base = CONFIG.components.base.replace(/\/$/, '');

    if (type === 'file') return [`${base}/${componentPath}.js`];
    if (type === 'dir' || type === 'index') return [`${base}/${componentPath}/index.js`];
    if (type === 'controller' || type === 'mvc') return [`${base}/${componentPath}/controller.js`];

    // 4) Hunt order
    if (!CONFIG.components.hunt) return [`${base}/${componentPath}.js`];

    const list = [];
    for (const suffix of CONFIG.components.candidates) {
        list.push(`${base}/${componentPath}${suffix}`);
    }
    return list;
}

function getComponentExport(mod, rawName) {
    const base = nameToPath(rawName).split('/').pop();
    return mod?.default || mod?.[base] || mod?.[rawName] || null;
}

async function loadComponent(rawName, el) {
    rawName = normalizeComponentName(rawName);
    if (!rawName) throw new Error('loadComponent: rawName required');

    // 1) Already registered
    const loader = RegisteredLoaders.get(rawName);
    if (loader) {
        if (!LoadCache.has(rawName)) LoadCache.set(rawName, Promise.resolve().then(loader));
        const mod = await LoadCache.get(rawName);
        return getComponentExport(mod, rawName);
    }

    // 2) Manifest / guess
    if (!LoadCache.has(rawName)) {
        const candidates = resolveCandidates(rawName, el);
        LoadCache.set(rawName, importFirst(candidates));
    }

    const mod = await LoadCache.get(rawName);
    return getComponentExport(mod, rawName);
}

async function prefetchComponent(rawName, el) {
    rawName = normalizeComponentName(rawName);
    if (!rawName) return;
    try {
        await loadComponent(rawName, el);
    } catch {
        // ignore prefetch errors; mount will show details
    }
}

// ---------------------------------------------------------------------------
// Component Scope
// ---------------------------------------------------------------------------

function createCtxProxy({ props, state, exposed, env }) {
    const base = {
        props,
        state,
        ...env
    };

    return new Proxy(base, {
        get(target, prop, receiver) {
            // Prevent "with" scope leaks
            if (prop === Symbol.unscopables) return undefined;

            if (prop in target) return Reflect.get(target, prop, receiver);

            if (exposed && prop in exposed) return exposed[prop];
            if (state && prop in state) return state[prop];
            if (props && prop in props) return props[prop];

            return undefined;
        },
        has(target, prop) {
            if (prop === Symbol.unscopables) return false;
            return (
                prop in target ||
                (exposed && prop in exposed) ||
                (state && prop in state) ||
                (props && prop in props)
            );
        }
    });
}

class ComponentScope {
    constructor(el, globalState, rawName) {
        this.el = el;
        this.name = rawName;
        this.globalState = globalState;

        this.cleanups = [];
        this.exposed = Object.create(null);

        // Services
        this.store = storeFacade;
        this.cache = cacheFacade;
        this.http = {
            get: (url, opts) => httpClient.get(url, opts),
            post: (url, body, opts) => httpClient.post(url, body, opts),
            put: (url, body, opts) => httpClient.put(url, body, opts),
            del: (url, opts) => httpClient.delete(url, opts)
        };

        this.socket = socketClient
            ? {
                  emit: (event, data, opts = {}) => {
                      if (opts.raw === true) return socketClient.emit(event, data);
                      const room = opts.room || CONFIG.ws.room;
                      return socketClient.emit('dispatch_signal', { room, event, data });
                  },
                  on: (event, callback) => {
                      socketClient.on(event, callback);
                      this.onUnmount(() => socketClient.off(event, callback));
                  },
                  off: (event, callback) => socketClient.off(event, callback)
              }
            : null;

        // DOM refs
        this.refs = new Proxy(
            {},
            {
                get: (_, k) => this.el.querySelector(`[r-ref="${String(k)}"]`)
            }
        );

        // Reactivity
        this.signal = signal;
        this.computed = computed;
        this.effect = effect;

        /**
         * Create/replace the component's primary reactive state.
         * Back-compat with v2: calling scope.reactive(...) updates `scope.state` + template ctx.
         */
        this.reactive = (data = {}, persistKey = null, { throttleMs = 120, assign = true } = {}) => {
            const s = this._makeReactive(data, persistKey, throttleMs);
            if (assign) {
                this.state = s;
                this._rebuildCtx();
            }
            return s;
        };

        this.watch = (fn) => {
            const stop = effect(() => fn(this.ctx));
            this.onUnmount(stop);
            return stop;
        };

        this.onUnmount = (fn) => {
            if (isFn(fn)) this.cleanups.push(fn);
        };

        this.expose = (obj) => {
            if (!isObj(obj)) return;
            Object.assign(this.exposed, obj);
        };

        // View rendering
        this._viewHandle = null;
        this.render = (view, { target = this.el, append = false } = {}) => {
            if (!target) return;

            // If we re-render, dispose previous view first.
            if (!append && this._viewHandle?.dispose) {
                try {
                    this._viewHandle.dispose();
                } catch {
                    // ignore
                }
                this._viewHandle = null;

                // Also dispose anything currently in the container.
                // NOTE: directive cleanups are handled by DomX auto-dispose when nodes are removed.
                disposeTree(target);
            }

            const node = typeof view === 'string' ? htmlUnsafe(view) : view;

            this._viewHandle = renderInto(target, node, {
                append,
                ctx: this.ctx,
                router: G.RawnodeReactive?.router || G.RawNodeRouter || null
            });
            return this._viewHandle;
        };

        this.hydrate = ({ target = this.el } = {}) => {
            if (!target) return;
            if (this._viewHandle?.dispose) {
                try {
                    this._viewHandle.dispose();
                } catch {
                    // ignore
                }
                this._viewHandle = null;
            }
            this._viewHandle = hydrate(target, null, {
                ctx: this.ctx,
                router: G.RawnodeReactive?.router || G.RawNodeRouter || null
            });
            return this._viewHandle;
        };

        // Factories
        this.createStore = createStore;
        this.createPersistedStore = createPersistedStore;

        // Capabilities
        this.$ = $;
        this.html = html;
        this.h = h;

        // Context proxy
        this.props = {};
        this.state = reactive({});
        this.env = {
            el: this.el,
            $: this.$,
            html: this.html,
            h: this.h,
            cache: this.cache,
            store: this.store,
            http: this.http,
            socket: this.socket,
            signal: this.signal,
            computed: this.computed,
            effect: this.effect,
            reactive,
            batch,
            untrack,
            startTransition,
            htmlUnsafe
        };
        this._rebuildCtx();
    }

    _rebuildCtx() {
        this.ctx = createCtxProxy({
            props: this.props,
            state: this.state,
            exposed: this.exposed,
            env: this.env
        });
    }

    _makeReactive(data, persistKey, throttleMs) {
        const initial = isObj(data) ? data : {};
        const key = persistKey ? String(persistKey) : null;

        let base = initial;
        if (key) {
            const cached = componentStateCache.get(key, null);
            if (cached && isObj(cached)) base = { ...base, ...cached };
        }

        const r = reactive(base);

        if (!key) return r;

        // Persist on writes (throttled)
        let timer = null;
        const save = () => {
            timer = null;
            try {
                const snapshot = toJSONClone(r);
                if (snapshot) componentStateCache.set(key, snapshot);
            } catch (e) {
                console.warn('[RawNode] persist failed:', key, e);
            }
        };

        const schedule = () => {
            if (timer) return;
            timer = setTimeout(save, throttleMs);
        };

        const proxy = new Proxy(r, {
            set(target, prop, value, receiver) {
                const ok = Reflect.set(target, prop, value, receiver);
                if (ok) schedule();
                return ok;
            },
            deleteProperty(target, prop) {
                const ok = Reflect.deleteProperty(target, prop);
                if (ok) schedule();
                return ok;
            }
        });

        this.onUnmount(() => {
            if (timer) clearTimeout(timer);
            // Best-effort final flush
            try {
                const snapshot = toJSONClone(r);
                if (snapshot) componentStateCache.set(key, snapshot);
            } catch {
                // ignore
            }
        });

        return proxy;
    }

    dispose() {
        // Dispose view (template hole effects, etc)
        try {
            this._viewHandle?.dispose?.();
        } catch {
            // ignore
        }

        // User cleanups
        for (const fn of this.cleanups.splice(0)) {
            try {
                fn();
            } catch (e) {
                console.warn('[RawNode] cleanup error:', e);
            }
        }

        // As a last resort, try to dispose any remaining reactive hooks on nodes.
        try {
            disposeTree(this.el);
        } catch {
            // ignore
        }
    }
}

// ---------------------------------------------------------------------------
// Mounting
// ---------------------------------------------------------------------------

/** @type {Map<Element, ComponentScope>} */
const InstanceMap = new Map();

function readPropsFor(el) {
    const rawKey = el.getAttribute('raw-key');
    let props = {};

    if (rawKey && ServerStateRaw && ServerStateRaw[rawKey]) props = { ...ServerStateRaw[rawKey] };

    const jsonProps = el.getAttribute('r-props');
    if (jsonProps) props = { ...props, ...(safeJSONParse(jsonProps, {}) || {}) };

    props = { ...props, ...parseDataset(el) };

    return props;
}

function normalizeComponentDefinition(result, scope) {
    // If component returns a function, treat it as cleanup.
    if (isFn(result)) return { cleanup: result };

    // If returns a DOM node / fragment / htmlUnsafe object, treat as view.
    if (result instanceof Node) return { view: result };

    // If returns string, treat as HTML.
    if (typeof result === 'string') return { view: htmlUnsafe(result) };

    // If returns object, allow { view, template, hydrate, methods, state, cleanup }
    if (isObj(result)) {
        const out = { ...result };
        if (isFn(out.methods)) {
            // allow methods() => ({...})
            out.methods = out.methods(scope.ctx);
        }
        return out;
    }

    return {};
}

async function mountComponent(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.__raw_mounting || el.__raw_mounted) return;
    if (!el.isConnected) return;

    const rawName = normalizeComponentName(el.getAttribute('r-component'));
    if (!rawName) return;

    el.__raw_mounting = true;
    el.setAttribute('raw-status', 'loading');

    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

    try {
        const Component = await loadComponent(rawName, el);
        if (!isFn(Component) && !isObj(Component)) throw new Error(`Invalid export for '${rawName}'`);

        const scope = new ComponentScope(el, ServerState, rawName);
        const props = readPropsFor(el);
        scope.props = props;

        // Rebuild ctx proxy so new props are visible to directives and templates.
        scope._rebuildCtx();

        // Controller execution
        let res;
        if (isFn(Component)) {
            res = await Component({
                el,
                props,
                scope,
                ctx: scope.ctx,
                // Services
                store: scope.store,
                http: scope.http,
                socket: scope.socket,
                cache: scope.cache,
                // Factories
                createStore: scope.createStore,
                createPersistedStore: scope.createPersistedStore,
                // Reactivity
                reactive,
                signal: scope.signal,
                computed: scope.computed,
                effect: scope.effect,
                startTransition,
                batch,
                untrack,
                // DOM / template
                $: scope.$,
                html: scope.html,
                h: scope.h,
                htmlUnsafe
            });
        } else {
            // Object component definition
            res = Component;
        }

        const def = normalizeComponentDefinition(res, scope);

        // Optional: attach methods into exposed scope for r-on
        if (def.methods && isObj(def.methods)) scope.expose(def.methods);

        // Optional: component can provide local state object to merge
        if (def.state && isObj(def.state)) {
            scope.state = reactive({ ...scope.state, ...def.state });
            scope._rebuildCtx();
        }

        // Render / hydrate
        const wantsHydrate =
            def.hydrate !== false &&
            (def.hydrate === true || el.getAttribute('r-hydrate') !== 'false');

        if (def.view || def.template) {
            const view = def.view || (isFn(def.template) ? await def.template(scope.ctx) : def.template);
            if (view) {
                scope.render(view, { append: false });
            } else if (wantsHydrate) {
                scope.hydrate();
            }
        } else if (wantsHydrate) {
            // Default behavior: hydrate existing DOM so r-* directives are live.
            scope.hydrate();
        }

        // Cleanup
        if (isFn(def.cleanup)) scope.onUnmount(def.cleanup);

        InstanceMap.set(el, scope);
        el.__raw_mounted = true;
        el.__raw_mounting = false;
        el.setAttribute('raw-status', 'mounted');

        const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
        Events.emit('mounted', { name: rawName, el, ms: end - start });

        if (CONFIG.dev.verbose) console.log(`[RawNode] ✔ Mounted: ${rawName} (${(end - start).toFixed(1)}ms)`);
    } catch (error) {
        el.__raw_mounting = false;
        el.__raw_mounted = false;
        el.setAttribute('raw-status', 'error');
        console.error(`[RawNode] ❌ Error mounting ${rawName}:`, error);
        Events.emit('error', { name: rawName, el, error });
    }
}

function unmountComponent(el) {
    // Cancel pending mount
    if (isFn(el?.__raw_mountCancel)) {
        try {
            el.__raw_mountCancel();
        } catch {
            // ignore
        }
        el.__raw_mountCancel = null;
    }

    const scope = InstanceMap.get(el);
    if (!scope) {
        if (el) {
            el.__raw_mounted = false;
            el.__raw_mounting = false;
            el.setAttribute?.('raw-status', 'unmounted');
        }
        return;
    }

    try {
        scope.dispose();
    } finally {
        InstanceMap.delete(el);
        el.__raw_mounted = false;
        el.__raw_mounting = false;
        el.setAttribute('raw-status', 'unmounted');
        Events.emit('unmounted', { name: scope.name, el });
    }
}

function scan(root = document) {
    if (!root) return;
    const nodes = root.querySelectorAll ? root.querySelectorAll('[r-component]') : [];
    nodes.forEach(scheduleMount);
    // If root itself is a component
    if (root.nodeType === 1 && root.hasAttribute?.('r-component')) scheduleMount(root);
}

function scheduleMount(el) {
    if (!el || el.nodeType !== 1) return;

    const rawName = el.getAttribute('r-component');
    const strategy = (el.getAttribute('r-load') || 'eager').toLowerCase();

    // Preload hint
    const preload = (el.getAttribute('r-preload') || '').toLowerCase();
    if (preload === 'true' || preload === 'eager') prefetchComponent(rawName, el);

    const doMount = () => {
        el.__raw_mountCancel = null;
        mountComponent(el);
    };

    if (strategy === 'manual') return;

    if (strategy === 'idle') {
        el.__raw_mountCancel = idle(doMount);
        return;
    }

    if (strategy === 'visible') {
        const io = new IntersectionObserver(
            (entries, observer) => {
                const e = entries[0];
                if (e && e.isIntersecting) {
                    observer.disconnect();
                    doMount();
                }
            },
            { root: null, rootMargin: CONFIG.components.preloadMargin, threshold: 0.01 }
        );
        io.observe(el);
        el.__raw_mountCancel = () => io.disconnect();
        return;
    }

    if (strategy === 'interaction') {
        const on = () => {
            off();
            doMount();
        };
        const off = () => {
            el.removeEventListener('pointerenter', on);
            el.removeEventListener('focusin', on);
            el.removeEventListener('click', on);
        };
        el.addEventListener('pointerenter', on, { once: true });
        el.addEventListener('focusin', on, { once: true });
        el.addEventListener('click', on, { once: true });
        el.__raw_mountCancel = off;
        return;
    }

    // eager
    doMount();
}

// ---------------------------------------------------------------------------
// Boot + DOM observation
// ---------------------------------------------------------------------------

let Booted = false;
let DomObserver = null;

function startDomObserver() {
    if (DomObserver || typeof MutationObserver === 'undefined') return;

    const toMount = new Set();
    const toUnmount = new Set();
    let scheduled = false;

    const flush = () => {
        scheduled = false;

        // Unmount first
        for (const el of toUnmount) {
            unmountComponent(el);
        }
        toUnmount.clear();

        // Mount
        for (const el of toMount) {
            scheduleMount(el);
        }
        toMount.clear();
    };

    const scheduleFlush = () => {
        if (scheduled) return;
        scheduled = true;
        nextMicrotask(flush);
    };

    DomObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
            // Added
            for (const n of m.addedNodes) {
                if (n?.nodeType !== 1) continue;
                if (n.hasAttribute?.('r-component')) toMount.add(n);
                n.querySelectorAll?.('[r-component]')?.forEach((el) => toMount.add(el));
            }

            // Removed
            for (const n of m.removedNodes) {
                if (n?.nodeType !== 1) continue;
                if (n.hasAttribute?.('r-component')) toUnmount.add(n);
                n.querySelectorAll?.('[r-component]')?.forEach((el) => toUnmount.add(el));
            }
        }
        scheduleFlush();
    });

    DomObserver.observe(document.body, { childList: true, subtree: true });
}

export async function shutdownRawNode(reason = 'application-shutdown') {
    if (!Booted && !DomObserver && !InstanceMap.size && !reactiveComponents.booted) return API;

    try {
        DomObserver?.disconnect?.();
    } catch {}
    DomObserver = null;

    for (const element of [...InstanceMap.keys()]) {
        try {
            unmountComponent(element);
        } catch (error) {
            Events.emit('error', { phase: 'shutdown:legacy-component', element, error });
        }
    }

    try {
        await stopReactiveComponents({
            dispose: true,
            reason,
        });
    } catch (error) {
        Events.emit('error', { phase: 'shutdown:reactive-components', error });
    }

    Booted = false;
    Events.emit('stopped', { version: VERSION, reason });
    return API;
}

export async function bootRawNode(options = {}) {
    if (Booted) return API;
    Booted = true;

    deepMerge(CONFIG, options);

    // Refresh server state (for soft navigations)
    ServerStateRaw = readServerState();
    ServerState = reactive(ServerStateRaw);

    // Merge server state into app cache (non-destructive)
    try {
        for (const [k, v] of Object.entries(ServerStateRaw || {})) {
            if (appCache.get(k, undefined) === undefined) appCache.set(k, v);
        }
    } catch {
        // ignore
    }

    await maybeLoadManifest();

    // Boot the canonical class-based component registry. It owns only
    // [data-rn-component] mounts; the historical r-component loader remains
    // available and unchanged below.
    const clientComponents = CONFIG.components?.client || {};
    if (clientComponents.enabled !== false) {
        await bootReactiveComponents({
            root: document,
            observe: clientComponents.observe !== false,
            freeze: clientComponents.freeze === true,
            registry: clientComponents,
        });
    }

    // Scan initial DOM
    scan(document);

    // Observe SPA mutations
    startDomObserver();

    Events.emit('booted', { version: VERSION });

    if (CONFIG.dev.enabled) {
        console.log(`⚡ [RawNode] Reactive Runtime v${VERSION} booted`);
    }

    return API;
}

// ---------------------------------------------------------------------------
// Global API
// ---------------------------------------------------------------------------

const API = {
    version: VERSION,

    // Plugins
    use,

    // Expose core libs (handy for userland components)
    libs: {
        // Reactivity
        signal,
        computed,
        effect,
        reactive,
        batch,
        untrack,
        startTransition,
        // DOM
        $, // DomX
        // Templates
        html,
        h,
        renderInto,
        hydrate,
        htmlUnsafe,
        // Fetch/store
        HTTPClient,
        createStore,
        createPersistedStore,
        createCache
    },

    // Config
    config: (opts) => {
        deepMerge(CONFIG, opts || {});
        return API;
    },

    // State + services
    get state() {
        return ServerState;
    },
    services: {
        http: httpClient,
        socket: socketClient,
        cache: cacheFacade,
        store: storeFacade
    },

    // Registry
    component: registerComponent,
    controller: registerComponent,
    reactiveComponents,
    clientComponent: (name, definition, options) => reactiveComponents.register(name, definition, options),
    reactiveComponentBootState,
    registerManifest,
    prefetch: prefetchComponent,

    // Lifecycle
    boot: bootRawNode,
    shutdown: shutdownRawNode,
    stop: shutdownRawNode,
    scan,
    mount: mountComponent,
    unmount: unmountComponent,
    instances: () => InstanceMap,

    // Events
    on: (evt, fn) => Events.on(evt, fn),
    off: (evt, fn) => Events.off(evt, fn)
};

G.RawNode = G.RawNode || {};
G.RawNode.Reactive = G.RawNode.Reactive || {};
Object.assign(G.RawNode.Reactive, API);

G.RawnodeReactive = G.RawnodeReactive || {};
G.RawnodeReactive.runtime = G.RawnodeReactive.runtime || {};
Object.assign(G.RawnodeReactive.runtime, API);

// Auto-boot
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            bootRawNode().catch((e) => console.error('[RawNode] boot error:', e));
        });
    } else {
        bootRawNode().catch((e) => console.error('[RawNode] boot error:', e));
    }
}

if (typeof window !== 'undefined') {
    const SHUTDOWN_LISTENER = Symbol.for('RawNodeReactive.RuntimeShutdownListener');
    if (!G[SHUTDOWN_LISTENER]) {
        G[SHUTDOWN_LISTENER] = true;
        window.addEventListener('pagehide', () => {
            void shutdownRawNode('pagehide');
        }, { once: true });
    }
}

