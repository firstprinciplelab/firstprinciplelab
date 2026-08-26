"use strict";

/**
 * resources/assets/js/app.js
 * -----------------------------------------------------------------------------
 * RawNode Reactive app entry (SPA / SDSPA / Hybrid)
 *
 * Production notes:
 * - Remove any ":contentReference[oaicite:...]" artifacts (they break JS parsing).
 * - Prefer server-injected runtime config (mode/buildId/dev flag).
 */

import DocsCode from "./components/DocsCode.js";
import "./docs-page.js";
import "./docs-theme-bridge.js";

// Define web component once
// if (!customElements.get("docs-page")) {
//   customElements.define("docs-page", DocsPage);
// }

// Define web component once
if (!customElements.get("docs-code")) {
  customElements.define("docs-code", DocsCode);
}

function refreshDocsCode(root = document) {
  const scope = root && root.nodeType ? root : document;

  const run = () => {
    try {
      if (typeof customElements.upgrade === "function") {
        customElements.upgrade(scope);
      }
    } catch {}

    const nodes = [];

    if (scope.nodeType === 1 && scope.matches && scope.matches("docs-code")) {
      nodes.push(scope);
    }

    if (scope.querySelectorAll) {
      scope.querySelectorAll("docs-code").forEach((node) => nodes.push(node));
    }

    for (const node of nodes) {
      try {
        if (typeof node.refresh === "function") {
          node.refresh();
        } else if (typeof node.render === "function") {
          node.render();
        }
      } catch (err) {
        console.warn("[RawNode DocsCode] refresh failed:", err);
      }
    }
  };

  if (typeof queueMicrotask === "function") {
    queueMicrotask(run);
  } else {
    setTimeout(run, 0);
  }
}

document.addEventListener("DOMContentLoaded", () => refreshDocsCode(document));
document.addEventListener("raw:updated", (event) => refreshDocsCode(event?.detail?.component || document));
document.addEventListener("raw:page", (event) => refreshDocsCode(event?.detail?.container || document));

globalThis.RawNodeDocsCode = {
  ...(globalThis.RawNodeDocsCode || {}),
  refresh: refreshDocsCode,
};

// ✅ Register routes BEFORE Router.resolve()
import "./routes/web.js";
import "./routes/api.js";
import "./routes/ws.js";

import { Router } from "./reactive/providers/RouteServiceProvider.js";
import { store } from "./reactive/core/Store.js";

/**
 * Runtime config
 * Server may inject any of:
 * - window.$raw = { mode, dev: { enabled }, build: { id, base } }
 * - window.__RAWNODE_BUILD_ID__ / window.__RAWNODE_BUILD_BASE__
 * - <meta name="rawnode-mode" content="sdspa|hybrid|spa">
 */
function initRuntime() {
  const g = globalThis;

  const metaMode = document.querySelector('meta[name="rawnode-mode"]')?.content?.trim();
  const mode = (g.$raw && g.$raw.mode) || g.__RAWNODE_MODE__ || metaMode || "sdspa";

  const buildId =
    g.__RAWNODE_BUILD_ID__ ||
    (g.$raw && g.$raw.build && g.$raw.build.id) ||
    document.documentElement?.dataset?.buildId ||
    "";

  const buildBase =
    g.__RAWNODE_BUILD_BASE__ ||
    (g.$raw && g.$raw.build && g.$raw.build.base) ||
    (buildId ? `/build/${buildId}` : "/build");

  const devEnabled = !!(g.$raw?.dev?.enabled || document.documentElement?.dataset?.dev === "1");

  // Normalize global $raw for downstream checks
  g.$raw = g.$raw || {};
  g.$raw.mode = mode;
  g.$raw.dev = g.$raw.dev || {};
  g.$raw.dev.enabled = devEnabled;
  g.$raw.build = g.$raw.build || {};
  if (buildId) g.$raw.build.id = buildId;
  g.$raw.build.base = buildBase;

  // Hybrid switch:
  // Provider uses client routes on SSR pages ONLY if __RAWNODE_CLIENT_ROUTES__ is true.
  const clientRoutes = mode === "spa" || mode === "hybrid";
  g.__RAWNODE_CLIENT_ROUTES__ = clientRoutes;

  // Tell ViewLoader where AOT view modules live (we’ll add AOT support there).
  g.__RAWNODE_VIEW_BASE__ = `${buildBase}/views`;

  return { mode, buildId, buildBase, devEnabled, clientRoutes };
}

