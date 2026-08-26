# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 7 — Recipes (Real‑World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Is**

This chapter is a **cookbook**: practical patterns for using `rawnodelivedom()` in real applications.

`rawnodelivedom` is **not** a router, not a fetch client, and not a component system — but it’s an extremely strong primitive for:

* SPA/SDSPA page updates
* SSR → client reconciliation
* keyed list stability
* widget “islands” that should never be touched
* robust lifecycle instrumentation and cleanup

Every recipe below includes:

* **Scenario**
* **Code**
* **Explanation**
* **Gotchas + Best practices**

---

# **2. Recipe Index**

|  # | Recipe                                                              | Best for                                            |
| -: | ------------------------------------------------------------------- | --------------------------------------------------- |
|  1 | Morph a server-rendered fragment into an `outlet`                   | “Just update this part of the page”                 |
|  2 | SPA navigation (link interception + history)                        | Single-page UX with server HTML                     |
|  3 | SDSPA fallback (network or parsing failure → full reload)           | Resilience without complex routing                  |
|  4 | Route guards (unsaved changes) + modal pinning                      | Prevent accidental navigation + preserve UI islands |
|  5 | Transitions (container fade + optional leave-layer)                 | Smooth UI updates without a VDOM                    |
|  6 | Prefetching next navigation (hover/touchstart cache)                | Faster perceived navigation                         |
|  7 | Scroll restoration (window + scroll containers)                     | “Back” feels right; no scroll jumps                 |
|  8 | Hydration / isomorphic behavior (SSR → morph → hydrate added nodes) | SSR-first apps that stay interactive                |
|  9 | Error handling + sanitization strategy (safe-ish morph pipeline)    | Hardening + predictable fallbacks                   |

---

# **3. Recipe 1 — Morph a Server Fragment into an `outlet`**

## **Scenario**

You have an `outlet` element on the page and you receive **HTML** for that outlet from the server (full page or fragment). You want to patch the outlet in-place.

## **Code**

```html
<div id="outlet">
  <h1>Old content</h1>
</div>

<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";

  const outlet = document.getElementById("outlet");

  async function updateOutlet() {
    // In real apps this might be fetch("/fragment").
    const html = `
      <div id="outlet">
        <h1>New content</h1>
        <p>Patched in place.</p>
      </div>
    `;

    morph(outlet, html);
  }

  updateOutlet();
</script>
```

## **Explanation**

* `morph(outlet, html)` parses the string using `rawnodelivedom.toElement()`.
* It mutates the existing outlet subtree to match the new markup.
* Because the target markup includes the same root tag (`div`) and the tag matches, the outlet root is typically reused.

## **Gotchas + best practices**

* **Single-root rule:** if `html` has multiple top-level nodes, only the first is used. Wrap fragments in one root element.
* **Preserve identity when you care:** if you might replace the root (tag/type mismatch), reassign:

  ```js
  // only necessary if the root could change
  outlet = morph(outlet, html);
  ```
* **Use keys for lists:** add `data-key` for stable DOM reuse inside the outlet.

---

# **4. Recipe 2 — SPA Navigation (Link Interception + History + Morph)**

## **Scenario**

You want “SPA feel” navigation where clicking internal links fetches HTML and morphs an `outlet`, while updating `history`.

## **Code (copy/paste runnable)**

