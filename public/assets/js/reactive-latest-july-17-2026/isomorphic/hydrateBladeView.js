
// resources/assets/js/reactive/isomorphic/hydrateBladeView.js
/**
 * Rawnode Reactive ↔ Rawnode View isomorphic bridge.
 *
 * Expects server to include ctx.__rn = {
 *   view:   "home",
 *   module: "/__rnv__/views/home.rnv.js",
 *   client: "/build/controllers/HomeController.client.js" // optional
 * }
 *
 * The view module is expected to export:
 *   hydrate(root, ctx, Reactive)
 */

import { compileAll } from "../directives/compile-all.js";
import { applyDirectivesTree } from "../directives/directives.js";

const __RN_JS_MODULE_MIME = /^(?:text|application)\/(?:javascript|ecmascript|x-javascript)(?:\s*;|$)/i;

function __rnJoinModuleUrl(base, viewName) {
  const root = String(base || "").trim().replace(/\/+$/, "");
  const view = String(viewName || "").trim().replace(/^\/+/, "");
  return root && view ? `${root}/${view}.rnv.js` : null;
}

async function __rnCanImportHydrationModule(url) {
  const value = String(url || "");
  if (!value) return false;
  if (/^(?:data|blob):/i.test(value)) return true;
  if (typeof fetch !== "function") return true;

  try {
    const response = await fetch(value, {
      method: "HEAD",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "text/javascript, application/javascript;q=0.9, */*;q=0.1",
      },
    });

    if (!response.ok) return false;
    const contentType = response.headers.get("content-type") || "";
    return __RN_JS_MODULE_MIME.test(contentType);
  } catch {
    return false;
  }
}

async function __rnHydrateDirectiveTree(root, ctx) {
  let hydrated = false;

  try {
    if (typeof compileAll === "function") {
      compileAll(root, ctx);
      hydrated = true;
    }
  } catch (error) {
    console.warn("[hydrateBladeView] compileAll fallback failed:", error);
  }

  try {
    if (typeof applyDirectivesTree === "function") {
      applyDirectivesTree(root, ctx);
      hydrated = true;
    }
  } catch (error) {
    console.warn("[hydrateBladeView] directive-tree fallback failed:", error);
  }

  return hydrated;
}

export function getPageMeta(ctx) {
  if (!ctx || typeof ctx !== "object") return null;
  const rn = ctx.__rn || ctx.__rawnode || ctx.__raw || null;
  if (!rn || typeof rn !== "object") return null;
  return rn;
}

export async function ensureViewRuntimeLoaded() {
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  if (g.RawnodeViewRuntime) return true;

  // Don’t attempt to load DOM runtime on the server.
  if (typeof document === "undefined") return false;

  const runtimeUrl = g.__RAWNODE_VIEW_RUNTIME_URL__ || g.RawnodeViewRuntimeUrl || null;
  if (!runtimeUrl) return false;
  await import(/* @vite-ignore */ runtimeUrl);
  return !!g.RawnodeViewRuntime;
}

export async function hydrateBladeView({
  root,
  ctx,
  Reactive,
  moduleUrl,
  moduleBase = null,
} = {}) {
  if (!root) throw new Error("[hydrateBladeView] root is required");

  const g = typeof globalThis !== "undefined" ? globalThis : window;
  const liveCtx = ctx || g.__RAW_STATE__ || {};
  const rn = getPageMeta(liveCtx) || {};
  const configuredBase =
    moduleBase ||
    (typeof g.__RAWNODE_VIEW_MODULE_BASE__ === "string" && g.__RAWNODE_VIEW_MODULE_BASE__.trim()) ||
    (typeof g.__RAWNODE_VIEW_BASE__ === "string" && g.__RAWNODE_VIEW_BASE__.trim()) ||
    null;

  // A compiled hydration module is optional. SDSPA can hydrate directives and
  // page controllers directly from the server-rendered DOM when no module URL
  // was explicitly emitted by RawView.
  const url =
    moduleUrl ||
    rn.module ||
    (rn.view && configuredBase ? __rnJoinModuleUrl(configuredBase, rn.view) : null);

  if (!url) return await __rnHydrateDirectiveTree(root, liveCtx);

  const strict = g.__RAWNODE_VIEW_HYDRATION_STRICT__ === true;
  const moduleAvailable = await __rnCanImportHydrationModule(url);

  if (!moduleAvailable) {
    const message = `[hydrateBladeView] Skipped unavailable or non-JavaScript view module: ${url}`;
    if (strict) throw new Error(message);
    console.warn(message);
    return await __rnHydrateDirectiveTree(root, liveCtx);
  }

  try {
    const ok = await ensureViewRuntimeLoaded();
    if (!ok) {
      const message = "[hydrateBladeView] Rawnode View client runtime not available";
      if (strict) throw new Error(message);
      console.warn(message);
      return await __rnHydrateDirectiveTree(root, liveCtx);
    }

    const reactiveFacade = Reactive || g.RawnodeReactive;
    if (!reactiveFacade) {
      const message =
        "[hydrateBladeView] Reactive facade missing. Pass { Reactive } or set globalThis.RawnodeReactive.";
      if (strict) throw new Error(message);
      console.warn(message);
      return await __rnHydrateDirectiveTree(root, liveCtx);
    }

    const mod = await import(url);
    const hydrateFn =
      (mod && typeof mod.hydrate === "function" && mod.hydrate) ||
      (mod && mod.default && typeof mod.default.hydrate === "function" && mod.default.hydrate) ||
      null;

    if (!hydrateFn) {
      const message = `[hydrateBladeView] View module did not export hydrate(): ${url}`;
      if (strict) throw new Error(message);
      console.warn(message);
      return await __rnHydrateDirectiveTree(root, liveCtx);
    }

    await hydrateFn(root, liveCtx, reactiveFacade);
    return true;
  } catch (error) {
    if (strict) throw error;
    console.warn(`[hydrateBladeView] Module hydration failed; using directive fallback: ${url}`, error);
    return await __rnHydrateDirectiveTree(root, liveCtx);
  }
}

