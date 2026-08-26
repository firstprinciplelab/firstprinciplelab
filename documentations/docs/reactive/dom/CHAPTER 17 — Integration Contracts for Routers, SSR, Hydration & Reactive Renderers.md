# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 17 — Integration Contracts for Routers, SSR, Hydration & Reactive Renderers**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

`rawnodelivedom` is intentionally **not** a router, compiler, reactive runtime, hydration engine, or server adapter.

Instead, it is the **DOM reconciliation contract** those systems can build on:

```js
const finalRoot = rawnodelivedom(currentDomRoot, nextDomOrHtml, options);
```

This chapter explains how higher-level RawNode Reactive systems should integrate with `dom.js` **without inventing new public APIs**.

You will learn:

* how routers should hand HTML into `rawnodelivedom`
* how SSR/hydration-style flows should protect state
* how reactive renderers should avoid over-morphing
* how widget systems should use static islands
* how lifecycle hooks should be used as framework integration points

---

# **2. The Core Integration Contract**

Every integration should treat `rawnodelivedom` as a pure-ish reconciliation boundary:

```text
Current live DOM root
        +
Target DOM / trusted HTML
        +
Morph options + hooks
        |
        v
Mutated live DOM root
```

In code:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let outlet = document.getElementById("outlet");

outlet = morph(outlet, nextOutletHtml, {
  preserveFocus: true,
  preserveActiveValue: true,
  preserveScroll: false,
});
```

## **2.1 Inputs**

| Input          | Meaning                                                     |
| -------------- | ----------------------------------------------------------- |
| `fromNode`     | The live DOM root currently mounted in the browser.         |
| `toNodeOrHtml` | The target DOM node or trusted HTML string to morph toward. |
| `options`      | Behavior flags and lifecycle hooks.                         |

## **2.2 Output**

| Output | Meaning                                                                            |
| ------ | ---------------------------------------------------------------------------------- |
| `Node` | The final root after reconciliation. It may be the original root or a replacement. |

> Tip
> Framework-level code should always retain the return value when root replacement is possible:
>
> ```js
> outlet = morph(outlet, nextHtml);
> ```

---

# **3. Router Integration Contract**

A router should not ask `dom.js` to understand routes.

Instead, the router should:

1. Resolve a URL.
2. Fetch or generate target HTML.
3. Extract the morphable outlet.
4. Call `rawnodelivedom`.
5. Update history / scroll / title at the router layer.

## **3.1 Router-owned responsibilities**

The router owns:

* URL matching
* route guards
* redirects
* history state
* network requests
* aborting stale navigations
* document title updates
* fallback navigation
* window scroll restoration

`rawnodelivedom` owns:

* DOM reconciliation inside the selected outlet
* keyed reuse/moves
* form-state preservation
* lifecycle hook dispatch
* static island skipping

---

## **3.2 Minimal router adapter pattern**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

export function createMorphOutletAdapter(outletSelector = "#outlet") {
  let outlet = document.querySelector(outletSelector);

  if (!outlet) {
    throw new Error(`Morph outlet not found: ${outletSelector}`);
  }

  return {
    get root() {
      return outlet;
    },

    morphTo(nextOutletHtml, options = {}) {
      outlet = morph(outlet, nextOutletHtml, {
        preserveFocus: true,
        preserveActiveValue: true,
        ...options,
      });

      return outlet;
    },
  };
}
```

Usage:

```js
const outlet = createMorphOutletAdapter("#outlet");

async function navigate(url) {
  const html = await fetch(url).then((r) => r.text());
  const doc = new DOMParser().parseFromString(html, "text/html");
  const nextOutlet = doc.querySelector("#outlet");

  if (!nextOutlet) {
    location.href = url;
    return;
  }

  outlet.morphTo(nextOutlet.outerHTML);
  history.pushState({}, "", url);
}
```

## **3.3 Router gotchas**

* Keep the outlet root stable across pages.
* Always extract a **single-root** target.
* Never morph untrusted remote HTML without sanitization.
* Use `data-key` in route-rendered lists.
* Put global UI like modals/toasts outside the page outlet when possible.

---

# **4. SSR / Hydration Integration Contract**

For SSR-like usage, `rawnodelivedom` should be treated as the **markup reconciliation step**, not the full hydration engine.

A typical flow:

```text
Server renders HTML
        |
Browser receives HTML
        |
Client computes / fetches updated target HTML
        |
rawnodelivedom patches existing DOM
        |
App hydrates only newly inserted nodes
```

## **4.1 Hydration hook pattern**

`dom.js` does not provide directive hydration. Use hooks to connect your framework layer.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

