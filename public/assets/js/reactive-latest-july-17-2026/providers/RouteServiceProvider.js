
// resources/assets/js/reactive/providers/RouteServiceProvider.js
/**
 * Route Service Provider
 * ----------------------
 * Sets up client-side routing with isomorphic SSR support.
 */

//import { initDevtools } from "../core/devtools/initDevtools.js";

import { VanillaBlade } from "../core/Engine.js";
import { createRouter, withTransitions } from "../router/router.js";
import { hydrateState } from "../ssr/hydrateState.js";
import * as Reactivity from "../libs/reactivity.js";
import { compileAll } from "../directives/compile-all.js";
import { applyDirectivesTree } from "../directives/directives.js";


import { hydrateBladeView, runPageClientController, hydrateIslands} from "../isomorphic/hydrateBladeView.js";

import { $ } from "../libs/domx.js";
import { loadView } from "../core/ViewLoader.js";
import { DevTools } from "../core/DevTools.js";
import { mountDevDashboard } from "../core/devDashboard.js";

window.$ = $;

//const libUrl = new URL("../libs", window.location.href).href;
const libUrl = new URL("../libs/", import.meta.url).href;


// 1. Initialize View Engine
let view = new VanillaBlade({
    libPath: libUrl,
    componentLoader: async (name) => await loadView(`components/${name}`),
});

// --- COLLECTOR STATE ---
const routes = [];
const guards = [];
let internalRouter = null;
let currentPageCleanup = null;

const __RN_ROUTER_MODE = Object.freeze({
    CLIENT: "client",
    INTERNAL_SDSPA: "internal-sdspa",
    EXTERNAL_SDSPA: "external-sdspa",
});

function _rnHasIsomorphicState(g = globalThis) {
    if (typeof document === "undefined") return false;
    return (
        !!document.getElementById("__RAWNODE_STATE__") ||
        !!g.__RAWNODE_ISOMORPHIC__
    );
}

function _rnHasSdspaShell() {
    if (typeof document === "undefined") return false;

    return (
        document.body?.dataset?.sdspa === "1" ||
        document.documentElement?.dataset?.sdspa === "1" ||
        !!document.querySelector("[data-rn-sdspa-shell]") ||
        !!document.querySelector("[data-rn-sdspa-target]")
    );
}

function _rnHasScriptPath(pathSuffix) {
    if (typeof document === "undefined" || !pathSuffix) return false;

    for (const script of document.scripts || []) {
        const source = script.getAttribute?.("src");
        if (!source) continue;

        try {
            const url = new URL(source, document.baseURI);
            if (url.pathname.endsWith(pathSuffix)) return true;
        } catch {
            if (String(source).split("?", 1)[0].endsWith(pathSuffix)) return true;
        }
    }

    return false;
}

function _rnHasExternalSdspaOwner(g = globalThis) {
    const configured = String(g.__RAWNODE_SDSPA_OWNER__ || "")
        .trim()
        .toLowerCase();

    if (configured === "reactive" || configured === "internal") return false;
    if (configured === "rawnode" || configured === "external" || configured === "framework") {
        return true;
    }

    return (
        g.RawNode?.sdspa?.__runtime === true ||
        _rnHasScriptPath("/rawnode-sdspa.js")
    );
}

function _rnExternalSdspaRouter(g = globalThis) {
    return g.RawNode?.sdspa || g.rawnode?.sdspa || null;
}

// ----------------------------------------------------------------------------
// Routing DSL (groups, middleware, names)
// ----------------------------------------------------------------------------
// Global middleware (Express-style) that runs before every navigation.
// Use: Router.use(fn)
const globalMiddleware = [];

// Named middleware registry (Laravel-ish).
// Use: Router.defineMiddleware('auth', fn)
const middlewareRegistry = new Map();
// Param binding registry (Express router.param / Laravel-like model binding)
// Map<paramName, Array<{ fn:Function, into:'bindings'|'params'|'both', as?:string }>>
const paramRegistry = new Map();

// Optional Store binding used for reverse param transforms during URL generation.
// Bind via: Router.useStore(store)
let _rnParamStore = null;


// Meta registry keyed by the *route pattern* (e.g. "/docs/:slug").
// We key by record.fullPath because the underlying matcher doesn’t preserve user meta.
const routeMetaByPath = new Map();

// Named routes map (Laravel-ish).
// Use: Router.get('/docs/:slug', ...).name('docs.show')
const namedRoutes = new Map();

// Route group stack (prefix/middleware/constraints/namePrefix)
const groupStack = [
    {
        prefix: "",
        middleware: [],
        where: {},
        namePrefix: "",
    },
];

function _rnIsPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
}

function _rnFlatten(listLike) {
    const out = [];
    const push = (v) => {
        if (!v) return;
        if (Array.isArray(v)) {
            v.forEach(push);
            return;
        }
        out.push(v);
    };
    push(listLike);
    return out;
}

function _rnJoinRoutePaths(prefix, path) {
    const a = String(prefix ?? "").trim();
    const b = String(path ?? "").trim();
    // join first, then normalize (keeps ":params" intact)
    const joined = `${a}/${b}`.replace(/\/+/g, "/");
    return _rnNormalizePath(joined);
}

function _rnCurrentGroup() {
    return groupStack[groupStack.length - 1];
}

function _rnMergeMeta(base, extra) {
    const b = _rnIsPlainObject(base) ? base : {};
    const e = _rnIsPlainObject(extra) ? extra : {};

    // Shallow merge for “normal” keys (child overrides parent)
    const out = { ...b, ...e };

    // Special keys: middleware concatenates, where merges
    const bMw = _rnFlatten(b.middleware);
    const eMw = _rnFlatten(e.middleware);
    const mw = [...bMw, ...eMw];
    if (mw.length) out.middleware = mw;

    out.where = { ...(b.where || {}), ...(e.where || {}) };

    return out;
}

function _rnResolveMiddleware(mw) {
    if (typeof mw === "function") return mw;
    if (typeof mw === "string") {
        const fn = middlewareRegistry.get(mw);
        if (!fn) {
            throw new Error(
                `[Router] Unknown middleware '${mw}'. Register it via Router.defineMiddleware('${mw}', fn)`
            );
        }
        return fn;
    }
    throw new Error(`[Router] Invalid middleware: ${String(mw)}`);
}

function _rnMergeChainMeta(chain) {
    let merged = {};
    for (const rec of chain || []) {
        const meta = routeMetaByPath.get(rec.fullPath);
        if (meta) merged = _rnMergeMeta(merged, meta);
    }
    return merged;
}

function _rnCheckWhere(where, params) {
    const rules = _rnIsPlainObject(where) ? where : {};
    const p = params || {};

    for (const key of Object.keys(rules)) {
        const rule = rules[key];
        const value = p[key];

        // Missing param fails.
        if (value == null) return false;

        // RegExp
        if (rule instanceof RegExp) {
            if (!rule.test(String(value))) return false;
            continue;
        }

        // Function predicate
        if (typeof rule === "function") {
            if (rule(value, p) !== true) return false;
            continue;
        }

        // Array of allowed values
        if (Array.isArray(rule)) {
            if (!rule.map(String).includes(String(value))) return false;
            continue;
        }

        // String regex pattern
        if (typeof rule === "string") {
            try {
                const re = new RegExp(rule);
                if (!re.test(String(value))) return false;
            } catch {
                // If it’s not a valid regex, treat it as exact match
                if (String(value) !== rule) return false;
            }
            continue;
        }

        // Unknown rule type => fail safe
        return false;
    }

    return true;
}