/**
 * Hydrate only island regions described by ctx.__rn.islands (or an explicit list).
 *
 * Expected island record shape (from @island):
 *   { selector: "#rnr-...", module?: "/build/islands/X.mjs", props?: {}, hydrate?: "visible"|"idle"|"immediate" }
 */

export async function hydrateIslands(root, opts = {}) {
  // Client-only
  if (typeof document === "undefined") return false;
  if (!root) return false;

  const g = typeof globalThis !== "undefined" ? globalThis : window;
  const ctx = opts.ctx || g.__RAW_STATE__ || {};
  const rn = (ctx && ctx.__rn) ? ctx.__rn : {};
  const islands = Array.isArray(opts.islands)
    ? opts.islands
    : (rn && Array.isArray(rn.islands) ? rn.islands : []);

  if (!islands.length) {
    if (opts.hydrateRoot) {
      try {
        if (typeof compileAll === "function") compileAll(root, ctx);
        if (typeof applyDirectivesTree === "function") applyDirectivesTree(root, ctx);
      } catch {}
    }
    return false;
  }

  const importCache = new Map();
  const importOnce = async (url) => {
    if (!url) return null;
    const u = String(url);
    if (importCache.has(u)) return importCache.get(u);
    const p = import(u).catch((e) => {
      importCache.delete(u);
      throw e;
    });
    importCache.set(u, p);
    return p;
  };

  const findIslandEl = (spec) => {
    if (!spec || typeof spec !== "object") return null;

    const sel = spec.selector || spec.mount || spec.el || null;
    if (sel && typeof sel === "string") {
      if (sel[0] === "#" && root && root.id === sel.slice(1)) return root;
      return root.querySelector(sel);
    }

    if (spec.id != null) {
      const key = String(spec.id).replace(/"/g, '\\"');
      return root.querySelector(`[data-rnr-island="${key}"]`);
    }

    return null;
  };

  const schedule = (mode, el, fn) => {
    const m = String(mode || "").toLowerCase();
    if (m === "idle") {
      if (typeof requestIdleCallback === "function") return requestIdleCallback(() => fn());
      return setTimeout(() => fn(), 1);
    }
    if (m === "visible") {
      if (typeof IntersectionObserver !== "function") return fn();
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            io.disconnect();
            fn();
            break;
          }
        }
      });
      io.observe(el);
      return io;
    }
    return fn(); // immediate/default
  };

  const jobs = [];

  for (const spec of islands) {
    const el = findIslandEl(spec);
    if (!el) continue;

    const mode =
      (spec && (spec.hydrateOn || spec.hydrate || spec.when || spec.strategy)) ||
      el.getAttribute("data-rnr-hydrate-on") ||
      "immediate";

    const moduleUrl = spec && (spec.module || spec.src || spec.import || spec.url) || null;
    const props = (spec && (spec.props || spec.data)) || {};

    const run = async () => {
      if (el.__rnrHydrated) return;
      el.__rnrHydrated = true;

      // 1) Import & hydrate module (optional)
      if (moduleUrl) {
        try {
          const mod = await importOnce(moduleUrl);

          const hydrateFn =
            (mod && typeof mod.hydrate === "function" && mod.hydrate) ||
            (mod && typeof mod.mount === "function" && mod.mount) ||
            (mod && typeof mod.default === "function" && mod.default) ||
            (mod && mod.default && typeof mod.default.hydrate === "function" && mod.default.hydrate) ||
            (mod && mod.default && typeof mod.default.mount === "function" && mod.default.mount) ||
            null;

          if (hydrateFn) await hydrateFn(el, props, ctx);
        } catch (e) {
          console.warn("[hydrateIslands] island module hydrate failed:", moduleUrl, e);
        }
      }

      // 2) Bind directives only within island subtree
      // try {
      //   if (typeof compileAll === "function") compileAll(el, ctx);
      //   if (typeof applyDirectivesTree === "function") applyDirectivesTree(el, ctx);
      // } catch (e) {
      //   console.warn("[hydrateIslands] directive bind failed:", e);
      // }

      // try { el.setAttribute("data-rnr-hydrated", "1"); } catch {}
            // 2) Bind directives only within island subtree
      try {
        if (typeof compileAll === "function") compileAll(el, ctx);
        if (typeof applyDirectivesTree === "function") applyDirectivesTree(el, ctx);
      } catch (e) {
        console.warn("[hydrateIslands] directive bind failed:", e);
      }

      // 3) Replay any queued events captured inside this island (if capture bootstrap is installed)
      try {
        const g = (typeof globalThis !== "undefined") ? globalThis : window;
        const RNR = g && g.__RNR;
        if (RNR) {
          // Prefer island-id scoped replay when available
          if (spec && spec.id != null && typeof RNR.replayForIsland === "function") {
            RNR.replayForIsland(String(spec.id));
          } else if (spec && spec.selector && typeof RNR.replayForRoot === "function") {
            RNR.replayForRoot(String(spec.selector));
          }
        }
      } catch (_) {}

      try { el.setAttribute("data-rnr-hydrated", "1"); } catch {}

    };

    jobs.push(new Promise((resolve) => {
      schedule(mode, el, () => Promise.resolve(run()).finally(resolve));
    }));
  }

  await Promise.all(jobs);

  // Optional: caller can force full-root directive binding
  if (opts.hydrateRoot) {
    try {
      if (typeof compileAll === "function") compileAll(root, ctx);
      if (typeof applyDirectivesTree === "function") applyDirectivesTree(root, ctx);
    } catch (e) {
      console.warn("[hydrateIslands] hydrateRoot failed:", e);
    }
  }

  return true;
}