```html
<nav>
  <a href="/page-a" data-spa>Page A</a>
  <a href="/page-b" data-spa>Page B</a>
</nav>

<main id="outlet">
  <h1>Initial</h1>
</main>

<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";

  const outlet = document.getElementById("outlet");

  function isSameOrigin(url) {
    return url.origin === location.origin;
  }

  function shouldHandleLink(a) {
    if (!a || !a.href) return false;
    const url = new URL(a.href, location.href);

    // Only intercept left-click, same-origin, no downloads, no target="_blank", etc.
    if (!isSameOrigin(url)) return false;
    if (a.hasAttribute("download")) return false;
    if (a.target && a.target !== "_self") return false;
    return a.hasAttribute("data-spa"); // opt-in
  }

  async function fetchHtml(url, { signal } = {}) {
    const res = await fetch(url, {
      method: "GET",
      headers: { "X-Requested-With": "rawnode-spa" },
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  }

  function extractOutletHtml(fullHtml) {
    // Parse a full document and extract <main id="outlet">...</main>
    const doc = new DOMParser().parseFromString(fullHtml, "text/html");
    const nextOutlet = doc.querySelector("#outlet");
    if (!nextOutlet) throw new Error("No #outlet found in HTML");
    return nextOutlet.outerHTML;
  }

  let navAbort = null;

  async function navigate(url, { replace = false } = {}) {
    // Cancel any in-flight navigation
    if (navAbort) navAbort.abort();
    navAbort = new AbortController();

    const html = await fetchHtml(url, { signal: navAbort.signal });
    const outletHtml = extractOutletHtml(html);

    morph(outlet, outletHtml, {
      // “SPA-friendly” defaults (these are already defaults, but explicit is nice)
      preserveFocus: true,
      preserveActiveValue: true,
      diffClass: true,
      diffStyle: false,
    });

    if (replace) history.replaceState({}, "", url);
    else history.pushState({}, "", url);

    // Optional: update document title if present
    const doc = new DOMParser().parseFromString(html, "text/html");
    const nextTitle = doc.querySelector("title")?.textContent;
    if (nextTitle) document.title = nextTitle;
  }

  // Link interception
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest && e.target.closest("a");
    if (!shouldHandleLink(a)) return;

    // Ignore modified clicks (open in new tab, etc.)
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    e.preventDefault();
    navigate(a.href).catch((err) => {
      console.error("[spa] navigation failed:", err);
      // Fallback could go here (see Recipe 3)
      location.href = a.href;
    });
  });

  // Back/forward
  window.addEventListener("popstate", () => {
    navigate(location.href, { replace: true }).catch((err) => {
      console.error("[spa] popstate failed:", err);
      location.reload();
    });
  });
</script>
```

## **Explanation**

* You fetch the next page’s HTML.
* You extract only the `#outlet` markup from the HTML string.
* You morph the existing outlet to match the new outlet markup.
* You update history.

## **Gotchas + best practices**

* **Treat target DOM as disposable:** this recipe passes strings, which is safest (no accidental node reuse problems).
* **Abort in-flight navigations:** prevents “late response wins” bugs.
* **Keep the outlet stable:** avoid changing the outlet root tag across pages.
* **Use `data-key` in lists:** it massively improves reordering/perf and preserves listeners on reused nodes.

---

# **5. Recipe 3 — SDSPA Fallback (Hybrid SPA → Full Reload on Failure)**

## **Scenario**

You want SPA navigation *when it works*, but if anything fails (network issues, missing outlet, server error), you fall back to a normal full navigation.

This is SDSPA in practice: **Soft-Driven SPA**.

## **Code**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