async function _rnRunExpressStack(stack, to, from) {
    const locals = to.locals || (to.locals = {});

    // Keep raw params immutable (they belong to the router),
    // but give middleware/controllers a mutable copy.
    const paramsRaw = { ...(to.params || {}) };

    const req = {
        to,
        from,
        path: to.path,
        paramsRaw,
        params: { ...paramsRaw },
        bindings: {},
        query: to.query || {},
        hash: to.hash,
        meta: to.meta || {},
        locals,
    };

    let cancelled = false;
    let redirectTo = null;

    const res = {
        locals,
        // Middleware may call res.redirect('/login') OR next('/login')
        redirect: (path) => {
            redirectTo = String(path);
        },
        abort: () => {
            cancelled = true;
        },
    };

    const runOne = (mw) =>
        new Promise((resolve, reject) => {
            let finished = false;
            const next = (arg) => {
                if (finished) return;
                finished = true;

                if (arg instanceof Error) return reject(arg);

                if (arg === false) {
                    cancelled = true;
                    return resolve();
                }
                if (typeof arg === "string") {
                    redirectTo = arg;
                    return resolve();
                }
                resolve();
            };

            try {
                const out = mw(req, res, next);
                Promise.resolve(out)
                    .then((val) => {
                        if (finished) return resolve();
                        finished = true;

                        if (val instanceof Error) return reject(val);

                        if (val === false) {
                            cancelled = true;
                            return resolve();
                        }
                        if (typeof val === "string") {
                            redirectTo = val;
                            return resolve();
                        }
                        resolve();
                    })
                    .catch(reject);
            } catch (e) {
                reject(e);
            }
        });

    // Param bindings (Express router.param / Laravel-like model binding)
    // - Redirect/cancel only via next('/path') / next(false) / res.redirect / res.abort
    // - Return value (any type, including string/false) is treated as the resolved binding value.
    if (paramRegistry.size) {
        for (const [paramName, rawVal] of Object.entries(paramsRaw)) {
            if (cancelled || redirectTo) break;

            const hooks = paramRegistry.get(paramName);
            if (!hooks || hooks.length === 0) continue;

            let current = rawVal;

            for (const h of hooks) {
                if (cancelled || redirectTo) break;

                const fn = h?.fn;
                if (typeof fn !== "function") continue;

                let returned;

                await new Promise((resolve, reject) => {
                    let finished = false;
                    const next = (arg) => {
                        if (finished) return;
                        finished = true;

                        if (arg instanceof Error) return reject(arg);

                        if (arg === false) {
                            cancelled = true;
                            return resolve();
                        }
                        if (typeof arg === "string") {
                            redirectTo = arg;
                            return resolve();
                        }
                        resolve();
                    };

                    try {
                        const out = fn(current, req, res, next, paramName);
                        Promise.resolve(out)
                            .then((val) => {
                                if (finished) return resolve();
                                finished = true;
                                returned = val;
                                resolve();
                            })
                            .catch(reject);
                    } catch (e) {
                        reject(e);
                    }
                });

                if (cancelled || redirectTo) break;

                if (returned !== undefined) {
                    const into = h?.into || "bindings";
                    const as = h?.as || paramName;

                    if (into === "params" || into === "both") {
                        req.params[paramName] = returned;
                        current = returned;
                    }
                    if (into === "bindings" || into === "both") {
                        req.bindings[as] = returned;
                    }
                }
            }
        }
    }

    for (const raw of stack) {
        if (cancelled || redirectTo) break;
        const mw = _rnResolveMiddleware(raw);
        await runOne(mw);
    }

    if (redirectTo) return redirectTo;
    if (cancelled) return false;
    return;
}
function _rnMakeGroupBuilder(router, seed) {
    const s = seed || {};
    return {
        prefix: (p) =>
            _rnMakeGroupBuilder(router, {
                ...s,
                prefix: _rnJoinRoutePaths(s.prefix || "", p),
            }),
        middleware: (...mws) =>
            _rnMakeGroupBuilder(router, {
                ...s,
                middleware: [..._rnFlatten(s.middleware), ..._rnFlatten(mws)],
            }),
        name: (namePrefix) =>
            _rnMakeGroupBuilder(router, {
                ...s,
                namePrefix: String(s.namePrefix || "") + String(namePrefix || ""),
            }),
        where: (rules) =>
            _rnMakeGroupBuilder(router, {
                ...s,
                where: { ...(s.where || {}), ...(rules || {}) },
            }),
        group: (fn) => router.group(s, fn),

        // Laravel-ish chainables:
        resource: (...args) => router.group(s, () => router.resource(...args)),
        controller: (...args) => router.group(s, () => router.controller(...args)),
        view: (...args) => router.group(s, () => router.view(...args)),
    };
}



// ---------------------------------------------------------------------------
// Route resources + controller conventions (Laravel-ish sugar)
// ---------------------------------------------------------------------------

function _rnKebabCase(input) {
  const s = String(input ?? "");
  // "mainFeatures" -> "main-features", "XMLHttpRequest" -> "xml-http-request"
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase();
}

function _rnSingularize(word) {
  const w = String(word ?? "").trim();
  if (!w) return "id";
  // extremely small heuristic, override via { param: "..." } when needed
  if (w.endsWith("ies") && w.length > 3) return w.slice(0, -3) + "y";
  if (w.endsWith("sses") && w.length > 4) return w.slice(0, -2); // classes -> class
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 1) return w.slice(0, -1);
  return w;
}

