
"use strict";

// src/http/Router.js

import { Trie } from "./routing/Trie.js";
import { RouteRegistrar } from "./routing/RouteRegistrar.js";

const EMPTY_PARAMS = Object.freeze(Object.create(null));

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];

function isPromise(v) {
    return v && typeof v.then === "function";
}

function rawResponseOf(res) {
    if (!res) return null;
    if ("raw" in Object(res)) {
        const raw = res.raw;
        return raw && typeof raw.end === "function" ? raw : null;
    }
    return typeof res.end === "function" ? res : null;
}

function responseWritable(res) {
    const raw = rawResponseOf(res);
    return !!raw && !raw.headersSent && !raw.destroyed && !raw.closed && !raw.writableEnded && !raw.writableFinished;
}

function invokeTrackedHandler(res, invoke, onRejected) {
    const release = typeof res?._beginAsync === "function" ? res._beginAsync() : () => {};

    try {
        const value = invoke();
        if (!isPromise(value)) {
            release();
            return value;
        }

        const handled = Promise.resolve(value).catch(onRejected);
        Promise.resolve(handled).then(release, release);
        return handled;
    } catch (error) {
        release();
        return onRejected(error);
    }
}

// Flatten nested handler arrays, BUT treat controller tuples like [ControllerClass, "method"] as a single item.
function flattenHandlers(list) {
    const out = [];
    const stack = Array.isArray(list) ? list.slice() : [list];
    while (stack.length) {
        const item = stack.shift();
        if (Array.isArray(item) && !(item.length === 2 && typeof item[1] === "string")) {
            // Nested handler array: flatten
            stack.unshift(...item);
        } else if (item != null) {
            out.push(item);
        }
    }
    return out;
}

const PARAM_NAME_RE = /:([A-Za-z0-9_]+)/g;
function extractParamNames(path) {
    const names = [];
    let m;
    while ((m = PARAM_NAME_RE.exec(path))) names.push(m[1]);
    return names;
}