function _scheduleIslandHydration(policy, el, run) {
  const p = String(policy || "immediate").toLowerCase();

  // visible -> IntersectionObserver
  if (p === "visible" && typeof IntersectionObserver !== "undefined") {
    return new Promise((resolve, reject) => {
      try {
        const io = new IntersectionObserver((entries) => {
          for (const ent of entries) {
            if (ent && ent.isIntersecting) {
              io.disconnect();
              Promise.resolve(run()).then(resolve, reject);
              break;
            }
          }
        }, { rootMargin: "100px" });

        io.observe(el);
      } catch (e) {
        Promise.resolve(run()).then(resolve, reject);
      }
    });
  }

  // idle -> requestIdleCallback
  if (p === "idle") {
    return new Promise((resolve, reject) => {
      const ric = (typeof requestIdleCallback === "function") ? requestIdleCallback : null;
      if (ric) {
        ric(() => Promise.resolve(run()).then(resolve, reject), { timeout: 2000 });
      } else {
        setTimeout(() => Promise.resolve(run()).then(resolve, reject), 1);
      }
    });
  }

  // immediate (default)
  return Promise.resolve().then(run);
}


export async function runPageClientController({
  root,
  ctx,
  router,
  Reactive,
} = {}) {
  const g = typeof globalThis !== "undefined" ? globalThis : window;
  const liveCtx = ctx || g.__RAW_STATE__ || {};
  const rn = getPageMeta(liveCtx) || {};

  const url = rn.client || rn.clientController || null;
  if (!url) return null;

  const reactiveFacade = Reactive || g.RawnodeReactive;

  const mod = await import(url);

  const mountFn =
    (mod && typeof mod.mount === "function" && mod.mount) ||
    (mod && typeof mod.default === "function" && mod.default) ||
    (mod && mod.default && typeof mod.default.mount === "function" && mod.default.mount) ||
    null;

  if (!mountFn) {
    console.warn(`[runPageClientController] No mount() export found in: ${url}`);
    return null;
  }

  const result = await mountFn({ root, ctx: liveCtx, router, Reactive: reactiveFacade });

  // If mount returns a cleanup function, use it.
  if (typeof result === "function") return result;

  const unmountFn =
    (mod && typeof mod.unmount === "function" && mod.unmount) ||
    (mod && mod.default && typeof mod.default.unmount === "function" && mod.default.unmount) ||
    null;

  if (unmountFn) {
    return async () => {
      await unmountFn({ root, ctx: liveCtx, router, Reactive: reactiveFacade });
    };
  }

  return null;
}