function _rnResourceNameFromUri(uri) {
  const raw = String(uri ?? "").split("?")[0].split("#")[0];
  const parts = raw.replace(/\/+/g, "/").replace(/^\/|\/$/g, "").split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

function _rnIsNestedResourceKey(key) {
  // Laravel-ish nested resources: "posts.comments" -> /posts/:post/comments
  // We purposely DO NOT treat "/docs/1.0/view" as nested (it contains "/").
  const s = String(key ?? "").trim();
  return /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/.test(s);
}


function _rnJoinName(base, suffix) {
  const b = String(base ?? "").trim();
  const s = String(suffix ?? "").trim();
  if (!b) return s;
  if (!s) return b;
  return b.endsWith(".") ? (b + s) : (b + "." + s);
}

function _rnResolveControllerHandler(controller, action, fallbackNameForErrors) {
  // action can be: function(req,res,next), or string method name, or undefined/null meaning fallbackNameForErrors
  if (typeof action === "function") {
    // bind "this" to controller if we can; harmless if already bound
    return controller ? action.bind(controller) : action;
  }

  const methodName = String(action ?? fallbackNameForErrors ?? "").trim();
  if (!methodName) {
    throw new Error(`[Router] Missing controller action`);
  }
  if (!controller || typeof controller !== "object") {
    throw new Error(`[Router] Controller object required for action '${methodName}'`);
  }

  const fn = controller[methodName];
  if (typeof fn !== "function") {
    const ctor = controller?.constructor?.name || "Controller";
    throw new Error(`[Router] ${ctor}.${methodName} is not a function`);
  }
  return fn.bind(controller);
}

function _rnListControllerMethods(controller) {
  const out = new Set();

  if (!controller) return [];
  // own enumerable methods (rare, but possible)
  for (const k of Object.keys(controller)) {
    if (typeof controller[k] === "function") out.add(k);
  }

  // prototype chain methods (class methods live here)
  let proto = Object.getPrototypeOf(controller);
  while (proto && proto !== Object.prototype) {
    for (const k of Object.getOwnPropertyNames(proto)) {
      if (k === "constructor") continue;
      const d = Object.getOwnPropertyDescriptor(proto, k);
      if (d && typeof d.value === "function") out.add(k);
    }
    proto = Object.getPrototypeOf(proto);
  }

  return Array.from(out);
}
function _rnMakeRouteBuilder(route, groupNamePrefix) {
    const prefix = String(groupNamePrefix || "");

    const builder = {
        name: (name) => {
            const full = prefix + String(name || "");
            route.name = full;
            route.meta = route.meta || {};
            route.meta.name = full;
            namedRoutes.set(full, route.path);
            routeMetaByPath.set(route.path, route.meta);
            return builder;
        },
        middleware: (...mws) => {
            route.meta = route.meta || {};
            const cur = _rnFlatten(route.meta.middleware);
            const add = _rnFlatten(mws);
            route.meta.middleware = [...cur, ...add];
            routeMetaByPath.set(route.path, route.meta);
            return builder;
        },
        where: (rules) => {
            route.meta = route.meta || {};
            route.meta.where = { ...(route.meta.where || {}), ...(rules || {}) };
            routeMetaByPath.set(route.path, route.meta);
            return builder;
        },
        meta: (obj) => {
            if (!_rnIsPlainObject(obj)) return builder;
            route.meta = _rnMergeMeta(route.meta, obj);
            routeMetaByPath.set(route.path, route.meta);
            return builder;
        },
    };

    return builder;
}

// ----------------------------------------------------------------------------
// Reverse param transforms (URL generation)
// ----------------------------------------------------------------------------

function _rnSerializeRouteParam(paramName, value) {
    const key = String(paramName ?? "");

    // 1) If a param hook registered a serializer, prefer that (last one wins)
    const hooks = paramRegistry.get(key);
    if (Array.isArray(hooks) && hooks.length) {
        for (let i = hooks.length - 1; i >= 0; i--) {
            const h = hooks[i];
            const ser = h?.serialize || h?.toParam || h?.to;
            if (typeof ser === "function") {
                try {
                    const out = ser(value, key);
                    if (out != null) return out;
                } catch (e) {
                    console.warn(`[Router] serialize param '${key}' failed:`, e);
                }
            }
        }
    }

    // 2) If a Store is bound, allow it to serialize params (reverse transform)
    //    Example: store.param('doc', ..., { key: doc => doc.slug, alias: ['slug'] })
    //             Router.route('docs.show', { slug: docObj })
    if (_rnParamStore) {
        const ser =
            (typeof _rnParamStore.serializeParam === "function" && _rnParamStore.serializeParam) ||
            (typeof _rnParamStore.toParam === "function" && _rnParamStore.toParam) ||
            null;

        if (ser) {
            try {
                const out = ser.call(_rnParamStore, key, value);
                if (out != null) return out;
            } catch (e) {
                console.warn(`[Router] store serializeParam failed for ':${key}'`, e);
            }
        }
    }

    // 3) Sensible defaults for objects (Route-model-like reverse binding)
    if (value && typeof value === "object") {
        // Dates
        if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();

        // Exact-key match: passing { slug: docObj } -> docObj.slug (or docObj['slug'])
        if (Object.prototype.hasOwnProperty.call(value, key) && value[key] != null) {
            return value[key];
        }

        const kLower = key.toLowerCase();

        // Common conventions
        if ((kLower === "id" || kLower.endsWith("id")) && value.id != null) return value.id;
        if ((kLower === "slug" || kLower.endsWith("slug")) && value.slug != null) return value.slug;
        if (kLower.includes("uuid") && value.uuid != null) return value.uuid;

        // Generic fallback keys
        for (const candidate of ["slug", "id", "uuid", "key"]) {
            if (value[candidate] != null) return value[candidate];
        }
    }

    return value;
}


function _rnBuildRouteUrl(name, params = {}, query = {}) {
    const pattern = namedRoutes.get(name);
    if (!pattern) throw new Error(`[Router] Unknown route name '${name}'`);

	let path = pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
		const v = params[key];
		if (v == null) throw new Error(`[Router] Missing param '${key}' for route '${name}'`);
		const serialized = _rnSerializeRouteParam(key, v);
		if (serialized == null) throw new Error(`[Router] Missing param '${key}' for route '${name}'`);
		return encodeURIComponent(String(serialized));
	});

    const qs = new URLSearchParams(query || {}).toString();
    if (qs) path += `?${qs}`;
    return path;
}


// ----------------------------------------------------------------------------
// Active menu helper (keeps <li class="is-active"> correct during SDSPA nav)
// ----------------------------------------------------------------------------

function _rnNormalizePath(input) {
    let p = String(input || "/");

    // full URL -> pathname
    try {
        if (p.startsWith("http://") || p.startsWith("https://")) {
            p = new URL(p).pathname;
        }
    } catch {}

    // hash routes (#/docs) -> /docs
    if (p.startsWith("#")) p = p.slice(1);

    // remove query/hash
    p = p.split("?")[0].split("#")[0];

    if (!p.startsWith("/")) p = "/" + p;

    // trim trailing slash (except root)
    if (p.length > 1) p = p.replace(/\/+$/, "");

    return p || "/";
}

function _rnStripBase(path, base) {
    const p = _rnNormalizePath(path);
    const b = base ? _rnNormalizePath(base) : "";

    if (!b || b === "/") return p;
    if (p === b) return "/";
    if (p.startsWith(b + "/")) return p.slice(b.length) || "/";
    return p;
}