function hydrateElement(el) {
  // External app/framework responsibility:
  // - attach listeners
  // - process directives
  // - initialize widgets
}

function cleanupElement(el) {
  // External app/framework responsibility:
  // - disconnect observers
  // - stop effects
  // - destroy widgets
}

morph(document.getElementById("outlet"), nextHtml, {
  onNodeAdded(node) {
    if (node.nodeType === 1) {
      hydrateElement(node);
    }
  },

  onNodeDiscarded(node) {
    if (node.nodeType === 1) {
      cleanupElement(node);
    }
  },
});
```

## **4.2 Hydration best practices**

* Hydrate only inserted nodes.
* Do not re-hydrate reused keyed nodes unless your framework requires it.
* Use `data-rn-nomorph` for externally mounted islands.
* Use stable keys so SSR-rendered list items can be reused instead of recreated.

> Note
> `onNodeAdded` is the correct hook for newly inserted DOM. Reused nodes do not become “added” again, which avoids unnecessary reinitialization.

---

# **5. Reactive Renderer Integration Contract**

A reactive renderer should treat `rawnodelivedom` as the **commit phase**.

The renderer computes target markup from state, then commits it to the live DOM.

```text
State changes
    |
Renderer produces target HTML / Node
    |
rawnodelivedom commits patch
```

## **5.1 Minimal reactive render loop**

This example uses a tiny local signal stub so the pattern is copy/paste runnable without depending on another module.

```html
<div id="counter">
  <button data-key="dec">-</button>
  <span data-key="value">0</span>
  <button data-key="inc">+</button>
</div>

<script type="module">
  import morph from "/resources/assets/js/reactive/libs/dom.js";

  function createSignal(initial) {
    let value = initial;
    const subs = new Set();

    return [
      () => value,
      (next) => {
        value = typeof next === "function" ? next(value) : next;
        subs.forEach((fn) => fn());
      },
      (fn) => {
        subs.add(fn);
        return () => subs.delete(fn);
      },
    ];
  }

  const [count, setCount, subscribe] = createSignal(0);
  let root = document.getElementById("counter");

  function render() {
    return `
      <div id="counter">
        <button data-key="dec">-</button>
        <span data-key="value">${count()}</span>
        <button data-key="inc">+</button>
      </div>
    `;
  }

  function commit() {
    root = morph(root, render());
  }

  root.addEventListener("click", (event) => {
    if (event.target.matches('[data-key="inc"]')) setCount((n) => n + 1);
    if (event.target.matches('[data-key="dec"]')) setCount((n) => n - 1);
  });

  subscribe(commit);
</script>
```

## **5.2 Reactive renderer best practices**

* Use stable keys for controls and list items.
* Prefer event delegation on stable roots.
* Avoid morphing more often than necessary.
* Batch multiple state changes before morphing when your reactive layer supports it.
* Keep generated target HTML trusted or sanitized.

---

# **6. Component Integration Contract**

A component layer should treat `rawnodelivedom` as a **DOM patcher**, not as a component lifecycle engine.

The component layer owns:

* component creation
* props/state
* cleanup
* effects
* subscriptions
* child component boundaries

`rawnodelivedom` owns:

* reconciling the actual DOM nodes

## **6.1 Component boundary pattern**

Use a stable component root:

```html
<section id="profile-card" data-component="ProfileCard">
  <!-- component content -->
</section>
```

Patch that root with stable markup:

```js
let root = document.getElementById("profile-card");

function updateProfileCard(profile) {
  root = morph(root, `
    <section id="profile-card" data-component="ProfileCard">
      <h2>${escapeHtml(profile.name)}</h2>
      <p>${escapeHtml(profile.bio)}</p>
    </section>
  `);
}
```

Minimal escaping helper:

```js
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
```

> Warning
> Escaping dynamic text is application responsibility. `dom.js` does not sanitize.

---

# **7. Widget / Island Integration Contract**

Widgets managed by third-party code should usually **not** be morphed.

Examples:

* maps
* editors
* charts
* payment widgets
* video embeds
* canvas/WebGL roots

## **7.1 Static island pattern**

Target markup:

```html
<div id="chart-root" data-rn-nomorph></div>
```

Morph call:

```js
morph(outlet, nextHtml);
```

The default `staticAttr` is already:

```js
"data-rn-nomorph"
```

## **7.2 Custom island predicate**

```js
morph(outlet, nextHtml, {
  ignore(el) {
    return el.matches?.("[data-widget-root], [data-third-party]");
  },
});
```

## **7.3 Widget cleanup pattern**

If widgets can be removed, use discard hooks:

```js
const widgetInstances = new WeakMap();