async function sdspaNavigate(href) {
  try {
    const res = await fetch(href, { headers: { "X-Requested-With": "rawnode-spa" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const html = await res.text();

    const doc = new DOMParser().parseFromString(html, "text/html");
    const nextOutlet = doc.querySelector("#outlet");
    if (!nextOutlet) throw new Error("No #outlet in response");

    morph(document.getElementById("outlet"), nextOutlet.outerHTML);
    history.pushState({}, "", href);
  } catch (err) {
    // SDSPA fallback: give up and do a full navigation
    console.warn("[sdspa] fallback to hard navigation:", err);
    location.href = href;
  }
}
```

## **Explanation**

* SDSPA is not a special mode in `rawnodelivedom`.
* It’s a **policy**: attempt morph-based navigation, and if anything breaks, do a normal navigation.

## **Gotchas + best practices**

* **Fallback should be immediate** (don’t keep the app in a half-morphed state).
* **Treat “missing outlet” as fatal**: it usually means you fetched an unexpected layout.
* **Log failures in dev**: you want to catch broken responses quickly.

---

# **6. Recipe 4 — Route Guards (Unsaved Changes) + Modal Pinning**

## **Scenario**

You want to prevent navigation if there are unsaved changes, and you also want certain UI (like a modal) to survive morphs.

`rawnodelivedom` doesn’t implement routing, but it can help with:

* **guarding**: decide whether to morph at all
* **pinning**: keep a subtree stable using static islands or veto discards

## **Code: guard before morph**

```js
function hasUnsavedChanges() {
  // Simple convention: any element with [data-rn-dirty="1"] blocks nav
  return document.querySelector('[data-rn-dirty="1"]') != null;
}

async function guardedNavigate(href) {
  if (hasUnsavedChanges()) {
    // Your UI decides what to do here: show a confirm modal, etc.
    console.warn("[guard] blocked navigation due to unsaved changes");
    return;
  }

  // proceed with your fetch + morph
  await sdspaNavigate(href);
}
```

## **Code: pin a modal (static island)**

In your target HTML, mark the modal container:

```html
<div id="global-modal-root" data-rn-nomorph></div>
```

And ensure your live modal DOM exists inside it. Morph will avoid touching it.

## **Advanced pinning (veto discards)**

If you absolutely must prevent a node from being removed:

```js
morph(outlet, nextHtml, {
  onBeforeNodeDiscarded(node) {
    // Keep nodes marked "pinned"
    if (node.nodeType === 1 && node.hasAttribute("data-rn-pin")) {
      return false; // cancel removal
    }
  }
});
```

## **Explanation**

* Guards are app-level policy. You decide whether to call `morph`.
* Pinning is best done with `data-rn-nomorph` (static island).
* Veto discards are possible, but they can cause the DOM to diverge from the target.

## **Gotchas + best practices**

* **Prefer static islands over veto discards.** Islands keep ownership clean and predictable.
* **If you veto discards, you are choosing divergence.** Do it intentionally and document it in your app.
* **For modals:** consider placing the modal root *outside* the outlet entirely (e.g., as a sibling of the outlet). Then it never competes with page morphs.

---

# **7. Recipe 5 — Transitions (Fade the Page, Then Morph)**

## **Scenario**

You want smooth transitions between page states while still using morphing.

There are two levels:

1. **Simple, robust:** fade the entire outlet, morph, fade back in.
2. **Advanced:** animate removed nodes by moving them into a “leave layer” before discard.

---

## **7.1 Simple container fade (recommended)**

### Code

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

async function fadeMorph(outlet, nextHtml) {
  // Fade out
  const outAnim = outlet.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 120, easing: "ease-out", fill: "forwards" }
  );

  try { await outAnim.finished; } catch {}

  // Morph while hidden
  morph(outlet, nextHtml);

  // Fade in
  outlet.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 160, easing: "ease-out", fill: "forwards" }
  );
}
```

### Explanation

* Because morphing is synchronous, fading out first makes the patch visually seamless.
* This avoids fighting with immediate removals inside morph.

### Gotchas + best practices

* **Keep animations short.** Long transitions can make the app feel laggy.
* If the outlet might be replaced, assign:

  ```js
  outlet = morph(outlet, nextHtml);
  ```

---

## **7.2 Advanced: animate removals via a “leave layer”**

This pattern uses `onBeforeNodeDiscarded` to move nodes out of the outlet **before** the library removes them.

### Code

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

const leaveLayer = document.createElement("div");
leaveLayer.style.position = "fixed";
leaveLayer.style.inset = "0";
leaveLayer.style.pointerEvents = "none";
document.body.appendChild(leaveLayer);

function animateAndRemove(node) {
  // Simple fade out; you can do more complex transforms
  const a = node.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 140, easing: "ease-out", fill: "forwards" }
  );
  a.finished.finally(() => {
    try { node.remove(); } catch {}
  });
}

function morphWithLeaveAnimations(outlet, nextHtml) {
  morph(outlet, nextHtml, {
    onBeforeNodeDiscarded(node) {
      if (node.nodeType !== 1) return;

      // Only animate elements explicitly marked
      if (!node.hasAttribute("data-rn-animate-leave")) return;

      // Move it out NOW (detach from its parent)
      try {
        const rect = node.getBoundingClientRect();
        node.style.position = "fixed";
        node.style.left = rect.left + "px";
        node.style.top = rect.top + "px";
        node.style.width = rect.width + "px";
        node.style.height = rect.height + "px";
        leaveLayer.appendChild(node);
      } catch {}

      animateAndRemove(node);

      // Tell morph: "don't remove it" (we already moved it out)
      return false;
    }
  });
}
```

### Explanation

* The library calls `onBeforeNodeDiscarded(node)` before `removeChild`.
* You move the node out of the subtree and animate it elsewhere.
* You return `false` so the library doesn’t try to remove it again.

### Gotchas + best practices

* **This is advanced.** It’s easy to overuse and create confusing DOM states.
* **Move + return false must be paired.** If you move but don’t return false, the library may attempt a second removal.
* **Only animate explicitly marked nodes** (`data-rn-animate-leave`) to avoid performance disasters.
* This technique works best for “toast-like” UI or list items, not entire pages.

---

# **8. Recipe 6 — Prefetching Next Navigation (Hover/Tap Cache)**

## **Scenario**

You want faster navigation by fetching the next page’s HTML before the user clicks.

## **Code**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

const cache = new Map(); // href -> html string

async function prefetch(href) {
  if (cache.has(href)) return;
  try {
    const res = await fetch(href, { headers: { "X-Requested-With": "rawnode-spa" } });
    if (!res.ok) return;
    cache.set(href, await res.text());
  } catch {}
}

function extractOutletHtml(fullHtml) {
  const doc = new DOMParser().parseFromString(fullHtml, "text/html");
  const nextOutlet = doc.querySelector("#outlet");
  if (!nextOutlet) throw new Error("No #outlet found");
  return nextOutlet.outerHTML;
}

async function navigateWithCache(href) {
  let html = cache.get(href);
  if (!html) {
    const res = await fetch(href, { headers: { "X-Requested-With": "rawnode-spa" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    html = await res.text();
  }

  const outletHtml = extractOutletHtml(html);
  morph(document.getElementById("outlet"), outletHtml);
  history.pushState({}, "", href);
}

// Example wiring:
document.addEventListener("pointerenter", (e) => {
  const a = e.target?.closest?.("a[data-spa]");
  if (a) prefetch(a.href);
}, true);

document.addEventListener("touchstart", (e) => {
  const a = e.target?.closest?.("a[data-spa]");
  if (a) prefetch(a.href);
}, { passive: true });

document.addEventListener("click", (e) => {
  const a = e.target?.closest?.("a[data-spa]");
  if (!a) return;
  e.preventDefault();
  navigateWithCache(a.href).catch(() => (location.href = a.href));
});
```

## **Explanation**

* Prefetch on intent signals (`pointerenter`, `touchstart`).
* Cache HTML response by URL.
* On click, use cached HTML if available, then morph.

## **Gotchas + best practices**

* **Cache invalidation matters.** In real apps, consider caching only for a short time, or use ETags.
* **Don’t prefetch everything.** Only prefetch same-origin links and only when the user shows intent.
* **Respect data limits** if your app targets mobile users (you can gate prefetch behind a user preference).

---

# **9. Recipe 7 — Scroll Restoration (Window + Scroll Containers)**

## **Scenario**

You want:

* Back/forward navigation to restore **window scroll position**, and
* internal scroll containers (sidebars, feeds) to preserve scroll across morphs.

`rawnodelivedom` can preserve element scroll positions via `preserveScroll: true`.
It does not manage `window.scrollY` automatically (that’s app policy).

---

## **9.1 Preserve scroll containers (built-in)**

### Code

```js
morph(outlet, nextHtml, {
  preserveScroll: true
});
```

Mark important containers to be captured even at scrollTop/scrollLeft 0:

```html
<aside class="sidebar" data-rn-preserve-scroll></aside>
```

### Explanation

* When `preserveScroll` is true, the morph snapshots scroll positions in the **from** tree and restores them after the morph (best effort).

### Gotchas + best practices

* Only containers inside the morphed subtree are handled.
* If a container is replaced (new node instance), its scroll position cannot be restored onto the new instance.

---

## **9.2 Window scroll restoration (history-based)**

### Code

```js
function saveScrollToHistory() {
  const st = { x: window.scrollX, y: window.scrollY };
  history.replaceState({ ...(history.state || {}), scroll: st }, "");
}

function restoreScrollFromHistory() {
  const st = history.state && history.state.scroll;
  if (!st) return;
  window.scrollTo(st.x || 0, st.y || 0);
}

// Call before pushing a new state:
saveScrollToHistory();
history.pushState({ scroll: { x: 0, y: 0 } }, "", nextUrl);

// On popstate:
window.addEventListener("popstate", () => {
  // after you morph the outlet…
  restoreScrollFromHistory();
});
```

### Explanation

* Store scroll in `history.state`.
* Restore after the morph completes.

### Gotchas + best practices

* Restore scroll **after** morphing, not before.
* If you’re also using `preserveScroll`, decide which one wins:

  * `preserveScroll` is for **element containers**
  * history state is for **window scroll**

---

# **10. Recipe 8 — Hydration / Isomorphic Behavior (SSR → Morph → Hydrate Added Nodes)**

## **Scenario**

You server-render HTML (SSR). On the client, you want to:

1. Patch the DOM to match current client state (or a refreshed SSR response), then
2. Run “hydration-like” initialization for newly added nodes (directives, event wiring, widgets).

`rawnodelivedom` does step (1). Hooks enable step (2).

## **Code**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

// External dependency (your app/framework layer):
// This function is NOT provided by dom.js. It's your integration point.
function hydrateNode(node) {
  // Example stub:
  // - attach event listeners
  // - run directive processing
  // - mount micro-widgets
}

function hydrateSubtreeOnAdd(root, nextHtml) {
  morph(root, nextHtml, {
    // When nodes are inserted, initialize them
    onNodeAdded(node) {
      // Only hydrate Elements (nodeType 1)
      if (node.nodeType === 1) hydrateNode(node);
    },

    // Optional: when nodes are discarded, unmount/cleanup external resources
    onNodeDiscarded(node) {
      // Example stub:
      // unmountNode(node)
    }
  });
}
```

## **Explanation**

* `onNodeAdded(node)` fires for inserted nodes (and the implementation walks descendants too).
* This is the correct place to run your “hydration” logic for new DOM.

## **Gotchas + best practices**

* **Keyed reuse reduces hydration work.** If nodes are reused, they won’t be “added,” so you won’t re-hydrate them unnecessarily.
* **Static islands are hydration boundaries.** Use `data-rn-nomorph` to prevent reprocessing third-party roots.
* Keep `hydrateNode()` fast; it can run for many nodes.

---

# **11. Recipe 9 — Error Handling + Sanitization Strategy (Defensive Morph Pipeline)**

## **Scenario**

You’re morphing HTML fetched from the server. You want:

* predictable fallbacks if parsing/extraction fails
* a basic “deny list” policy for nodes you never want inserted

`rawnodelivedom` does **not** sanitize HTML — you must implement policy in your app.

## **Code: block certain nodes at insertion time**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function isDisallowed(node) {
  if (!node || node.nodeType !== 1) return false;
  const tag = node.tagName;
  return tag === "SCRIPT" || tag === "IFRAME" || tag === "OBJECT" || tag === "EMBED";
}

function safeMorph(outlet, nextHtml) {
  try {
    morph(outlet, nextHtml, {
      onBeforeNodeAdded(node) {
        // Prevent insertion of disallowed nodes
        if (isDisallowed(node)) return false;
      }
    });
  } catch (err) {
    console.error("[morph] failed:", err);
    // Your fallback policy:
    // - hard reload
    // - show an error screen
    location.reload();
  }
}
```

## **Explanation**

* `onBeforeNodeAdded(node)` is the only hook that can **block insertion** at the last moment.
* This is still not a complete security solution, because HTML may already be parsed into DOM before this hook runs (when using string targets). Consider sanitizing strings **before parsing** when dealing with untrusted HTML.

## **Gotchas + best practices**

* **Prefer trusted HTML sources.** In most SSR/SPA apps, HTML comes from your own server — treat it as trusted.
* **Use allow-list sanitizers for untrusted HTML.** If the content is user-generated, sanitize before calling `morph`.
* **Fail loudly in dev, fail safely in prod.** In production, fallback to full reload is often better than leaving a partially updated UI.

---

# **12. Summary**

These recipes show the “real power” of `rawnodelivedom`:

* it’s small, but it composes into SPA/SDSPA navigation systems
* it supports stable UX: keys, focus protection, optional scroll preservation
* it supports architecture: static islands and lifecycle hooks as ownership boundaries
* it supports hardening: insertion veto, discard hooks for cleanup, safe fallbacks

---

Reply: “Begin Chapter 8” to continue.