function installActiveMenu(router, opts = {}) {
    const menuSelector = opts.menuSelector || ".one-page-nav";
    const activeClass = opts.activeClass || "is-active";
    const openClass = opts.openClass || "is-open";
const parentOpenClass = opts.parentOpenClass || "is-active-parent";
const openParents = opts.openParents !== false;

    const linkSelector = opts.linkSelector || "a[href]";

    const isIgnored = (a) => {
        if (!a) return true;

        // let developers opt out per-link or per-section
        if (a.closest("[data-no-active]")) return true;
        if (a.closest("[data-no-spa]")) return true;

        const href = (a.getAttribute("href") || "").trim();
        if (!href) return true;
        if (href.startsWith("#")) return true;
        if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) return true;

        const target = a.getAttribute("target");
        if (target && target !== "_self") return true;

        if (a.hasAttribute("download")) return true;

        return false;
    };

    const update = (routeObj) => {
        const menus = document.querySelectorAll(menuSelector);
        if (!menus.length) return;

        // Prefer route signal payload when provided
        const r =
            routeObj ||
            (router && typeof router.route === "function" ? router.route() : null);

        const base = (router && router.base) || (r && r.base) || "";
        const cur = _rnStripBase((r && r.path) || location.pathname, base);

        menus.forEach((menu) => {
            const links = Array.from(menu.querySelectorAll(linkSelector)).filter((a) => !isIgnored(a));

            // clear previous state
            menu.querySelectorAll(`li.${activeClass}`).forEach((li) => li.classList.remove(activeClass));
            links.forEach((a) => a.removeAttribute("aria-current"));

            // pick best match (longest-prefix wins)
            let best = null;
            let bestLen = -1;

            for (const a of links) {
                let u;
                try {
                    u = new URL(a.getAttribute("href") || "", location.href);
                } catch {
                    continue;
                }

                if (u.origin !== location.origin) continue;

                const candidate = _rnStripBase(u.pathname, base);

                const matches =
                    cur === candidate ||
                    (candidate !== "/" && cur.startsWith(candidate + "/"));

                if (!matches) continue;

                if (candidate.length > bestLen) {
                    best = a;
                    bestLen = candidate.length;
                }
            }

            if (best) {
  const li = best.closest("li") || best;
  if (li && li.classList) li.classList.add(activeClass);
  best.setAttribute("aria-current", "page");

  // Open parent sections (nested docs categories, etc.)
  if (openParents) {
    let p = li && li.parentElement && li.parentElement.closest
      ? li.parentElement.closest("li")
      : null;

    while (p && menu.contains(p)) {
      p.setAttribute("data-rn-open", "1");
      p.classList.add(openClass);
      p.classList.add(parentOpenClass);

      // If the theme uses aria-expanded on the section toggle, keep it in sync.
      const t = p.querySelector(':scope > a[aria-expanded], :scope > button[aria-expanded]');
      if (t) {
        t.setAttribute("aria-expanded", "true");
        t.setAttribute("data-rn-expanded", "1");
      }

      // Non-destructive visibility nudge: if a direct submenu is hidden inline, unhide it.
      const sub = p.querySelector(':scope > ul, :scope > ol');
      if (sub) {
        try { if (sub.hidden) sub.hidden = false; } catch {}
        if (sub.style && sub.style.display === "none") sub.style.display = "";
      }

      p = p.parentElement && p.parentElement.closest
        ? p.parentElement.closest("li")
        : null;
    }
  }
}


            // if (best) {
            //     const li = best.closest("li") || best;
            //     if (li && li.classList) li.classList.add(activeClass);
            //     best.setAttribute("aria-current", "page");
            // }
        });
    };

    // 1) Reactive updates (route signal)
    let stop = null;

    if (router && typeof router.route === "function" && typeof Reactivity.effect === "function") {
        stop = Reactivity.effect(() => {
            // Read the route signal so this effect re-runs on navigation
            const r = router.route();
            update(r);
        }, [router.route]);
    } else if (router && typeof router.on === "function") {
        // Fallback (if someone swaps router impl)
        const off = router.on("navigate:end", () => update(null));
        stop = () => off && off();
        update(null);
    } else {
        update(null);
    }

    // 2) Keep menus correct if DOM is mutated (mobile menu cloning, etc.)
    const mo = new MutationObserver(() => update(null));
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
        try { stop && stop(); } catch {}
        try { mo.disconnect(); } catch {}
    };
}