const runtime = initRuntime();

// Enables reverse param transforms during Router.route(...)
Router.useStore(store);

// ----------------------------
// Named middleware registry
// ----------------------------
Router.defineMiddleware("auth", (req, res, next) => {
  const user = res.locals.user;
  if (!user) return next("/login");
  next();
});

Router.defineMiddleware("guest", (req, res, next) => {
  const user = res.locals.user;
  if (user) return next("/dashboard");
  next();
});

// ----------------------------
// Global middleware
// ----------------------------
Router.use((req, res, next) => {
  if (req.bindings) res.locals.bindings = req.bindings;
  if (req.models) res.locals.models = req.models;
  next();
});

Router.use((req, res, next) => {
  res.locals._navStartedAt = performance.now();
  next();
});

// ----------------------------
// Param/model binding
// ----------------------------
store.param(
  "doc",
  async (slug) => {
    const r = await fetch(`/api/docs/${encodeURIComponent(slug)}`);
    if (!r.ok) return null;
    return await r.json();
  },
  {
    where: /^[a-z0-9-]+$/i,
    key: (doc) => doc?.slug,
    alias: ["slug"],
    ttlMs: 60_000,
    cache: "models",
  }
);

Router.model(
  "slug",
  async (rawSlug, req, res) => {
    const doc = await store.resolveParam("doc", rawSlug, { req, res });
    if (!doc) return false;
    res.locals.doc = doc;
    return doc;
  },
  {
    as: "doc",
    into: "both",
    serialize: (doc) => doc?.slug,
  }
);

// ----------------------------
// Routes (mix and match styles)
// ----------------------------
Router.view("/", "home", () => ({ now: Date.now() })).name("home");

Router.get(
  "/dashboard",
  "auth",
  async (req, res) => {
    return res.render("dashboard", { user: res.locals.user });
  },
  { title: "Dashboard" }
).name("dashboard");

Router.get("/docs/:slug", async (req, res) => {
  return res.render("docs/show", { doc: res.locals.doc });
})
  .name("docs.show")
  .where({ slug: /^[a-z0-9-]+$/i });

Router.get("/chat", async (req, res) => {
  const chatConn = { close() {} };

  await res.render("chat/index", {});

  // IMPORTANT: return cleanup so it gets called on next navigation
  return () => chatConn.close();
}).name("chat");

Router.prefix("/admin")
  .middleware("auth")
  .name("admin.")
  .group(() => {
    Router.get("/", async (req, res) => res.render("admin/index", {})).name("index");
    Router.get("/users", async (req, res) => res.render("admin/users/index", {})).name("users.index");
  });

// ----------------------------
// Boot router
// ----------------------------
(async () => {
  try {
    await Router.resolve();
  } catch (err) {
    console.error("[RawNode] Router.resolve failed:", err);
    // Hard fallback: full reload keeps prod usable
    try { window.location.reload(); } catch {}
    return;
  }

  // Only load the Dev HUD in dev.
  // (devDashboard expects offlineQueue.info(), so pass null unless you have a real queue)
  if (runtime.devEnabled) {
    const { mountDevDashboard } = await import("./reactive/core/devDashboard.js");

    const offlineQueue =
      store.offlineQueue && typeof store.offlineQueue.info === "function" ? store.offlineQueue : null;

    mountDevDashboard({
      cache: store.cache?.app || null,
      offlineQueue,
      router: Router,
    });
  }
})();