function mountWidget(el) {
  const instance = {
    destroy() {
      // widget cleanup here
    },
  };

  widgetInstances.set(el, instance);
}

morph(outlet, nextHtml, {
  onNodeAdded(node) {
    if (node.nodeType === 1 && node.matches("[data-widget-root]")) {
      mountWidget(node);
    }
  },

  onNodeDiscarded(node) {
    if (node.nodeType === 1) {
      const instance = widgetInstances.get(node);
      if (instance) {
        instance.destroy();
        widgetInstances.delete(node);
      }
    }
  },
});
```

> Tip
> If a widget should survive route changes, put it outside the outlet or mark it as `data-rn-nomorph`.

---

# **8. Storage / Persistence Integration Contract**

`dom.js` does not persist state.

If you integrate with storage, persistence should happen **outside** the morph call.

## **8.1 Persist before morph, restore after morph**

```js
function snapshotUiState(root) {
  return {
    activePanel: root.querySelector("[data-active-panel]")?.getAttribute("data-active-panel"),
  };
}

function restoreUiState(root, state) {
  if (!state.activePanel) return;

  const panel = root.querySelector(`[data-panel="${CSS.escape(state.activePanel)}"]`);
  if (panel) panel.hidden = false;
}

function morphWithState(root, nextHtml) {
  const state = snapshotUiState(root);

  const nextRoot = morph(root, nextHtml, {
    preserveFocus: true,
    preserveActiveValue: true,
  });

  restoreUiState(nextRoot, state);

  return nextRoot;
}
```

## **8.2 Prefer DOM keys over storage hacks**

If state belongs to a list item, stable keys are usually better than persistence workarounds:

```html
<li data-key="message:123">
  ...
</li>
```

Keys let `rawnodelivedom` preserve the existing node instance.

---

# **9. Error Boundary Integration Contract**

`rawnodelivedom` does not provide an error boundary abstraction. Your app should wrap morph calls.

```js
function safeMorph(root, nextHtml, options) {
  try {
    return morph(root, nextHtml, options);
  } catch (error) {
    console.error("[morph] failed", error);

    // App-level fallback.
    // Could render an error state, reload, or hard-navigate.
    return root;
  }
}
```

## **9.1 Navigation fallback**

```js
async function navigate(url) {
  try {
    const html = await fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    });

    const doc = new DOMParser().parseFromString(html, "text/html");
    const nextOutlet = doc.querySelector("#outlet");

    if (!nextOutlet) throw new Error("Missing #outlet");

    outlet = morph(outlet, nextOutlet.outerHTML);
    history.pushState({}, "", url);
  } catch (error) {
    console.warn("[navigation] falling back to hard load", error);
    location.href = url;
  }
}
```

---

# **10. Recommended Integration Rules**

## **10.1 Keep ownership clear**

Use one owner per DOM region.

| Region type        | Recommended owner                                |
| ------------------ | ------------------------------------------------ |
| Page outlet        | Router / page renderer                           |
| Component root     | Component layer                                  |
| Third-party widget | Widget library                                   |
| Modal/toast root   | Global UI layer                                  |
| Form input value   | App state or browser live state, but be explicit |

---

## **10.2 Keep the morph root stable**

Good:

```html
<main id="outlet">
  ...
</main>
```

Avoid:

```html
<!-- render 1 -->
<main id="outlet">...</main>

<!-- render 2 -->
<section id="outlet">...</section>
```

Root tag flips increase replacement risk and reduce lifecycle predictability.

---

## **10.3 Use explicit keys for identity**

Good:

```html
<article data-key="post:123">
  ...
</article>
```

Avoid:

```html
<article data-key="0">
  ...
</article>
```

Index-like keys break when items reorder.

---

## **10.4 Treat target HTML as trusted**

Do not integrate like this with raw user content:

```js
morph(outlet, userProvidedHtml); // unsafe
```

Do this instead:

```js
const trustedHtml = renderTrustedTemplate(sanitizedData);
morph(outlet, trustedHtml);
```

---

# **11. Summary**

`rawnodelivedom` integrates best when higher-level systems treat it as a **commit primitive**:

* routers resolve and fetch
* renderers produce target markup
* components own state and cleanup
* widget systems define islands
* security layers sanitize before morphing
* `dom.js` performs the final real-DOM reconciliation

That separation keeps the module small, predictable, and extremely useful across RawNode Reactive’s opinionated and unopinionated modes.

---

Reply: “Begin Chapter 18” to continue.