// 2. MVC Adapter
const mvcAdapter = {
    /**
     * Router.get(path, [...middleware], handler, [meta])
     *
     * Express-style:
     *   Router.get('/admin', auth, audit, controller.index)
     *
     * Laravel-ish:
     *   Router.get('/docs/:slug', controller.show, { middleware: 'auth' }).name('docs.show')
     */
    get(path, ...args) {
        const group = _rnCurrentGroup();

        // Optional meta (last argument)
        let meta = {};
        if (args.length && _rnIsPlainObject(args[args.length - 1])) {
            meta = args.pop();
        }

        if (!args.length) {
            throw new Error(`[Router.get] Missing handler for path '${path}'`);
        }

        // Last function is the handler; everything before it is middleware.
        const handler = args.pop();
        const inlineMiddleware = args;

        const fullPath = _rnJoinRoutePaths(group.prefix, path);

        // Merge group -> route meta (with special handling for middleware + where)
        const mergedMeta = _rnMergeMeta(
            {
                middleware: _rnFlatten(group.middleware),
                where: { ...(group.where || {}) },
            },
            meta
        );

        // Append inline middleware (Express-style)
        mergedMeta.middleware = [
            ..._rnFlatten(mergedMeta.middleware),
            ..._rnFlatten(inlineMiddleware),
        ];

        // Store meta by pattern so guards can pick it up at runtime.
        routeMetaByPath.set(fullPath, mergedMeta);

        const route = {
            path: fullPath,
            meta: mergedMeta,
            component: async (ctx) => {
                const routeState = internalRouter?.route?.value || null;
                const req = {
                    params: ctx?.params || {},
                    query: ctx?.query || {},
                    url: location.href,
                    meta: routeState?.meta || mergedMeta || {},
                    locals: routeState?.locals || {},
                    route: routeState,
                };

                // Track the render promise
                let renderPromise = null;
                const appRoot =
                    document.querySelector("[data-router-outlet]") ||
                    document.getElementById("app") ||
                    document.body;

                const res = {
                    locals: req.locals,
                    render: (viewName, data = {}, renderOpts = {}) => {
                        // 1. Create the async process
                        renderPromise = (async () => {
                            const g = typeof globalThis !== "undefined" ? globalThis : window;

                            // Detect the active rendering model using the same rules as resolve().
                            const isomorphicNow = _rnHasIsomorphicState(g);
                            const sdspaNow = _rnHasSdspaShell();
                            const externalSdspaNow = sdspaNow && _rnHasExternalSdspaOwner(g);

                            const canServerSpa = !!(
                                internalRouter &&
                                internalRouter.serverSpaEnabled &&
                                !externalSdspaNow
                            );
                            const forceJit = !!(renderOpts && (renderOpts.forceJit || renderOpts.mode === "jit"));
                            const forceServerSpa = !!(
                                renderOpts &&
                                (renderOpts.forceServerSpa || renderOpts.mode === "ssr")
                            );

                            // AUTO MODE:
                            // Server-rendered and internal-SDSPA pages must navigate through the server.
                            // Browser JIT rendering is reserved for explicit client-SPA routes.
                            if ((isomorphicNow || sdspaNow || forceServerSpa) && canServerSpa && !forceJit) {
                                const onlineOk = typeof navigator === "undefined" ? true : navigator.onLine !== false;

                                if (onlineOk) {
                                    try {
                                        const url =
                                            renderOpts.url || location.pathname + location.search + location.hash;
                                        const replace = renderOpts.replace !== false; // default true
                                        await internalRouter.navigate(url, { replace, forceServerSpa: true });
                                        return document.getElementById("app") || document.body;
                                    } catch (err) {
                                        console.warn("[MVC] serverSpa render failed, falling back to JIT:", err);
                                    }
                                }
                            }

                            // --- JIT RENDER PATH (offline SPA / fallback) ---
                            let template = viewName;

                            // A. Load File Content if it's a filename (e.g. "home")
                            if (typeof viewName === "string" && !viewName.includes("<") && !viewName.includes(" ")) {
                                try {
                                    template = await loadView(viewName);
                                } catch (e) {
                                    console.error(`[Router] View '${viewName}' not found`, e);
                                    return document.createTextNode(`Error: View '${viewName}' not found`);
                                }
                            }

                            // B. Render the component (Engine returns a DOM node)
                            const element = await view.render(template, data);

                            // C. Append to DOM manually
                            if (appRoot) {
                                appRoot.innerHTML = ""; // Clear previous page
                                appRoot.appendChild(element);
                            }

                            return element;
                        })();

                        return renderPromise;
                    },
                    redirect: (to) => (internalRouter ? internalRouter.navigate(to) : (location.href = to)),
                    json: (d) => {
                        if (appRoot) {
                            appRoot.textContent = JSON.stringify(d, null, 2);
                        }
                    },
                };

                // 2. Run the Controller & Capture Cleanup
                // Some controllers (like ChatController) return a cleanup function
                const controllerCleanup = await handler(req, res);

                // 3. Wait for Render to complete before finishing the route transition
                if (renderPromise) {
                    await renderPromise;
                }

                // 4. Return the cleanup function to the Router
                // If the controller returned a function, pass it along.
                if (typeof controllerCleanup === "function") {
                    return controllerCleanup;
                }

                return () => {};
            },
        };

        routes.push(route);

        // Return a chainable builder (Laravel-ish).
        return _rnMakeRouteBuilder(route, group.namePrefix);
    },

    beforeEach(fn) {
        guards.push(fn);
        return this;
    },

    /** Register global middleware that runs before every navigation */
    use(fn) {
        globalMiddleware.push(fn);
        return this;
    },

    /**
     * Bind a Store instance so Router.route()/Router.url() can serialize params using store.param(...).key().
     *
     * Expected Store surface:
     *   - serializeParam(name: string, value: any): string|number|undefined|null
     *
     * If not provided, Router falls back to built-in heuristics (id/slug/etc).
     */
    useStore(store) {
        _rnParamStore = store || null;
        return this;
    },

    /** Register named middleware (Laravel-ish). */
    defineMiddleware(name, fn) {
        middlewareRegistry.set(String(name), fn);
        return this;
    },
    /**
     * Param hooks (Express-ish router.param / Laravel-ish model binding).
     *
     * Signature:
     *   Router.param('slug', async (value, req, res, next, name) => { ...; return resolved; })
     *
     * Storage:
     *   - into: 'bindings' (default) puts resolved value into req.bindings[as||name]
     *   - into: 'params' replaces req.params[name]
     *   - into: 'both' does both
     *
     * Redirect/cancel:
     *   - ONLY via next('/path') / next(false) / res.redirect('/path') / res.abort()
     *   - (Return values can be any type, including string/false, without being treated as redirects)
     */
	param(name, fn, opts = {}) {
		const key = String(name ?? "").trim();
		if (!key) throw new Error("Router.param(name, fn) requires a param name");

		// Allow either:
		//   Router.param('slug', parseFn, { serialize: (doc) => doc.slug })
		// or:
		//   Router.param('slug', { parse: parseFn, serialize: (doc) => doc.slug }, { into: 'both' })
		let parseFn = fn;
		let serializeFn = opts?.serialize || opts?.toParam || opts?.to;
		if (fn && typeof fn === "object") {
			const spec = fn;
			parseFn = spec.parse || spec.from || spec.resolve || spec.fn;
			serializeFn = spec.serialize || spec.toParam || spec.to || serializeFn;
		}

		if (typeof parseFn !== "function") throw new Error(`Router.param('${key}', fn) requires a function`);

        const intoRaw = String(opts.into || opts.store || "bindings").toLowerCase();
        const into =
            intoRaw === "param" || intoRaw === "params" ? "params" :
            intoRaw === "bind" || intoRaw === "binding" || intoRaw === "bindings" ? "bindings" :
            intoRaw === "both" ? "both" :
            null;

        if (!into) {
            throw new Error(
                `Router.param('${key}', fn): invalid opts.into '${String(opts.into)}' (use 'bindings' | 'params' | 'both')`
            );
        }

        const as = opts.as != null ? String(opts.as) : undefined;

		const list = paramRegistry.get(key) || [];
		list.push({ fn: parseFn, into, as, serialize: typeof serializeFn === "function" ? serializeFn : undefined });
        paramRegistry.set(key, list);

        return this;
    },

    /** Alias of param(). */
    bind(name, fn, opts = {}) {
        return this.param(name, fn, { ...opts, into: opts.into || opts.store || "bindings" });
    },

    /** Laravel-ish "route model binding": replaces req.params[name] and also sets req.bindings[as||name]. */
    model(name, fn, opts = {}) {
        return this.param(name, fn, { ...opts, into: "both" });
    },


    /** Route groups (Laravel-ish): prefix/middleware/where/namePrefix */
    group(options = {}, fn) {
        if (typeof fn !== "function") return this;

        const parent = _rnCurrentGroup();
        const opts = options || {};
        const next = {
            prefix: _rnJoinRoutePaths(parent.prefix, opts.prefix || ""),
            middleware: [
                ..._rnFlatten(parent.middleware),
                ..._rnFlatten(opts.middleware),
            ],
            where: { ...(parent.where || {}), ...(opts.where || {}) },
            namePrefix:
                String(parent.namePrefix || "") +
                String(opts.as || opts.namePrefix || opts.name || ""),
        };

        groupStack.push(next);
        try {
            fn();
        } finally {
            groupStack.pop();
        }

        return this;
    },

    /** Fluent group builders (Laravel-ish): Router.prefix('/x').middleware('auth').group(() => {}) */
    prefix(prefix) {
        return _rnMakeGroupBuilder(this, { prefix });
    },
    middleware(...mws) {
        return _rnMakeGroupBuilder(this, { middleware: mws });
    },
    name(namePrefix) {
        return _rnMakeGroupBuilder(this, { namePrefix });
    },
    where(where) {
        return _rnMakeGroupBuilder(this, { where });
    },

    /**
     * Laravel-ish Route::resource (SPA-friendly).
     *
     * By default this registers the "view" routes (GET):
     *   index  GET  /resource
     *   create GET  /resource/create
     *   show   GET  /resource/:param
     *   edit   GET  /resource/:param/edit
     *
     * Options:
     *   - name: "photos"                         // route name base (default inferred from uri)
     *   - param: "photo"                         // param key (default singular(name))
     *   - only: ["index","show"]                 // limit actions
     *   - except: ["create","edit"]              // exclude actions
     *   - middleware: fn | [fn]                  // applies to all generated routes
     *   - where: { photo: "^[0-9]+$" }           // param constraints
     *   - names: { index: "photos.list" }        // override route names per action
     *   - actions: { index: "home", show: "showBySlug" } // controller method mapping
     *   - missing: "skip" | "warn" | "throw"     // what to do if controller action missing
     *   - apiNames: true                         // also register URL generator names for store/update/destroy
     */
    resource(uri, controller, options = {}) {
        const opts = options && typeof options === "object" ? options : {};
        const basePath = String(uri ?? "").trim();
        if (!basePath) throw new Error("[Router.resource] Missing uri");

        // Nested resources sugar (Laravel-ish): "posts.comments" -> /posts/:post/comments
        if (_rnIsNestedResourceKey(basePath) && opts.nested !== false) {
            return this.nestedResource(basePath, controller, opts);
        }

        const resourceName = String(opts.name ?? opts.as ?? "").trim() || _rnResourceNameFromUri(basePath);
        if (!resourceName) throw new Error(`[Router.resource] Could not infer resource name from '${basePath}'`);

        const paramKey = String(opts.param ?? opts.parameter ?? "").trim() || _rnSingularize(resourceName) || "id";

        const only = opts.only ? new Set(_rnFlatten(opts.only).map((x) => String(x))) : null;
        const except = opts.except ? new Set(_rnFlatten(opts.except).map((x) => String(x))) : null;

        const include = (action) => {
            if (only && !only.has(action)) return false;
            if (except && except.has(action)) return false;
            return true;
        };

        const missing = String(opts.missing ?? "skip").toLowerCase(); // skip | warn | throw

        const sharedMiddleware = _rnFlatten(opts.middleware ?? opts.middlewares ?? opts.mw).filter(Boolean);
        const sharedMeta = (opts.meta && typeof opts.meta === "object") ? opts.meta : {};

        // where can be: object map OR a single string/RegExp applied to paramKey
        let sharedWhere = null;
        if (opts.where && typeof opts.where === "object" && !Array.isArray(opts.where)) {
            sharedWhere = opts.where;
        } else if (typeof opts.where === "string") {
            sharedWhere = { [paramKey]: opts.where };
        } else if (opts.where instanceof RegExp) {
            sharedWhere = { [paramKey]: opts.where.source };
        }

        const names = (opts.names && typeof opts.names === "object") ? opts.names : null;
        const actions = (opts.actions && typeof opts.actions === "object") ? opts.actions : null;

        const register = (action, path) => {
            if (!include(action)) return;

            const actionRef = actions?.[action] ?? action;
            let handler;
            try {
                handler = _rnResolveControllerHandler(controller, actionRef, action);
            } catch (e) {
                if (missing === "throw") throw e;
                if (missing === "warn") console.warn(e);
                return;
            }

            const b = this.get(path, ...sharedMiddleware, handler, { ...(sharedMeta || {}) });

            const routeName = (names && Object.prototype.hasOwnProperty.call(names, action))
                ? names[action]
                : `${resourceName}.${action}`;

            if (routeName) b.name(routeName);
            if (sharedWhere) b.where(sharedWhere);

            return b;
        };

        // Important ordering: static routes before parameter routes (so ":id" doesn't swallow "create")
        register("index", basePath);
        register("create", _rnJoinRoutePaths(basePath, "create"));
        register("edit", _rnJoinRoutePaths(basePath, `:${paramKey}/edit`));
        register("show", _rnJoinRoutePaths(basePath, `:${paramKey}`));

        // Optional: register URL generator names for non-GET actions WITHOUT adding conflicting SPA routes
        if (opts.apiNames) {
            const group = _rnCurrentGroup();
            const namePrefix = group?.namePrefix || "";
            const fullBase = _rnNormalizePath(_rnJoinRoutePaths(group?.prefix || "", basePath));
            const fullShow = _rnNormalizePath(_rnJoinRoutePaths(fullBase, `:${paramKey}`));

            const remember = (action, path) => {
                if (!include(action)) return;
                const routeName = (names && Object.prototype.hasOwnProperty.call(names, action))
                    ? names[action]
                    : `${resourceName}.${action}`;
                if (!routeName) return;
                namedRoutes.set(namePrefix + routeName, path);
            };

            remember("store", fullBase);
            remember("update", fullShow);
            remember("destroy", fullShow);
        }

        return this;
    },

    /**
     * Automatic "controller -> routes" mapping.
     *
     * Examples:
     *   Router.controller('/docs', docsController, { only: ['index','show'], param: 'slug', name: 'docs' })
     *   Router.controller('/docs/1.0/view', docsController, { only: ['mainFeatures','gettingStarted'], name: 'docs.view' })
     *
     * Conventions (when opts.map is not provided):
     *   - index -> '/'
     *   - home  -> '/' IF index doesn't exist; otherwise '/home'
     *   - show  -> '/:param' (param defaults to 'id' unless opts.param provided)
     *   - everything else -> '/kebab-case(methodName)'
     *
     * Options:
     *   - map: { '/main-features': 'mainFeatures', '/': 'index' } // explicit mapping
     *   - only / except (method names)
     *   - prefix (optional if first arg isn't a string)
     *   - name: 'docs.view' // base name for named routes (optional)
     *   - nameCase: 'kebab' | 'camel' (default 'kebab')
     *   - middleware / where / meta
     */
    
    // ---- Resources (plural) + nested resources -----------------------------------

    /**
     * Route::resources([...]) sugar (plural).
     *
     * Examples:
     *   Router.resources({
     *     "/docs": { controller: docs, only: ["index","show"], name: "docs" },
     *     "posts.comments": CommentsController,
     *   });
     *
     *   Router.resources([
     *     ["/docs", docs, { only: ["index","show"] }],
     *     ["posts.comments", CommentsController, { only: ["index","show"] }],
     *   ]);
     */
    resources(definitions, sharedOpts = {}) {
        if (!definitions) return this;

        // Array form: [ [uri, controller, opts?], ... ]
        if (Array.isArray(definitions)) {
            for (const entry of definitions) {
                if (!entry) continue;

                if (Array.isArray(entry)) {
                    const [uri, controller, opts] = entry;
                    if (!uri || !controller) continue;
                    this.resource(uri, controller, { ...sharedOpts, ...(opts || {}) });
                    continue;
                }

                if (typeof entry === "object") {
                    const uri = entry.uri || entry.path;
                    const controller = entry.controller;
                    const opts = entry.options || entry.opts || entry;
                    if (uri && controller) {
                        const { uri: _u, path: _p, controller: _c, options: _o, opts: _oo, ...rest } = opts;
                        this.resource(uri, controller, { ...sharedOpts, ...rest });
                    }
                }
            }
            return this;
        }

        // Object map form: { uri: Controller | { controller, ...opts }, ... }
        if (typeof definitions === "object") {
            for (const [uri, value] of Object.entries(definitions)) {
                if (!value) continue;

                if (typeof value === "object" && value.controller) {
                    const { controller, ...opts } = value;
                    if (!controller) continue;
                    this.resource(uri, controller, { ...sharedOpts, ...opts });
                } else {
                    // controller instance/function
                    this.resource(uri, value, { ...sharedOpts });
                }
            }
            return this;
        }

        throw new Error("[Router.resources] Invalid definitions (expected object or array)");
    },

    /**
     * Nested resource sugar:
     *   "posts.comments"         -> /posts/:post/comments
     *   "posts.comments.replies" -> /posts/:post/comments/:comment/replies
     *
     * Options:
     *   parents: { posts: "postId", comments: "commentId" } // override parent param keys
     */
    nestedResource(key, controller, opts = {}) {
        const nestedKey = String(key ?? "").trim();
        if (!nestedKey) throw new Error("[Router.nestedResource] Missing key");

        if (!_rnIsNestedResourceKey(nestedKey)) {
            // Not a nested key — treat it like a normal resource uri/path.
            return this.resource(nestedKey, controller, { ...opts, nested: false });
        }

        const segs = nestedKey.split(".");
        const childSeg = segs[segs.length - 1];
        const parents = segs.slice(0, -1);

        const parentParams = opts.parents || opts.parentParams || {};
        const prefixPath = parents.reduce((acc, seg) => {
            const paramKey = String(parentParams?.[seg] || _rnSingularize(seg));
            return _rnJoinRoutePaths(acc, `/${seg}/:${paramKey}`);
        }, "");

        // Names: parents become prefix; child is the resource name.
        const namePrefix =
            typeof opts.as === "string" || typeof opts.namePrefix === "string"
                ? String(opts.as || opts.namePrefix)
                : (parents.length ? parents.join(".") + "." : "");

        const childOpts = { ...opts, nested: false };
        delete childOpts.parents;
        delete childOpts.parentParams;

        // Avoid double-prefixing names: group uses namePrefix; resource uses child name.
        delete childOpts.as;
        delete childOpts.namePrefix;

        // Default resource name to the child segment.
        if (!childOpts.name) childOpts.name = childSeg;

        this.group({ prefix: prefixPath, as: namePrefix }, () => {
            this.resource(`/${childSeg}`, controller, childOpts);
        });

        return this;
    },

controller(prefix, controllerObj, options = {}) {
        let basePrefix = "";
        let controller = controllerObj;
        let opts = options;

        // Signature overload:
        //   controller(controller, opts)
        //   controller(prefix, controller, opts)
        if (typeof prefix !== "string") {
            controller = prefix;
            opts = controllerObj || {};
            basePrefix = String(opts?.prefix || "");
        } else {
            basePrefix = prefix;
            opts = opts || {};
        }

        if (!controller) throw new Error("[Router.controller] Missing controller");

        const sharedMiddleware = _rnFlatten(opts.middleware ?? opts.middlewares ?? opts.mw).filter(Boolean);
        const sharedMeta = (opts.meta && typeof opts.meta === "object") ? opts.meta : {};
        const nameBase = (typeof opts.name === "string" && opts.name.trim())
            ? opts.name.trim()
            : (typeof opts.as === "string" ? opts.as.trim() : "");
        const nameCase = String(opts.nameCase ?? "kebab").toLowerCase(); // kebab | camel
        const paramKey = String(opts.param ?? "id").trim() || "id";

        const only = opts.only ? new Set(_rnFlatten(opts.only).map((x) => String(x))) : null;
        const except = opts.except ? new Set(_rnFlatten(opts.except).map((x) => String(x))) : null;

        const include = (methodName) => {
            if (!methodName) return false;
            if (only && !only.has(methodName)) return false;
            if (except && except.has(methodName)) return false;
            return true;
        };

        let whereObj = null;
        if (opts.where && typeof opts.where === "object" && !Array.isArray(opts.where)) {
            whereObj = opts.where;
        } else if (typeof opts.where === "string") {
            whereObj = { [paramKey]: opts.where };
        } else if (opts.where instanceof RegExp) {
            whereObj = { [paramKey]: opts.where.source };
        }

        const map = (opts.map && typeof opts.map === "object") ? opts.map : null;

        const registerInside = () => {
            if (map) {
                // Explicit mapping: { '/path': 'methodName' }
                for (const [rawPath, action] of Object.entries(map)) {
                    const rel = String(rawPath || "").trim() || "/";
                    const handler = _rnResolveControllerHandler(controller, action, action);
                    const b = this.get(rel, ...sharedMiddleware, handler, { ...(sharedMeta || {}) });

                    if (nameBase) {
                        const suffix = (nameCase === "camel") ? String(action) : _rnKebabCase(action);
                        b.name(_rnJoinName(nameBase, suffix));
                    }

                    if (whereObj) b.where(whereObj);
                }
                return;
            }

            const methods = _rnListControllerMethods(controller).filter((m) => !String(m).startsWith("_"));
            const hasIndex = methods.includes("index");

            for (const methodName of methods) {
                if (!include(methodName)) continue;

                let relPath = null;

                if (methodName === "index") relPath = "/";
                else if (methodName === "home") relPath = hasIndex ? "/home" : "/";
                else if (methodName === "show") relPath = `/:${paramKey}`;
                else relPath = "/" + _rnKebabCase(methodName);

                // Allow override hook: opts.path(methodName) -> "/custom"
                if (typeof opts.path === "function") {
                    const custom = opts.path(methodName);
                    if (typeof custom === "string" && custom.trim()) relPath = custom.trim();
                }

                const handler = _rnResolveControllerHandler(controller, methodName, methodName);
                const b = this.get(relPath, ...sharedMiddleware, handler, { ...(sharedMeta || {}) });

                if (nameBase) {
                    const suffix = (nameCase === "camel") ? methodName : _rnKebabCase(methodName);
                    b.name(_rnJoinName(nameBase, suffix));
                }

                if (whereObj) b.where(whereObj);
            }
        };

        if (basePrefix && String(basePrefix).trim()) {
            // Use a group so we don't have to manually join paths; plays nicely with existing nesting
            return this.group({ prefix: basePrefix }, () => registerInside());
        }

        registerInside();
        return this;
    },

    /**
     * Laravel-ish Route::view sugar.
     *
     * Router.view('/docs', 'view-docs')
     * Router.view('/about', 'view-about', { version: '1.0' })
     * Router.view('/time', 'view-time', () => ({ now: Date.now() }))
     */
    view(path, viewName, data = null, meta = {}) {
        const handler = async (req, res) => {
            const ctx = (typeof data === "function") ? await data(req, res) : (data || {});
            return res.render(String(viewName), ctx);
        };
        return this.get(path, handler, meta);
    },


    /** Named route URL generator (Laravel-ish): Router.route('docs.show', { slug: 'x' }, { q: 1 }) */
    route(name, params = {}, query = {}) {
        return _rnBuildRouteUrl(String(name), params, query);
    },

    async resolve() {
        //const appRoot = document.getElementById("app") || document.body;
        const appRoot =
    document.querySelector("[data-router-outlet]") ||
    document.getElementById("app") ||
    document.body;


        // Detect the rendering model before any router or view loader is started.
        const g = typeof globalThis !== "undefined" ? globalThis : window;
        const isomorphic = _rnHasIsomorphicState(g);
        const sdspaShell = _rnHasSdspaShell();
        const externalSdspaOwner = sdspaShell && _rnHasExternalSdspaOwner(g);

        // Build the Reactive facade once (Rawnode View hydrate modules expect this shape)

        if (!g.RawnodeReactive) g.RawnodeReactive = {};
        Object.assign(g.RawnodeReactive, Reactivity, {
            compileAll,
            applyDirectivesTree,
            hydrateBladeView,
            hydrateIslands,
        });
        const Reactive = g.RawnodeReactive;

        // Create the router
        // const router = createRouter(routes, Reactive);
        // const internalRouter = withTransitions(router);

        // Hydrate state early (signals/router + canonical globals)
        const state = hydrateState();
        const ctx = state && state.ctx ? state.ctx : g.__RAW_STATE__ || {};

        // Client routes are opt-in inside an SSR/SDSPA shell. The old `!isomorphic || flag`
        // expression could not be disabled when a page had no state marker and accidentally
        // sent server-rendered `.rnv` views through the browser ViewLoader.
        const clientRoutesPreference = g.__RAWNODE_CLIENT_ROUTES__;
        const useClientRoutes =
            clientRoutesPreference === true ||
            (
                clientRoutesPreference !== false &&
                !isomorphic &&
                !sdspaShell
            );
        const routeTable = useClientRoutes ? routes : [];

        // Client-side Blade runtime is only needed for a genuine client-routed SPA.
        // It uses the installed Reactive library URL unless an application explicitly
        // provides a browser view-library path.
        if (useClientRoutes) {
            const configuredLibPath =
                typeof g.__RAWNODE_VIEW_LIB_PATH__ === "string"
                    ? g.__RAWNODE_VIEW_LIB_PATH__.trim()
                    : "";
            const clientViewLibPath = configuredLibPath || libUrl;

            view = new VanillaBlade({
                libPath: clientViewLibPath,
                componentLoader: async (name) => {
                    const comp = await loadView(name);
                    return comp;
                },
            });
        }

        const routerOpts = {
            outlet: appRoot,
            scrollRestoration: "auto",
            transitions: {
                enter: async (el) => {
                    el.style.opacity = 0;
                    el.style.transform = "translateY(8px)";
                    requestAnimationFrame(() => {
                        el.style.transition = "opacity 150ms ease, transform 150ms ease";
                        el.style.opacity = 1;
                        el.style.transform = "translateY(0)";
                    });
                    await new Promise((res) => setTimeout(res, 160));
                },
                leave: async (el) => {
                    el.style.transition = "opacity 120ms ease, transform 120ms ease";
                    el.style.opacity = 0;
                    el.style.transform = "translateY(-4px)";
                    await new Promise((res) => setTimeout(res, 130));
                },
            },
        };
// Enable the Reactive router's internal server-SPA driver only when RawNode's
// dedicated `/assets/js/rawnode-sdspa.js` runtime is not already the owner.
// A generic `[data-router-outlet]` alone may also belong to a true client SPA,
// so strong SDSPA markers are used here.
const wantsSdspa =
    isomorphic ||
    sdspaShell ||
    g.__RAWNODE_SERVER_SPA__ === true;

if (wantsSdspa && !externalSdspaOwner) {
    routerOpts.serverSpa = {
        enabled: true,

        // Explicitly keep link capture on (default is on unless false)
        captureLinks: true,

        // initial HTML already in the DOM for both SSR and your current SPA layout
        fetchOnStart: false,

        outlet: appRoot,

        // Runs after serverSpa applies new markup into the outlet
        // (also harmless if you’re mostly using client routes)
        afterApply: async ({ outlet, ctx: nextCtx }) => {
            const liveCtx = nextCtx || g.__RAW_STATE__ || {};

            // Unmount previous page controller if present
            if (currentPageCleanup) {
                try {
                    await currentPageCleanup();
                } catch {}
                currentPageCleanup = null;
            }

            // Hydrate SSR bindings + compile directives
            try {
                await hydrateBladeView({ root: outlet, ctx: liveCtx, Reactive });
            } catch (err) {
                console.warn("[SPA] hydrateBladeView failed:", err);
            }

            // Mount new page controller (optional)
            try {
                currentPageCleanup = await runPageClientController({
                    root: outlet,
                    ctx: liveCtx,
                    router: internalRouter,
                    Reactive,
                });
            } catch (err) {
                console.warn("[SPA] runPageClientController failed:", err);
            }
        },
    };
}



        // RawNode's dedicated SDSPA runtime already owns link interception, history,
        // server fetches, DOM morphing, head reconciliation and page assets. In that
        // mode Reactive becomes a passive hydration/controller layer instead of
        // installing a second full-page router.
        if (externalSdspaOwner) {
            let hydrationGeneration = 0;
            let destroyed = false;

            const hydrateExternalPage = async ({
                root = appRoot,
                nextCtx = g.__RAW_STATE__ || {},
                source = "external-sdspa",
            } = {}) => {
                if (destroyed || !root) return false;
                const generation = ++hydrationGeneration;

                if (currentPageCleanup) {
                    const cleanup = currentPageCleanup;
                    currentPageCleanup = null;
                    try {
                        await cleanup();
                    } catch (error) {
                        console.warn("[Reactive SDSPA] page cleanup failed:", error);
                    }
                }

                if (destroyed || generation !== hydrationGeneration) return false;

                try {
                    const hydrated = await hydrateBladeView({
                        root,
                        ctx: nextCtx,
                        Reactive,
                    });

                    if (!hydrated) {
                        await hydrateIslands(root, {
                            ctx: nextCtx,
                            hydrateRoot: true,
                        });
                    }
                } catch (error) {
                    console.warn(`[Reactive SDSPA] hydration failed (${source}):`, error);
                }

                if (destroyed || generation !== hydrationGeneration) return false;

                try {
                    currentPageCleanup = await runPageClientController({
                        root,
                        ctx: nextCtx,
                        router: _rnExternalSdspaRouter(g),
                        Reactive,
                    });
                } catch (error) {
                    console.warn(`[Reactive SDSPA] page controller failed (${source}):`, error);
                }

                return true;
            };

            const onSdspaSuccess = (event) => {
                const detail = event?.detail || {};
                const root =
                    detail.target ||
                    detail.outlet ||
                    document.querySelector("[data-rn-sdspa-target]") ||
                    appRoot;
                const nextCtx = detail.ctx || g.__RAW_STATE__ || {};

                void hydrateExternalPage({
                    root,
                    nextCtx,
                    source: event?.type || "rawnode:sdspa:success",
                });
            };

            document.addEventListener("rawnode:sdspa:success", onSdspaSuccess);

            await hydrateExternalPage({
                root: appRoot,
                nextCtx: ctx,
                source: "initial",
            });

            return {
                mode: __RN_ROUTER_MODE.EXTERNAL_SDSPA,
                router: _rnExternalSdspaRouter(g),
                async destroy() {
                    if (destroyed) return;
                    destroyed = true;
                    hydrationGeneration++;
                    document.removeEventListener("rawnode:sdspa:success", onSdspaSuccess);
                    if (currentPageCleanup) {
                        try {
                            await currentPageCleanup();
                        } catch {}
                        currentPageCleanup = null;
                    }
                },
            };
        }

        internalRouter = createRouter(routeTable, routerOpts);
        // Keep sidebar menu highlight correct during SDSPA navigation
        installActiveMenu(internalRouter);


        // Install a single navigation guard that runs:
        //  1) Router.use(...) global middleware
        //  2) Router.beforeEach(...) global middleware
        //  3) route/group middleware via meta.middleware
        //  4) route constraints via meta.where
        //
        // NOTE: createRouter exposes addGuards(), not beforeEach().
        internalRouter.addGuards({
            beforeEach: async (to, from) => {
                // Attach a locals bag for this navigation.
                if (!to.locals) to.locals = {};

                // Merge meta for the matched chain (supports nested routes).
                const mergedMeta = _rnMergeChainMeta(to.chain);
                to.meta = mergedMeta;

                // Parameter constraints (Laravel-ish "where")
                if (!_rnCheckWhere(mergedMeta.where, to.params)) {
                    return false;
                }

                // Middleware stack: global -> beforeEach -> route
                const stack = [
                    ..._rnFlatten(globalMiddleware),
                    ..._rnFlatten(guards),
                    ..._rnFlatten(mergedMeta.middleware),
                ];

                return await _rnRunExpressStack(stack, to, from);
            },
        });

        // Initial hydration for SSR and internal-SDSPA shells.
        if (isomorphic || sdspaShell) {
            try {
                await hydrateBladeView({ root: appRoot, ctx, Reactive });
            } catch (err) {
                console.warn("[Isomorphic] initial hydrateBladeView failed:", err);
            }

            try {
                currentPageCleanup = await runPageClientController({
                    root: appRoot,
                    ctx,
                    router: internalRouter,
                    Reactive,
                });
            } catch (err) {
                console.warn("[Isomorphic] initial runPageClientController failed:", err);
            }
        }

        const enableDevtools = window.$raw?.dev?.enabled;
       if (enableDevtools && typeof initDevtools === "function") {
    initDevtools(internalRouter);
    console.log("Devtools enabled");
}


        internalRouter.start();
    },
};

export { mvcAdapter as router };
export { mvcAdapter as Router };
export default {
     router: mvcAdapter,
     Router: mvcAdapter,
 };