function normalizeUsePrefix(prefix) {
    if (!prefix) return "/";
    if (prefix === "/") return "/";
    // ensure leading slash, no trailing slash
    let p = prefix.startsWith("/") ? prefix : `/${prefix}`;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function prefixMatchesRoute(prefix, routePath) {
    const p = normalizeUsePrefix(prefix);
    if (p === "/") return true;
    if (!routePath.startsWith(p)) return false;
    const nextChar = routePath.charAt(p.length);
    return nextChar === "" || nextChar === "/"; // "/api" matches "/api" and "/api/*", not "/apix"
}

function joinRouteNamePrefix(prefix, name) {
    const p = String(prefix || "");
    const n = String(name || "");
    if (!p) return n;
    if (!n) return p;
    return p.endsWith(".") || n.startsWith(".") ? p + n : p + "." + n;
}

function normalizeRoutePrefix(prefix) {
    if (!prefix) return "";
    let p = String(prefix);
    if (!p.startsWith("/")) p = "/" + p;
    return p.length > 1 ? p.replace(/\/+$/g, "") : p;
}

function methodExists(Controller, action) {
    if (!Controller) return false;
    const proto = typeof Controller === "function" ? Controller.prototype : Controller;
    return !!proto && typeof proto[action] === "function";
}

function normalizeMiddlewareRef(ref) {
    if (typeof ref !== "string") return { exact: ref, name: ref, params: [] };
    const exact = ref;
    const i = ref.indexOf(":");
    if (i === -1) return { exact, name: ref, params: [] };
    const name = ref.slice(0, i);
    const params = ref.slice(i + 1).split(",").map((x) => x.trim()).filter(Boolean);
    return { exact, name, params };
}

// Express-like handler chain composer (supports error middleware by arity 4).
function composeHandlers(handlers) {
    const fns = flattenHandlers(handlers);
    return function composed(req, res, next) {
        let idx = 0;
        const dispatch = (err) => {
            if (idx >= fns.length) return next ? next(err) : undefined;
            const fn = fns[idx++];
            try {
                if (err) {
                    if (typeof fn === "function" && fn.length === 4) {
                        invokeTrackedHandler(res, () => fn(err, req, res, dispatch), dispatch);
                    } else {
                        dispatch(err);
                    }
                    return;
                }
                if (typeof fn === "function" && fn.length === 4) return dispatch(); // skip error middleware
                invokeTrackedHandler(res, () => fn(req, res, dispatch), dispatch);
            } catch (e) {
                dispatch(e);
            }
        };
        dispatch();
    };
}

function normalizeRoutePath(path) {
    let p = String(path || "/");
    if (!p.startsWith("/")) p = "/" + p;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function singularize(value) {
    const s = String(value || "id");
    if (s.endsWith("ies")) return s.slice(0, -3) + "y";
    if (s.endsWith("s") && s.length > 1) return s.slice(0, -1);
    return s || "id";
}

const ULTRA_INTERNAL_ERROR = Buffer.from("Internal Server Error");

/**
 * Ultra-fast Router:
 * - Per-method Trie (GET/POST/...)
 * - O(1) static route matches (via Trie.staticRoutes)
 * - No regex compilation in the hot path
 * - Group prefix/middleware applied at registration time (no post-mutation loop)
 * - Route pipeline compiled lazily once (first hit) and reused
 */
export class Router {
    constructor() {
        this.routes = [];
        this.middlewareMap = Object.create(null);

        this._trees = Object.create(null); // method -> Trie
        this._groupStack = [];

        // Express-like additions
        this._seq = 0; // monotonically increasing registration order
        this._routeId = 0; // internal route id counter

        this._useLayers = []; // [{ prefix, middleware[], order }]
        this._paramHandlers = Object.create(null); // { [paramName]: fn[] }
        this._namedRoutes = new Map(); // name -> route
        this._lastRoute = null;
        this._fallbackRoute = null;

        // Reusable output object to avoid per-request allocations from Trie.search()
        // NOTE: This object is reused; consumers must copy out handler/params immediately.
        this._matchOut = { handler: null, params: null };
    }

    // ---- Public API ----
    get(path, ...handlers) {
        return this.add("GET", path, ...handlers);
    }

    post(path, ...handlers) {
        return this.add("POST", path, ...handlers);
    }

    put(path, ...handlers) {
        return this.add("PUT", path, ...handlers);
    }

    patch(path, ...handlers) {
        return this.add("PATCH", path, ...handlers);
    }

    delete(path, ...handlers) {
        return this.add("DELETE", path, ...handlers);
    }

    options(path, ...handlers) {
        return this.add("OPTIONS", path, ...handlers);
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    /**
     * Express-style: register the same handler(s) for all HTTP methods.
     */
    all(path, ...handlers) {
        for (const method of HTTP_METHODS) {
            this.add(method, path, ...handlers);
        }
        return this;
    }

    /**
     * Express-style middleware registration.
     *
     * Note: Unlike Express, RawNode's Router is route-trie based; middleware added via `use()`
     * is applied to matching *routes* (not unmatched URLs), and ordering is respected for
     * middleware registered *before* a route is added.
     *
     * Supported:
     *   router.use(fn)
     *   router.use(fn1, fn2, ...)
     *   router.use("/prefix", fn)
     *   router.use("/prefix", fn1, fn2, ...)
     *   router.use("/prefix", otherRouter)   (mount)
     */
    use(...args) {
        if (!args.length) return this;

        let prefix = "/";
        let rest = args;

        if (typeof args[0] === "string") {
            prefix = normalizeUsePrefix(args[0]);
            rest = args.slice(1);
        }

        if (!rest.length) return this;

        // Mounting another Router
        if (rest.length === 1 && rest[0] instanceof Router) {
            return this._mount(prefix, rest[0]);
        }

        const middleware = flattenHandlers(rest);
        if (!this._useLayers) this._useLayers = [];

        this._useLayers.push({
            prefix,
            middleware,
            order: ++this._seq,
        });

        // Only routes added AFTER this use() should be affected automatically;
        // but in case there are already-compiled routes (e.g., hot reload), invalidate.
        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style param middleware: router.param("id", fn)
     * fn signature: (req, res, next, value, name)
     */
    param(name, ...fns) {
        if (!name) return this;
        const list = flattenHandlers(fns).filter((fn) => typeof fn === "function");
        if (!list.length) return this;

        if (!this._paramHandlers) this._paramHandlers = Object.create(null);
        if (!this._paramHandlers[name]) this._paramHandlers[name] = [];
        this._paramHandlers[name].push(...list);

        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style route builder: router.route("/x").get(...).post(...)
     */
    route(path) {
        const router = this;
        const builder = {
            get: (...h) => (router.get(path, ...h), builder),
            post: (...h) => (router.post(path, ...h), builder),
            put: (...h) => (router.put(path, ...h), builder),
            patch: (...h) => (router.patch(path, ...h), builder),
            delete: (...h) => (router.delete(path, ...h), builder),
            options: (...h) => (router.options(path, ...h), builder),
            head: (...h) => (router.head(path, ...h), builder),
            all: (...h) => (router.all(path, ...h), builder),
            middleware: (...m) => (router.middleware(...m), builder),
            name: (n) => (router.name(n), builder),
            where: (param, pattern) => (router.where(param, pattern), builder),
            raw: () => (router.raw(), builder),
        };
        return builder;
    }

    /**
     * Live full-page integration sugar:
     *
     * Router.live('counter', Counter, {
     *   path: '/counter-test',
     *   view: 'counter_page',
     *   props: { count: 0 },
     *   register: true,        // default true
     *   middleware: [ ... ]     // optional
     * })
     *
     * In the view, you can do:
     *   @live('counter', { count: 0 })
     * or (if you want Router to provide vars):
     *   @live(liveKey, liveProps)
     */
    live(nameOrPath, ComponentOrName, options = {}) {
        const toKebab = (s) =>
            String(s || "")
                .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
                .replace(/[_\s]+/g, "-")
                .replace(/-+/g, "-")
                .toLowerCase();

        const normalizeKey = (key) => {
            // support dot-names: "admin.userTable" -> "admin.user-table"
            const parts = String(key || "")
                .split(".")
                .map((p) => p.trim())
                .filter(Boolean);
            return parts.map(toKebab).join(".");
        };

        const isPathFirst = typeof nameOrPath === "string" && nameOrPath.trim().startsWith("/");

        let componentName = "";
        let Component = ComponentOrName;
        let path = "";

        // ------------------------------------------------------------
        // Overload support:
        //
        // 1) Existing: Router.live('counter', Counter, { path, view, key, props })
        //
        // 2) New:      Router.live('/counter', Counter, { props })
        // 3) New:      Router.live('/counter', 'Counter', { props })
        // ------------------------------------------------------------
        if (isPathFirst) {
            path = nameOrPath.trim();

            if (typeof ComponentOrName === "string") {
                componentName = normalizeKey(ComponentOrName);
                Component = null; // string means "already registered"
            } else if (typeof ComponentOrName === "function") {
                const hinted =
                    options.name || ComponentOrName.componentName || ComponentOrName.key || ComponentOrName.name;

                componentName = normalizeKey(hinted);
            } else {
                throw new Error(
                    "Router.live(path, Component) expects a component class/function or a registered name string."
                );
            }

            if (!componentName) {
                throw new Error(
                    "Router.live(path, Component) could not infer component name. Pass { name: 'counter' }."
                );
            }

            // In path-first mode, default to full-page HTML (no view file needed)
            if (options.view === undefined) options.view = false;
            if (options.page === undefined) options.page = true;
        } else {
            // Existing behavior (name-first)
            componentName = normalizeKey(nameOrPath);
            if (!componentName) throw new Error("Router.live(name, ...) missing component name.");

            const segs = componentName.split(".").filter(Boolean);
            const defaultPath = "/" + segs.join("/"); // "admin.user-table" -> "/admin/user-table"
            path = options.path || options.uri || defaultPath;
        }

        const segs = componentName.split(".").filter(Boolean);

        // Match existing defaults, but dot-safe:
        const defaultView = segs.join("_") + "_page";
        const defaultKey = segs[segs.length - 1] || "component";

        const viewName = options.view === false ? false : options.view || defaultView;

        const key = options.key || defaultKey;

        const propsFactory =
            options.props !== undefined ? options.props : options.data !== undefined ? options.data : {};

        const pageDataFactory = options.pageData || {};

        const pageEnabled = Boolean(options.page);

        // Full-page shell defaults (only used when view:false AND page:true)
        const scriptSrc = options.script || "/assets/js/live.js";
        const title = options.title || (segs[segs.length - 1] ? segs[segs.length - 1] : "Live");
        const targetSelector = options.target || "#app";

        const renderShell = async ({ html, req, res, props, pageData }) => {
            // If user provides a shell function, let them fully control HTML:
            if (typeof options.shell === "function") {
                return await options.shell({ html, req, res, props, pageData, component: componentName });
            }

            // If shell explicitly disabled, return raw component HTML only
            if (options.shell === false) return html;

            // Default minimal page shell:
            return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${String(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <main id="${targetSelector.startsWith("#") ? targetSelector.slice(1) : "app"}">${html}</main>
    <script type="module" src="${scriptSrc}"></script>
  </body>
</html>`;
        };

        return this.get(path, async (req, res) => {
            const app = res.app || req?.app;

            // Enterprise Live Pages layer. If LiveServiceProvider registered
            // `live.pages`, let it render full-page Live and Live SDSPA layouts.
            // If it returns false, preserve the original legacy Router.live behavior below.
            const livePages = (() => {
                try { return app?.resolve?.("live.pages"); } catch { return null; }
            })();

            if (livePages && livePages.isEnabled?.() !== false && typeof livePages.renderLiveRoute === "function") {
                const handled = await livePages.renderLiveRoute({
                    req,
                    res,
                    path,
                    componentName,
                    Component,
                    options,
                    viewName,
                    key,
                    propsFactory,
                    pageDataFactory,
                    pageEnabled,
                    targetSelector,
                    scriptSrc,
                    title,
                });

                if (handled) return handled;
                if (res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded) return handled;
            }

            const live = app.resolve("live");

            // Register component if provided as class/function (safe even if repeated)
            if (typeof Component === "function") {
                live.register(componentName, Component);
            }

            const props = typeof propsFactory === "function" ? await propsFactory(req, res) : propsFactory || {};

            const pageData =
                typeof pageDataFactory === "function" ? await pageDataFactory(req, res) : pageDataFactory || {};

            //const html = await live.renderComponent(componentName, props);

            // Room (optional): string OR (req,res) => string
            let room = options?.room ?? null;

            if (typeof room === "function") {
                try {
                    room = room(req, res);
                } catch {
                    room = null;
                }
            }

            room = typeof room === "string" && room.trim() ? room.trim() : null;

            // Cookie header is important for persistScope="user" during SSR
            const cookie = req?.headers?.cookie || "";

            const html = await live.renderComponent(componentName, props, {
                room,
                cookie,
            });

            // If view:false, either send raw HTML or the full page shell
            if (viewName === false) {
                if (pageEnabled) {
                    const full = await renderShell({ html, req, res, props, pageData });
                    return res.send(full);
                }
                return res.send(html);
            }

            // Otherwise render a template and inject the component html under `key`
            return res.render(viewName, { ...pageData, [key]: html });
        });
    }

    /**
     * SDSPA (Server-Driven SPA) route.
     *
     * Router.app("/counter", Counter, {
     *   layout: "layouts.app",         // string | false | (req,res)=>string|false
     *   layoutOnSpa: true,             // if false: SPA navigations return component HTML only
     *   target: "#app",                // selector to swap
     *   title: "Counter",              // string | (req,res,props)=>string
     *   titleStrategy: "server",       // server | client
     *   morph: true,                   // boolean
     *   preserveScroll: true,          // boolean
     *   props: (req) => ({}),          // object | (req,res)=>object (can be async)
     *   head: "",                      // raw HTML tags for head (recommend marking with data-rn-head)
     *   layoutData: {},                // extra vars injected into layout render
     *   room: null,                    // optional room for persistScope="room"
     *   middleware: ["auth"],          // route-level middleware (router pipeline)
     *   status: 200,
     * })
     */
    app(path, ComponentClass, options = {}) {
        const router = this;

        const routePath = String(path || "");
        if (!routePath.startsWith("/")) {
            throw new Error("Router.app(path, ...) expects a path starting with '/'.");
        }

        // Route-level middleware (router pipeline)
        const routeMiddleware = options?.middleware;

        // Compile default SDSPA middleware once (executed inline, since Router has no app/config at registration time)
        let compiledDefaultMw = null;

        const resolveMaybeFn = async (v, fallback, ...args) => {
            const val = v === undefined ? fallback : v;
            if (typeof val === "function") return await val(...args);
            return val;
        };

        const compileInlineMiddleware = (list, middlewareMap) => {
            const out = [];

            const pushOne = (mw) => {
                if (!mw) return;

                if (Array.isArray(mw)) {
                    for (const x of mw) pushOne(x);
                    return;
                }

                if (typeof mw === "string") {
                    const key = mw.trim();
                    const resolved = middlewareMap ? middlewareMap[key] : null;
                    if (!resolved) throw new Error(`Unknown middleware alias: ${key}`);
                    pushOne(resolved);
                    return;
                }

                if (typeof mw === "function") {
                    out.push(mw);
                    return;
                }

                throw new Error("Invalid middleware type in sdspa.middleware");
            };

            for (const mw of list) pushOne(mw);
            return out;
        };

        const runInlineMiddleware = async (fns, req, res) => {
            for (const fn of fns) {
                if (res.headersSent) return;

                await new Promise((resolve, reject) => {
                    let settled = false;

                    const next = (err) => {
                        if (settled) return;
                        settled = true;
                        if (err) reject(err);
                        else resolve();
                    };

                    try {
                        const out = fn(req, res, next);

                        // If middleware returns a promise, await it.
                        if (out && typeof out.then === "function") {
                            out.then(() => {
                                if (!settled) resolve();
                            }).catch(reject);
                            return;
                        }

                        // If middleware is sync and does not accept next(), continue.
                        if (fn.length < 3 && !settled) resolve();
                    } catch (e) {
                        reject(e);
                    }
                });
            }
        };

        const handler = async (req, res) => {
            const app = req?.app || res?.app;

            // Enterprise SDSPA subsystem hook. If SdspaServiceProvider is registered,
            // delegate to it; otherwise keep the original in-router implementation below.
            const sdspaManager = (() => {
                try { return app?.resolve?.("sdspa"); } catch { return null; }
            })();
            if (sdspaManager && sdspaManager.isEnabled?.() !== false && typeof sdspaManager.renderRoute === "function") {
                const handled = await sdspaManager.renderRoute({ req, res, router, routePath, ComponentClass, options });
                if (handled) return handled;
            }

            const live = app?.resolve?.("live");
            if (!live) throw new Error("LiveRuntime not registered in container.");

            // SDSPA config defaults
            const cfg = (() => {
                try {
                    return app?.resolve?.("config");
                } catch {
                    return null;
                }
            })();
            const sdspaCfg = (() => {
                try {
                    const v = cfg?.get?.("sdspa");
                    return v && typeof v === "object" ? v : {};
                } catch {
                    return {};
                }
            })();

            // Resolve options (route overrides > config > fallbacks)
            // const layout = await resolveMaybeFn(options.layout, sdspaCfg.layout ?? "layouts.app", req, res);
            // const layoutOnSpa = await resolveMaybeFn(options.layoutOnSpa, sdspaCfg.layoutOnSpa ?? true, req, res);
            const normalizeViewName = (v) => {
                if (typeof v !== "string") return v;
                let s = v.trim();
                if (!s) return s;

                // Allow callers to pass "layouts.app.rnv" (or "layouts.app.rnv.js") by mistake.
                if (s.endsWith(".rnv.js")) s = s.slice(0, -".rnv.js".length);
                if (s.endsWith(".rnv")) s = s.slice(0, -".rnv".length);

                return s;
            };

            // Resolve options (route overrides > config > fallbacks)
            const layout = normalizeViewName(
                await resolveMaybeFn(options.layout, sdspaCfg.layout ?? "layouts.app", req, res)
            );
            const layoutOnSpa = await resolveMaybeFn(options.layoutOnSpa, sdspaCfg.layoutOnSpa ?? true, req, res);

            const target = String(await resolveMaybeFn(options.target, sdspaCfg.target ?? "#app", req, res)) || "#app";

            const morph = Boolean(await resolveMaybeFn(options.morph, sdspaCfg.morph ?? true, req, res));

            const preserveScroll = Boolean(
                await resolveMaybeFn(options.preserveScroll, sdspaCfg.preserveScroll ?? true, req, res)
            );

            const titleStrategy =
                String(await resolveMaybeFn(options.titleStrategy, sdspaCfg.titleStrategy ?? "server", req, res)) ||
                "server";

            const status = Number.isFinite(Number(options.status)) ? Number(options.status) : 200;

            // Detect SPA request (MemoryHttp sets X-RawPress-SPA; Response.render also checks this)
            const spaMode = (() => {
                const qv = String(req?.input?.("__raw_spa_mode") ?? "").toLowerCase();
                const hv = String(req?.header?.("x-rawpress-spa") ?? "").toLowerCase();
                return qv === "1" || qv === "true" || hv === "1" || hv === "true";
            })();

            // Register + render component
            const componentName = ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name;
            if (!componentName) throw new Error("Router.app() could not infer component name. Set static key.");

            if (typeof ComponentClass === "function") {
                try {
                    live.register(String(componentName), ComponentClass);
                } catch {}
            }

            const props = await resolveMaybeFn(options.props, {}, req, res);
            const room = await resolveMaybeFn(options.room, null, req, res);
            const cookie = req?.headers?.cookie || "";

            const componentHtml = await live.renderComponent(String(componentName), props || {}, {
                request: req,
                cookie,
                room: typeof room === "string" && room.trim() ? room.trim() : null,
            });

            const resolvedTitle = await resolveMaybeFn(
                options.title,
                ComponentClass?.title || ComponentClass?.pageTitle || null,
                req,
                res,
                props
            );

            const head = await resolveMaybeFn(options.head, "", req, res, props);
            const layoutData = await resolveMaybeFn(options.layoutData, {}, req, res, props);

            // Optional region updates (besides target). Useful for sidebar/nav/meta.
            const rawRegions = await resolveMaybeFn(options.regions, sdspaCfg.regions ?? [], req, res, props);
            const resolvedRegions = Array.from(
                new Set(
                    (Array.isArray(rawRegions) ? rawRegions : [])
                        .map((s) => (typeof s === "string" ? s.trim() : ""))
                        .filter(Boolean)
                )
            );

            // Mark as SDSPA route for server-side navigation
            res.header("X-RawNode-SDSPA", "1");
            res.header("X-RawNode-SDSPA-Target", target);
            res.header("X-RawNode-SDSPA-Morph", morph ? "1" : "0");
            res.header("X-RawNode-SDSPA-Preserve-Scroll", preserveScroll ? "1" : "0");
            res.header("X-RawNode-SDSPA-Title-Strategy", titleStrategy);

            if (typeof resolvedTitle === "string" && resolvedTitle.trim()) {
                res.header("X-RawNode-SDSPA-Title", resolvedTitle.trim());
            }

            if (resolvedRegions.length) {
                // JSON array string (client + provider parse this)
                res.header("X-RawNode-SDSPA-Regions", JSON.stringify(resolvedRegions));
            }

            if (typeof layout === "string" && layout.trim()) {
                res.header("X-RawNode-SDSPA-Layout", layout.trim());
            } else if (layout === false) {
                res.header("X-RawNode-SDSPA-Layout", "false");
            }

            // Default SDSPA middleware (config.sdspa.middleware), executed inline
            const defaultMw = Array.isArray(sdspaCfg.middleware) ? sdspaCfg.middleware : [];
            if (defaultMw.length) {
                if (!compiledDefaultMw) {
                    compiledDefaultMw = compileInlineMiddleware(defaultMw, router.middlewareMap);
                }
                await runInlineMiddleware(compiledDefaultMw, req, res);
                if (res.headersSent) return;
            }

            // Escape hatch: no layout at all
            if (layout === false || layout === null || layout === undefined) {
                return res.status(status).send(componentHtml);
            }

            // Optimization: SPA navigations can return component only (persistent layout)
            if (spaMode && layoutOnSpa === false) {
                return res.status(status).send(componentHtml);
            }

            const page = {
                url: req?.url || routePath,
                component: String(componentName),
                title: typeof resolvedTitle === "string" ? resolvedTitle : null,
                props: props || {},
                head: typeof head === "string" ? head : "",
                layout: typeof layout === "string" ? layout : null,
                regions: resolvedRegions,
            };

            const sdspa = {
                enabled: true,
                target,
                morph,
                preserveScroll,
                titleStrategy,
                layout: page.layout,
                regions: resolvedRegions,
            };

            // Full layout render (Response.render emits reduced payload automatically in SPA mode)
            return res.status(status).render(String(layout), {
                ...(layoutData && typeof layoutData === "object" ? layoutData : {}),

                // ✅ pass both names
                slot: componentHtml,
                $slot: componentHtml,
                page,
                $page: page, // ✅ allow templates that expect $page
                sdspa,
                $sdspa: sdspa,
                request: req,
            });
        };

        this.get(routePath, handler);
        this.meta({
            sdspa: true,
            sdspaComponent: ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || null,
            sdspaTarget: options?.target || null,
            sdspaLayout: options?.layout ?? null,
        });

        // Apply per-route middleware via router pipeline
        if (routeMiddleware) this.middleware(routeMiddleware);

        return this;
    }

    /**
     * SDSPA aliases.
     *
     * IMPORTANT:
     * When importing Router from "#Router" (Facade), the name `.app(...)` can collide
     * with the Facade's own `.app` accessor.
     *
     * Use Router.sdspa(...) (or Router.spa(...)) from route files to avoid the collision.
     */
    sdspa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    // Short alias
    spa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    /**
     * Full-page Live route alias. Uses layouts.live.app when Live Pages is installed.
     *
     * Router.livePage('/counter', Counter, { title: 'Counter' })
     */
    livePage(path, ComponentClass, options = {}) {
        return this.live(path, ComponentClass, {
            page: true,
            view: false,
            livePage: true,
            fullPage: true,
            mode: 'page',
            layout: options.layout ?? 'layouts.live.app',
            ...options,
        });
    }

    /**
     * Full-page Live + Server-Driven SPA route alias.
     *
     * Router.liveSpa('/counter', Counter, { title: 'Counter' })
     */
    liveSpa(path, ComponentClass, options = {}) {
        return this.live(path, ComponentClass, {
            page: true,
            view: false,
            livePage: true,
            fullPage: true,
            sdspa: true,
            spa: true,
            mode: 'sdspa',
            layout: options.layout ?? 'layouts.live.spa',
            target: options.target ?? '#app',
            layoutTarget: options.layoutTarget ?? '#rn-layout',
            ...options,
        });
    }

    /** Alias for Router.liveSpa(...). */
    liveSdspa(path, ComponentClass, options = {}) {
        return this.liveSpa(path, ComponentClass, options);
    }

    /**
     * Debug endpoint to list registered components.
     * Enable via env:
     *   LIVE_LIST=1  (or RAWNODE_LIVE_LIST=1)
     */
    liveList(path = "/__live/list", options = {}) {
        const routePath = String(path || "/__live/list");

        const parseBool = (v, d = false) => {
            if (v === undefined || v === null) return d;
            if (typeof v === "boolean") return v;
            const s = String(v).trim().toLowerCase();
            if (!s) return d;
            return s === "1" || s === "true" || s === "yes" || s === "on";
        };

        this.get(routePath, (req, res) => {
            const app = res?.app;

            // Opt-in in production; default off unless env says otherwise
            const enabled = parseBool(process.env.LIVE_LIST ?? process.env.RAWNODE_LIVE_LIST, false);

            if (!enabled && (process.env.NODE_ENV === "production" || process.env.APP_ENV === "production")) {
                return res.status(404).send("Not Found");
            }

            const registry = app?.resolve ? app.resolve("live.registry") : null;
            const keys = registry && typeof registry.list === "function" ? registry.list() : [];

            return res.json({ count: keys.length, components: keys });
        });

        if (options.middleware) this.middleware(options.middleware);
        return this;
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    static precomputedText(text, options = {}) {
        const status = options.status ?? 200;
        const buf = Buffer.isBuffer(text) ? text : Buffer.from(String(text), options.encoding || "utf8");

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "text/plain; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    static precomputedJson(obj, options = {}) {
        const status = options.status ?? 200;
        const json = options.stringify ? options.stringify(obj) : JSON.stringify(obj);
        const buf = Buffer.from(json);

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "application/json; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    getText(path, text, options) {
        return this.add("GET", path, Router.precomputedText(text, options)).raw();
    }

    getJson(path, obj, options) {
        return this.add("GET", path, Router.precomputedJson(obj, options)).raw();
    }
    add(method, path, ...handlers) {
        method = String(method || "").toUpperCase();

        // Express compatibility: allow path arrays
        if (Array.isArray(path)) {
            for (const p of path) this.add(method, p, ...handlers);
            return this;
        }

        const handlerList = flattenHandlers(handlers);
        if (!handlerList.length) {
            throw new Error(`Route "${method} ${path}" is missing a handler`);
        }

        const handler = handlerList.length === 1 ? handlerList[0] : handlerList;

        // Apply active group prefix + middleware + metadata
        let fullPath = path;
        let middleware = [];
        let namePrefix = "";
        let groupWhere = null;
        let groupMeta = null;

        if (this._groupStack.length) {
            for (const g of this._groupStack) {
                if (g.prefix) {
                    if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
                    fullPath = g.prefix + (fullPath === "/" ? "" : fullPath);
                }
                if (g.middleware && g.middleware.length) {
                    middleware = middleware.concat(g.middleware);
                }
                if (g.name) namePrefix = joinRouteNamePrefix(namePrefix, g.name);
                if (g.where) groupWhere = { ...(groupWhere || {}), ...g.where };
                if (g.meta) groupMeta = { ...(groupMeta || {}), ...g.meta };
            }
        }

        // Normalize path
        if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
        if (fullPath.length > 1 && fullPath.endsWith("/")) fullPath = fullPath.slice(0, -1);

        const route = {
            id: ++this._routeId,
            method,
            path: fullPath,
            handler,
            middleware,
            where: groupWhere,
            name: null,
            meta: groupMeta,
            _namePrefix: namePrefix,

            // internal
            _order: ++this._seq,
            _paramNames: extractParamNames(fullPath),
            _compiled: null,
            _controllerInstance: null,
            _controllerInstances: null,
            _ultra: null,
            _raw: false,
        };

        const tree = this._getTree(method);
        tree.insert(fullPath, route);

        this.routes.push(route);
        this._lastRoute = route;
        return this;
    }
    middleware(...middleware) {
        if (!this._lastRoute) return this;
        const list = flattenHandlers(middleware);
        if (list.length) this._lastRoute.middleware.push(...list);

        // Invalidate precompiled functions for this route
        this._lastRoute._compiled = null;
        this._lastRoute._ultra = null;
        this._lastRoute._raw = false;
        return this;
    }

    /**
     * Name the last added route (useful for URL generation).
     */
    name(name) {
        if (!this._lastRoute) return this;
        if (!name) return this;

        const fullName = joinRouteNamePrefix(this._lastRoute._namePrefix, name);
        this._lastRoute.name = fullName;
        this._namedRoutes.set(fullName, this._lastRoute);
        return this;
    }

    /**
     * Constrain a param by regex (checked at match-time).
     */
    where(param, pattern) {
        if (!this._lastRoute) return this;
        if (!param || !pattern) return this;

        const re = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
        if (!this._lastRoute.where) this._lastRoute.where = Object.create(null);
        this._lastRoute.where[param] = re;
        return this;
    }

    /**
     * Build a URL from a named route.
     */
    url(name, params = Object.create(null), query = null) {
        const route = this._namedRoutes.get(name);
        if (!route) throw new Error(`Unknown named route: ${name}`);

        let path = route.path;
        if (route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                if (!(p in params)) {
                    throw new Error(`Missing param "${p}" for route "${name}"`);
                }
                path = path.replace(`:${p}`, encodeURIComponent(String(params[p])));
            }
        }

        if (query && typeof query === "object") {
            const qs = new URLSearchParams(query).toString();
            if (qs) path += `?${qs}`;
        }

        return path;
    }
    raw() {
        const lastRoute = this._lastRoute;
        if (!lastRoute) return this;

        if (Array.isArray(lastRoute.handler)) {
            throw new Error(
                `Router.raw() only supports a single function handler (not a handler chain/controller tuple) for ${lastRoute.method} ${lastRoute.path}`
            );
        }

        lastRoute._raw = true;
        lastRoute._compiled = null;
        lastRoute._ultra = this._compileUltra(lastRoute);
        return this;
    }

    // Alias
    ultra() {
        return this.raw();
    }

    prefix(prefix) {
        return new RouteRegistrar(this, { prefix });
    }

    namePrefix(prefix) {
        return new RouteRegistrar(this, { name: prefix });
    }

    alias(name, middleware) {
        if (!name) return this;
        this.middlewareMap[String(name)] = middleware;
        this._invalidateCompiledRoutes();
        return this;
    }

    aliases(map = {}) {
        for (const [name, middleware] of Object.entries(map || {})) this.alias(name, middleware);
        return this;
    }

    has(method, path) {
        const m = String(method || "GET").toUpperCase();
        const p = normalizeRoutePath(path);
        return this.routes.some((r) => r.method === m && r.path === p);
    }

    list(options = {}) {
        const includeHandler = options.handlers === true;
        return this.routes.map((r) => ({
            id: r.id,
            method: r.method,
            path: r.path,
            name: r.name || null,
            middleware: (r.middleware || []).map((m) => typeof m === "string" ? m : (m?.name || m?.constructor?.name || "anonymous")),
            where: r.where ? Object.keys(r.where) : [],
            raw: !!r._raw,
            usesSession: r._usesSession !== false,
            meta: r.meta || null,
            handler: includeHandler ? r.handler : undefined,
        }));
    }

    fallback(...handlers) {
        this.all("/*", ...handlers);
        this._lastRoute._fallback = true;
        this._fallbackRoute = this._lastRoute;
        return this;
    }

    usesSession(value = true) {
        if (!this._lastRoute) return this;
        this._lastRoute._usesSession = value !== false;
        return this;
    }

    withoutSession() {
        return this.usesSession(false);
    }

    meta(key, value) {
        if (!this._lastRoute) return this;
        if (!this._lastRoute.meta) this._lastRoute.meta = Object.create(null);
        if (key && typeof key === "object") Object.assign(this._lastRoute.meta, key);
        else if (key) this._lastRoute.meta[key] = value;
        return this;
    }

    route(name, params = Object.create(null), query = null) {
        return this.url(name, params, query);
    }

    resource(name, Controller, options = {}) {
        const base = normalizeRoutePath(options.path || name);
        const param = options.param || singularize(String(name).split('/').filter(Boolean).pop() || 'id');
        const routeName = options.name || String(name).replace(/^\/+|\/+$/g, '').replace(/\//g, '.');
        const only = options.only ? new Set(options.only) : null;
        const except = options.except ? new Set(options.except) : null;
        const api = options.api === true;

        const allow = (action) => (!only || only.has(action)) && (!except || !except.has(action)) && (options.strict === true || methodExists(Controller, action));
        const add = (verb, uri, action, suffix) => {
            if (!allow(action)) return;
            this[verb](uri, [Controller, action]).name(suffix ? `${routeName}.${suffix}` : routeName);
            if (options.middleware) this.middleware(options.middleware);
        };

        add('get', base, 'index', 'index');
        if (!api) add('get', `${base}/create`, 'create', 'create');
        add('post', base, 'store', 'store');
        add('get', `${base}/:${param}`, 'show', 'show');
        if (!api) add('get', `${base}/:${param}/edit`, 'edit', 'edit');
        add('put', `${base}/:${param}`, 'update', 'update');
        add('patch', `${base}/:${param}`, 'update', 'update');
        add('delete', `${base}/:${param}`, 'destroy', 'destroy');
        return this;
    }

    apiResource(name, Controller, options = {}) {
        return this.resource(name, Controller, { ...options, api: true });
    }

    group(options, callback) {
        const attrs = {
            prefix: normalizeRoutePrefix(options?.prefix || ""),
            middleware: options?.middleware
                ? Array.isArray(options.middleware)
                    ? options.middleware
                    : [options.middleware]
                : [],
            name: options?.name || options?.as || "",
            where: options?.where || null,
            meta: options?.meta || null,
        };

        this._groupStack.push(attrs);
        try {
            callback(this);
        } finally {
            this._groupStack.pop();
        }

        return this;
    }

    setMiddlewareMap(map) {
        this.middlewareMap = map || Object.create(null);
        // Aliases may change -> invalidate compiled pipelines
        for (const r of this.routes) r._compiled = null;
        return this;
    }

    /**
     * Match a route without dispatching it.
     * Returns a reusable object `{ handler, params }` or null.
     * WARNING: returned object is reused internally.
     */
    match(method, url) {
        method = String(method || "").toUpperCase();

        let tree = this._trees[method];
        // Optional: HEAD fallback to GET
        if (!tree && method === "HEAD") tree = this._trees.GET;
        if (!tree) return null;

        const path = this._fastPathFromUrl(url);
        const out = tree.search(path, this._matchOut);
        if (!out) return null;

        const route = out.handler;
        const params = out.params;

        if (route && route.where) {
            for (const [key, rule] of Object.entries(route.where)) {
                const val = params ? params[key] : undefined;
                if (val == null) return null;

                if (rule instanceof RegExp) {
                    if (!rule.test(String(val))) return null;
                } else if (typeof rule === "function") {
                    if (!rule(val, params, route)) return null;
                }
            }
        }

        return out;
    }

    /**
     * Dispatch the request to the found route.
     * `onError` is an optional error handler (fast path avoids Promise/async).
     */

    dispatch(req, res, onError) {
        const method = req.method;

        const match = this.match(method, req.url);
        if (!match) {
            const raw = rawResponseOf(res);
            if (!raw || !responseWritable(res)) return;
            raw.statusCode = 404;
            return typeof res?.end === "function" ? res.end("Not Found") : raw.end("Not Found");
        }

        const route = match.handler;
        const params = match.params || EMPTY_PARAMS;
        req.params = params;
        if (req && req.raw) req.raw.params = params;

        this.runRoute(
            route,
            req,
            res,
            onError ||
                ((err) => {
                    // Default error behavior if caller didn’t pass an error handler
                    try {
                        const raw = rawResponseOf(res);
                        if (responseWritable(res)) {
                            raw.statusCode = err?.statusCode || 500;
                        }
                        res.end("Internal Server Error");
                    } catch (_) {}
                })
        );
    }

    /**
     * Express-style Router middleware signature: router.handle(req, res, next)
     *
     * - If a route matches, we execute that route's compiled pipeline (which already
     *   includes router.use() layers registered before the route, param middleware,
     *   and route/group middleware).
     * - If no route matches, we still run matching router.use() layers (by prefix)
     *   and then fall through to next()/404.
     *
     * This makes Router usable as a "mounted" unit without forcing route cloning.
     * (Prefix-stripping mounts can be added later via a small wrapper.)
     */
    handle(req, res, next) {
        const rawReq = req && req.raw ? req.raw : req;
        const method = rawReq && rawReq.method ? String(rawReq.method).toUpperCase() : "GET";
        const url = rawReq && rawReq.url ? rawReq.url : "/";

        const match = this.match(method, url);

        // Matched route fast-path
        if (match) {
            const route = match.handler;
            const params = match.params || EMPTY_PARAMS;

            // Keep params readable from both wrapper and raw
            try {
                if (req) req.params = params;
                if (rawReq) rawReq.params = params;
            } catch {}

            const errorFn = (err) => {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
            };

            return this.runRoute(route, req, res, errorFn);
        }

        // No route matched: run router-level use() middleware by prefix, then fallthrough
        const path = this._fastPathFromUrl(url);

        const stack = [];
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (!prefixMatchesRoute(layer.prefix, path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((rq, rs, nx) => mw.handle(rq, rs, nx));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        if (!stack.length) {
            if (typeof next === "function") return next();
            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
            return;
        }

        const runner = composeHandlers(stack);

        return runner(req, res, (err) => {
            if (err) {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
                return;
            }

            if (typeof next === "function") return next();

            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
        });
    }

    /**
     * Execute a matched route record (the object stored in the Trie).
     * Kernel uses this to dispatch without re-matching.
     *
     * Supports:
     *  - ultra/raw routes via route._ultra (raw req/res handler, no middleware)
     *  - compiled pipeline routes via route._compiled (middleware + handler chain)
     *
     * @param {object} route
     * @param {any} req  (Request wrapper OR Node IncomingMessage)
     * @param {any} res  (Response wrapper OR Node ServerResponse)
     * @param {(err:any, req?:any, res?:any)=>void} [onError]
     */
    runRoute(route, req, res, onError) {
        const errorFn =
            typeof onError === "function"
                ? (err) => onError(err, req, res)
                : (err) => {
                      // Minimal fallback (Kernel normally provides a real onError)
                      try {
                          const raw = rawResponseOf(res);
                          if (!responseWritable(res)) return;
                          raw.statusCode = err?.statusCode || 500;
                          raw.end("Internal Server Error");
                      } catch (_) {}
                  };

        if (!route) {
            return errorFn(new Error("Router.runRoute() called without a route"));
        }

        // Ultra/raw fast path
        if (typeof route._ultra === "function") {
            const rawReq = req && req.raw ? req.raw : req;
            const rawRes = rawResponseOf(res);
            if (!rawRes) return;
            const app = (req && req.app) || (rawReq && rawReq.app) || null;
            const params = (req && req.params) || (rawReq && rawReq.params) || null;

            try {
                return route._ultra(rawReq, rawRes, app, params);
            } catch (e) {
                return errorFn(e);
            }
        }

        // Lazy compile the route pipeline once, then reuse
        let compiled = route._compiled;
        if (typeof compiled !== "function") {
            try {
                compiled = route._compiled = this._compileRoute(route);
            } catch (e) {
                return errorFn(e);
            }
        }

        try {
            return compiled(req, res, errorFn);
        } catch (e) {
            return errorFn(e);
        }
    }

    // ---- Internals ----
    _invalidateCompiledRoutes() {
        for (const r of this.routes) {
            r._compiled = null;
            if (r._raw) {
                r._ultra = this._compileUltra(r);
            } else {
                r._ultra = null;
            }
        }
    }

    _resolveMiddlewareRef(ref) {
        if (typeof ref === "string") {
            const parsed = normalizeMiddlewareRef(ref);
            let mw = this.middlewareMap && this.middlewareMap[parsed.exact];

            if (!mw && parsed.name !== parsed.exact) {
                mw = this.middlewareMap && this.middlewareMap[parsed.name];
                if (mw && parsed.params.length) {
                    if (typeof mw.withParameters === "function") return mw.withParameters(...parsed.params);
                    if (typeof mw.factory === "function") return mw.factory(...parsed.params);
                    if (typeof mw === "function" && mw.middlewareFactory === true) return mw(...parsed.params);
                }
            }

            if (!mw) throw new Error(`Unknown middleware alias: ${ref}`);
            return mw;
        }
        return ref;
    }

    _mount(prefix, subRouter) {
        const base = normalizeUsePrefix(prefix);

        // Merge middleware alias maps (do not overwrite existing keys)
        if (subRouter && subRouter.middlewareMap) {
            for (const [k, v] of Object.entries(subRouter.middlewareMap)) {
                if (!(k in this.middlewareMap)) this.middlewareMap[k] = v;
            }
        }

        // Copy routes (and bake sub-router use/param middleware into each copied route)
        for (const r of subRouter.routes) {
            const newPath = base === "/" ? r.path : base + (r.path === "/" ? "" : r.path);

            // Bake sub-router's `use()` middleware (registered before this route)
            const baked = [];
            if (subRouter._useLayers && subRouter._useLayers.length) {
                for (const layer of subRouter._useLayers) {
                    if (layer.order < r._order && prefixMatchesRoute(layer.prefix, r.path)) {
                        baked.push(...layer.middleware);
                    }
                }
            }

            // Bake sub-router param middleware for params in this route
            const paramNames = extractParamNames(r.path);
            if (subRouter._paramHandlers && paramNames.length) {
                for (const p of paramNames) {
                    const fns = subRouter._paramHandlers[p];
                    if (!fns || !fns.length) continue;
                    baked.push((req, res, next) => {
                        const value = req.params ? req.params[p] : undefined;
                        let i = 0;
                        const run = (err) => {
                            if (err) return next(err);
                            const fn = fns[i++];
                            if (!fn) return next();
                            try {
                                const out = fn(req, res, run, value, p);
                                if (isPromise(out)) out.catch(run);
                            } catch (e) {
                                run(e);
                            }
                        };
                        run();
                    });
                }
            }

            const clone = {
                id: ++this._routeId,
                method: r.method,
                path: newPath,
                handler: r.handler,
                middleware: baked.concat(Array.isArray(r.middleware) ? r.middleware : []),
                where: r.where ? { ...r.where } : null,
                name: r.name || null,

                _order: ++this._seq,
                _paramNames: extractParamNames(newPath),
                _compiled: null,
                _controllerInstance: null,
                _controllerInstances: null,
                _ultra: null,
                _raw: !!r._raw,
            };

            const tree = this._getTree(clone.method);
            tree.insert(newPath, clone);
            this.routes.push(clone);

            if (clone.name) this._namedRoutes.set(clone.name, clone);
        }

        this._lastRoute = null;
        this._invalidateCompiledRoutes();
        return this;
    }

    _getTree(method) {
        let t = this._trees[method];
        if (!t) t = this._trees[method] = new Trie();
        return t;
    }

     _fastPathFromUrl(url) {
        // url looks like "/path?x=1"
        const q = url.indexOf("?");
        let path = q === -1 ? url : url.slice(0, q);

        // Registration already normalizes trailing slashes, so request matching should mirror it.
        if (path.length > 1 && path.endsWith("/")) {
            path = path.replace(/\/+$/, "");
            if (!path) path = "/";
        }

        return path || "/";
    }

    

    _applyGroupPrefix(path) {
        let p = path || "/";
        if (p.charCodeAt(0) !== 47 /* '/' */) p = "/" + p;

        if (this._groupStack.length === 0) return p;

        let prefix = "";
        for (let i = 0; i < this._groupStack.length; i++) {
            const pre = this._groupStack[i].prefix;
            if (!pre) continue;
            prefix += pre.charCodeAt(0) === 47 ? pre : "/" + pre;
        }

        // Avoid double slashes at join
        if (prefix.endsWith("/") && p.startsWith("/")) prefix = prefix.slice(0, -1);

        return prefix + p;
    }

    _collectGroupMiddleware() {
        if (this._groupStack.length === 0) return null;

        let total = 0;
        for (let i = 0; i < this._groupStack.length; i++) total += this._groupStack[i].middleware.length;
        if (total === 0) return null;

        const out = new Array(total);
        let k = 0;
        for (let i = 0; i < this._groupStack.length; i++) {
            const arr = this._groupStack[i].middleware;
            for (let j = 0; j < arr.length; j++) out[k++] = arr[j];
        }
        return out;
    }

    _compileUltra(route) {
        // Only raw + no middleware + plain function handler (no controller arrays)
        if (route._raw !== true) return null;
        if (route.middleware && route.middleware.length) return null;

        const h = route.handler;
        if (typeof h !== "function") return null;
        if (Array.isArray(h)) return null;

        return (rawReq, rawRes, app, params) => {
            rawReq.app = app;
            rawReq.params = params;

            try {
                const r = h(rawReq, rawRes);
                // If user made it async / thenable, avoid unhandled rejections
                if (r && typeof r.then === "function") {
                    r.catch(() => {
                        try {
                            if (!rawRes.headersSent) {
                                rawRes.statusCode = 500;
                                rawRes.end(ULTRA_INTERNAL_ERROR);
                            }
                        } catch (_) {}
                    });
                }
            } catch (_) {
                try {
                    if (!rawRes.headersSent) {
                        rawRes.statusCode = 500;
                        rawRes.end(ULTRA_INTERNAL_ERROR);
                    }
                } catch (_) {}
            }
        };
    }
    _compileRoute(route) {
        const stack = [];

        // Router-level use() layers registered BEFORE this route (Express-like ordering)
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (layer.order >= route._order) continue;
                if (!prefixMatchesRoute(layer.prefix, route.path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((req, res, next) => mw.handle(req, res, next));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        // Param middleware (router.param)
        if (this._paramHandlers && route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                const fns = this._paramHandlers[p];
                if (!fns || !fns.length) continue;

                stack.push((req, res, next) => {
                    const value = req.params ? req.params[p] : undefined;
                    let i = 0;
                    const run = (err) => {
                        if (err) return next(err);
                        const fn = fns[i++];
                        if (!fn) return next();
                        try {
                            const out = fn(req, res, run, value, p);
                            if (isPromise(out)) out.catch(run);
                        } catch (e) {
                            run(e);
                        }
                    };
                    run();
                });
            }
        }

        // Route middleware (group + per-route)
        if (route.middleware && route.middleware.length) {
            for (const spec of flattenHandlers(route.middleware)) {
                const mw = this._resolveMiddlewareRef(spec);
                if (mw && typeof mw.handle === "function") {
                    stack.push((req, res, next) => mw.handle(req, res, next));
                } else if (mw) {
                    stack.push(mw);
                }
            }
        }

        // Route handler(s)
        stack.push(this._compileHandler(route));

        const runner = composeHandlers(stack);

        return (req, res, onError) => {
            runner(req, res, (err) => {
                if (err) return onError(err);

                // Default fallthrough (keeps existing behavior)
                // Default fallthrough (keeps existing behavior)
                const raw = rawResponseOf(res);
                if (responseWritable(res)) {
                    raw.statusCode = 404;
                    if (typeof res?.end === "function") res.end("Not Found");
                    else raw.end("Not Found");
                }
            });
        };
    }
 

        _compileHandler(route) {
        const resolveControllerDependencies = (Controller) => {
            if (Array.isArray(Controller.dependencies)) return Controller.dependencies;
            if (Array.isArray(Controller.inject)) return Controller.inject;

            // RawNode-friendly alias used by your LabController.
            if (Array.isArray(Controller.properties)) return Controller.properties;

            return null;
        };

        const makeControllerInstance = (Controller, req) => {
            const app = req?.app;
            const deps = resolveControllerDependencies(Controller);

            // Container-powered constructor injection:
            //   static properties = ['Mongo', 'storage']
            //   constructor(Mongo, storage) {}
            if (deps && deps.length) {
                if (!app || typeof app.resolve !== "function") {
                    throw new Error(
                        `Controller ${Controller?.name || "Controller"} declares dependencies, but req.app.resolve() is not available.`
                    );
                }

                const args = deps.map((key) => {
                    try {
                        return app.resolve(key);
                    } catch (error) {
                        throw new Error(
                            `Could not resolve controller dependency [${String(key)}] for ${Controller?.name || "Controller"}: ${error.message}`
                        );
                    }
                });

                return new Controller(...args);
            }

            // Preserve older RawNode convention:
            //   constructor(app) {}
            if (Controller.length > 0) {
                return new Controller(app);
            }

            return new Controller();
        };

        const compileOne = (ref, isPrimary = false) => {
            // Controller tuple: [ControllerClass, "methodName"]
            if (Array.isArray(ref) && ref.length === 2 && typeof ref[1] === "string") {
                const [Controller, action] = ref;

                return (req, res, next) => {
                    const deps = resolveControllerDependencies(Controller);

                    /**
                     * Dependency-aware controllers are created per request.
                     *
                     * This is safer because future controllers may inject request-scoped
                     * services such as request, response, auth, tenant, session, etc.
                     *
                     * Controllers without explicit dependencies keep the existing route-level
                     * cache behavior for backward compatibility.
                     */
                    let instance;

                    if (deps && deps.length) {
                        instance = makeControllerInstance(Controller, req);
                    } else if (isPrimary) {
                        if (!route._controllerInstance) {
                            route._controllerInstance = makeControllerInstance(Controller, req);
                        }
                        instance = route._controllerInstance;
                    } else {
                        if (!route._controllerInstances) route._controllerInstances = new WeakMap();
                        if (!route._controllerInstances.has(Controller)) {
                            route._controllerInstances.set(Controller, makeControllerInstance(Controller, req));
                        }
                        instance = route._controllerInstances.get(Controller);
                    }

                    if (!instance || typeof instance[action] !== "function") {
                        throw new Error(`Controller action not found: ${Controller?.name || "Controller"}.${action}()`);
                    }

                    // Enterprise controller integration. Base controllers may own
                    // action middleware, one-time boot hooks, result normalization,
                    // cancellation checks, and controller lifecycle instrumentation.
                    // Controllers that do not implement these hooks keep the exact
                    // legacy direct-dispatch behavior.
                    if (typeof instance.setApplication === "function") {
                        instance.setApplication(req?.app);
                    }

                    if (typeof instance.__callAction === "function") {
                        return instance.__callAction(action, req, res, next);
                    }

                    return instance[action](req, res, next);
                };
            }

            if (typeof ref === "function") return ref;

            throw new Error("Invalid route handler: expected function or [Controller, action]");
        };

        // Handler chain support
        if (Array.isArray(route.handler) && !(route.handler.length === 2 && typeof route.handler[1] === "string")) {
            const chain = flattenHandlers(route.handler);
            const compiled = chain.map((h) => compileOne(h, false));
            return composeHandlers(compiled);
        }

        return compileOne(route.handler, true);
    }
}
