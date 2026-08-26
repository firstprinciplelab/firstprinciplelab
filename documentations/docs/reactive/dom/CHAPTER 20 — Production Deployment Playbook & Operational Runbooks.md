# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 20 — Production Deployment Playbook & Operational Runbooks**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the **production operations guide** for using `rawnodelivedom` in real applications.

It answers the questions teams face after integration:

* How should morphing be deployed safely?
* What should be tested before release?
* What runtime checks should exist?
* What should you log?
* What should you do when morphing breaks a page?
* How do you recover from bad HTML, bad keys, bad hooks, or unsafe input?

`rawnodelivedom` is a low-level DOM primitive. Production reliability comes from wrapping it in predictable application policy.

---

# **2. The Production Rule**

The most reliable production pattern is:

```text
trusted target markup
        +
stable morph root
        +
stable keys
        +
cheap hooks
        +
clear fallback
        =
production-safe morphing
```

In code:

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

let outlet = document.getElementById("outlet");

function commitOutlet(nextOutletHtml) {
  outlet = morph(outlet, nextOutletHtml, {
    preserveFocus: true,
    preserveActiveValue: true,
    preserveScroll: false,
    diffClass: true,
    diffStyle: false,
  });

  return outlet;
}
```

This keeps the integration simple and predictable.

---

# **3. Recommended Production Wrapper**

Instead of calling `morph()` directly from many places, create one small adapter around it.

## **3.1 Basic adapter**

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

export function createLiveDomOutlet(root, baseOptions = {}) {
  if (!root) {
    throw new Error("createLiveDomOutlet requires a root node");
  }

  let currentRoot = root;

  return {
    get root() {
      return currentRoot;
    },

    commit(nextHtmlOrNode, options = {}) {
      currentRoot = morph(currentRoot, nextHtmlOrNode, {
        preserveFocus: true,
        preserveActiveValue: true,
        preserveScroll: false,
        diffClass: true,
        diffStyle: false,
        ...baseOptions,
        ...options,
      });

      return currentRoot;
    },
  };
}
```

Usage:

```js
const outlet = createLiveDomOutlet(document.getElementById("outlet"));

outlet.commit(`
  <main id="outlet">
    <h1>Dashboard</h1>
  </main>
`);
```

## **3.2 Why use an adapter?**

An adapter gives you one place to control:

* default options
* fallback behavior
* hook instrumentation
* version guards
* sanitization policy
* root reassignment

> Tip
> The adapter should always store the return value from `morph()`. Root replacement is uncommon when roots are stable, but production code should still handle it.

---

# **4. Production Adapter with Diagnostics**

For production, you usually want lightweight counters without noisy logging.

```js
import morph from "/resources/assets/js/reactive/libs/dom.js";

export function createInstrumentedLiveDomOutlet(root, baseOptions = {}) {
  let currentRoot = root;

  const metrics = {
    commits: 0,
    added: 0,
    moved: 0,
    discarded: 0,
    lastError: null,
  };

  function resetPerCommitCounters() {
    metrics.added = 0;
    metrics.moved = 0;
    metrics.discarded = 0;
    metrics.lastError = null;
  }

  return {
    get root() {
      return currentRoot;
    },

    get metrics() {
      return { ...metrics };
    },

    commit(nextHtmlOrNode, options = {}) {
      resetPerCommitCounters();

      try {
        currentRoot = morph(currentRoot, nextHtmlOrNode, {
          preserveFocus: true,
          preserveActiveValue: true,
          diffClass: true,
          diffStyle: false,

          ...baseOptions,
          ...options,

          onNodeAdded(node) {
            metrics.added++;
            baseOptions.onNodeAdded?.(node);
            options.onNodeAdded?.(node);
          },

          onNodeMoved(fromNode, toNode) {
            metrics.moved++;
            baseOptions.onNodeMoved?.(fromNode, toNode);
            options.onNodeMoved?.(fromNode, toNode);
          },

          onNodeDiscarded(node) {
            metrics.discarded++;
            baseOptions.onNodeDiscarded?.(node);
            options.onNodeDiscarded?.(node);
          },
        });

        metrics.commits++;
        return currentRoot;
      } catch (error) {
        metrics.lastError = error;
        throw error;
      }
    },
  };
}
```

> Note
> This wrapper composes a few hooks manually. If your app needs many hooks, use a small hook-composition helper so you do not accidentally overwrite caller-provided hooks.

---

# **5. Hook Composition Helper**

When multiple layers need hooks, avoid overwriting them accidentally.

## **5.1 Notification hook composition**

For hooks that return `void`, composition is simple:

```js
function composeNotifyHooks(...hooks) {
  return (...args) => {
    for (const hook of hooks) {
      if (typeof hook === "function") hook(...args);
    }
  };
}
```

Usage:

```js
const options = {
  onNodeAdded: composeNotifyHooks(
    metricsHook.onNodeAdded,
    hydrationHook.onNodeAdded,
    userOptions.onNodeAdded
  ),
};
```

## **5.2 Veto hook composition**

For hooks where `false` means “stop,” preserve the veto:

```js
function composeVetoHooks(...hooks) {
  return (...args) => {
    for (const hook of hooks) {
      if (typeof hook !== "function") continue;
      const result = hook(...args);
      if (result === false) return false;
    }
  };
}
```

Usage:

```js
morph(outlet, nextHtml, {
  onBeforeNodeDiscarded: composeVetoHooks(
    protectPinnedNodes,
    userOptions.onBeforeNodeDiscarded
  ),
});
```

## **5.3 Transform hook composition**

`onBeforeNodeAdded(node)` is special because it may return a replacement `Node`.

A safe pattern:

```js
function composeNodeAddedTransforms(...hooks) {
  return (node) => {
    let current = node;

    for (const hook of hooks) {
      if (typeof hook !== "function") continue;

      const result = hook(current);

      if (result === false) return false;
      if (result) current = result;
    }

    return current === node ? undefined : current;
  };
}
```

Usage:

```js
morph(outlet, nextHtml, {
  onBeforeNodeAdded: composeNodeAddedTransforms(
    sanitizeInsertedNode,
    userOptions.onBeforeNodeAdded
  ),
});
```

> Warning
> Hook return semantics matter. Do not compose veto hooks like notification hooks, or you may accidentally ignore `false`.

---

# **6. Deployment Checklist**

Use this before releasing a feature that depends on `rawnodelivedom`.

## **6.1 Markup checklist**

* [ ] The target HTML always has **one root node**.
* [ ] The morph root tag is stable across renders.
* [ ] Dynamic list items have stable `data-key` values.
* [ ] Keys are unique within the morphed subtree.
* [ ] Third-party widget roots are outside the morph root or marked with `data-rn-nomorph`.
* [ ] Form controls that must preserve identity have stable `id` or `data-key`.

## **6.2 Runtime checklist**

* [ ] The app captures the return value of `morph()`.
* [ ] Morph calls happen only in the browser.
* [ ] Large updates are scoped to outlets, not the whole document.
* [ ] Hooks are cheap and gated.
* [ ] Navigation has a fallback path.
* [ ] Errors are logged or surfaced through app diagnostics.

## **6.3 Safety checklist**

* [ ] Target HTML is trusted or sanitized before morphing.
* [ ] Unsafe attributes are not allowed from untrusted sources.
* [ ] URL-bearing attributes are generated from trusted data.
* [ ] Static islands are not treated as security sandboxes.
* [ ] `onBeforeNodeReuse: false` paths perform manual cleanup if needed.

---

# **7. Production Runbook: Page Did Not Update**

## **Symptom**

A user navigates or triggers an update, but the DOM appears unchanged.

## **Likely causes**

* Target HTML only contains the wrong first root node.
* The target root or subtree has `data-rn-nomorph`.
* `ignore(el)` returned `true`.
* `onBeforeMorphEl` or `onBeforeMatch` returned `false`.
* The app morphed the wrong root.

## **Immediate checks**

```js
const target = morph.toElement(nextHtml);

console.log("target root:", target.nodeName, target.id, target.className);
console.log("target static:", target.hasAttribute?.("data-rn-nomorph"));
```

## **Operational fix**

Add temporary instrumentation:

```js
morph(outlet, nextHtml, {
  onBeforeMorphEl(fromEl, toEl) {
    console.log("morphing", fromEl, "to", toEl);
  },
  onNodeAdded(node) {
    if (node.nodeType === 1) console.log("added", node);
  },
  onNodeDiscarded(node) {
    if (node.nodeType === 1) console.log("discarded", node);
  },
});
```

## **Long-term fix**

* Ensure target HTML is single-root.
* Remove accidental `data-rn-nomorph`.
* Keep skip predicates narrow.
* Centralize morph calls in one adapter.

---

# **8. Production Runbook: List Items Lose State**

## **Symptom**

After reordering or filtering a list:

* inputs inside rows reset
* event listeners disappear
* item-specific UI state jumps to another item
* animations restart unexpectedly

## **Likely causes**

* Missing keys.
* Duplicate keys.
* Keys based on array index.
* Item root tag changes between renders.

## **Immediate check**

Inspect rendered markup:

```html
<li data-key="todo:123">...</li>
```

Each repeated item should have a stable key.

## **Operational fix**

Add a key audit in development:

```js
function auditKeys(root) {
  const seen = new Map();
  const duplicates = [];

  function walk(node) {
    if (!node) return;

    if (node.nodeType === 1) {
      const key =
        node.getAttribute("data-key") ||
        node.getAttribute("id") ||
        node.id ||
        null;

      if (key) {
        if (seen.has(key)) duplicates.push([key, seen.get(key), node]);
        else seen.set(key, node);
      }
    }

    for (let child = node.firstChild; child; child = child.nextSibling) {
      walk(child);
    }
  }

  walk(root);

  return { total: seen.size, duplicates };
}

console.log(auditKeys(document.getElementById("outlet")));
```

## **Long-term fix**

* Use database IDs or stable logical IDs.
* Prefer `data-key` for list identity.
* Avoid random keys.
* Avoid index keys for reorderable lists.

---

# **9. Production Runbook: Focus or Input Value Is Lost**

## **Symptom**

During an update:

* active input loses focus
* caret jumps
* typed value is overwritten
* textarea content resets

## **Likely causes**

* The focused node was replaced instead of reused.
* The target value differs from the live value.
* `preserveFocus` or `preserveActiveValue` was disabled.
* The target input includes `data-rn-force-value`.
* Root replacement caused the active node to be removed.

## **Immediate check**

Confirm options:

```js
morph(outlet, nextHtml, {
  preserveFocus: true,
  preserveActiveValue: true,
});
```

Confirm the input has stable identity:

```html
<input id="email" data-key="field:email" value="...">
```

## **Operational fix**

Avoid replacing focused controls:

* keep the same tag
* keep the same key/id
* avoid `onBeforeNodeReuse: () => false`
* keep the morph root stable

## **Long-term fix**

For form-heavy pages:

```js
const formSafeOptions = {
  preserveFocus: true,
  preserveActiveValue: true,
  diffClass: true,
  diffStyle: false,
};
```

Use `data-rn-force-value` only when the target value must override the user’s live value.

---

# **10. Production Runbook: Scroll Position Jumps**

## **Symptom**

A scrollable region resets after morphing.

## **Likely causes**

* `preserveScroll` is `false`.
* The scroll container was replaced.
* The scroll container was not captured.
* Window scroll is being managed separately or not at all.

## **Immediate fix**

Enable scroll preservation:

```js
morph(outlet, nextHtml, {
  preserveScroll: true,
});
```

Mark important scroll containers:

```html
<div class="feed" data-rn-preserve-scroll></div>
```

## **Long-term fix**

Use two layers:

* `preserveScroll: true` for scroll containers inside the morphed root
* router/history state for `window.scrollX` / `window.scrollY`

```js
function saveWindowScroll() {
  history.replaceState(
    { ...(history.state || {}), scroll: { x: scrollX, y: scrollY } },
    ""
  );
}

function restoreWindowScroll() {
  const scroll = history.state?.scroll;
  if (scroll) window.scrollTo(scroll.x || 0, scroll.y || 0);
}
```

---

# **11. Production Runbook: Third-Party Widget Breaks**

## **Symptom**

After morphing:

* map disappears
* editor loses content
* chart resets
* embedded widget reinitializes incorrectly

## **Likely causes**

* The widget root is inside the morph root and is being reconciled.
* Target markup does not include `data-rn-nomorph`.
* Widget cleanup/mount hooks are missing.

## **Immediate fix**

Mark the widget root in the **target markup**:

```html
<div id="editor-root" data-rn-nomorph></div>
```

Or skip dynamically:

```js
morph(outlet, nextHtml, {
  ignore(el) {
    return el.matches?.("[data-widget-root]");
  },
});
```

## **Long-term fix**

Place long-lived widgets outside the outlet:

```html
<main id="outlet"></main>
<div id="modal-root"></div>
<div id="editor-root"></div>
```

Use lifecycle hooks only for widgets that are truly inserted/removed by morphing.

---

# **12. Production Runbook: Suspicious HTML or XSS Concern**

## **Symptom**

A security review or bug report indicates unsafe HTML may reach morphing.

## **Important fact**

`rawnodelivedom` does **not** sanitize HTML.

It can parse strings as HTML and apply attributes directly.

## **Immediate response**

Stop morphing untrusted content directly:

```js
// unsafe
morph(outlet, userProvidedHtml);
```

Replace with a trusted render pipeline:

```js
const trustedHtml = renderTemplateFromSanitizedData(data);
morph(outlet, trustedHtml);
```

## **Emergency hardening hook**

This is not a complete sanitizer, but it can block obvious unsafe inserted elements:

```js
const blockedTags = new Set(["SCRIPT", "IFRAME", "OBJECT", "EMBED"]);

morph(outlet, nextHtml, {
  onBeforeNodeAdded(node) {
    if (node.nodeType === 1 && blockedTags.has(node.tagName)) {
      return false;
    }
  },

  onBeforeElUpdated(fromEl, toEl) {
    for (const attr of Array.from(toEl.attributes || [])) {
      if (/^on/i.test(attr.name)) {
        toEl.removeAttribute(attr.name);
      }
    }
  },
});
```

## **Long-term fix**

* sanitize before parsing
* use trusted server templates
* escape dynamic text
* validate URLs before rendering
* do not allow untrusted content to control keys

---

# **13. Production Runbook: Hook-Related Memory Leak**

## **Symptom**

Memory grows after repeated morphs.

Possible signs:

* detached nodes remain referenced
* widgets keep running after removal
* observers/listeners are not cleaned up

## **Likely causes**

* Cleanup is missing in `onNodeDiscarded`.
* Reuse was vetoed with `onBeforeNodeReuse: false`, bypassing normal discard cleanup for replaced nodes.
* Nodes were pinned with `onBeforeNodeDiscarded: false`.

## **Immediate check**

Search for:

```js
onBeforeNodeReuse
onBeforeNodeDiscarded
onNodeDiscarded
```

## **Safe cleanup pattern**

```js
const cleanups = new WeakMap();

function registerCleanup(node, cleanup) {
  cleanups.set(node, cleanup);
}

function cleanupNode(node) {
  const cleanup = cleanups.get(node);
  if (cleanup) {
    cleanup();
    cleanups.delete(node);
  }
}

morph(outlet, nextHtml, {
  onNodeAdded(node) {
    if (node.nodeType !== 1) return;

    if (node.matches("[data-widget]")) {
      const cleanup = mountWidget(node);
      registerCleanup(node, cleanup);
    }
  },

  onNodeDiscarded(node) {
    cleanupNode(node);
  },

  onBeforeNodeReuse(fromNode, toNode) {
    if (fromNode.nodeType === 1 && fromNode.hasAttribute("data-force-remount")) {
      cleanupNode(fromNode);
      return false;
    }
  },
});
```

---

# **14. Production Monitoring Signals**

`dom.js` does not emit events, so monitoring must come from wrappers and hooks.

Useful counters:

| Metric                 | Meaning                                        |
| ---------------------- | ---------------------------------------------- |
| `morph.commit.count`   | Number of morph commits.                       |
| `morph.node.added`     | Inserted node count.                           |
| `morph.node.moved`     | Keyed move count.                              |
| `morph.node.discarded` | Removed/discarded node count.                  |
| `morph.error.count`    | Morph exceptions.                              |
| `morph.duration.ms`    | Time spent in morph call, measured by wrapper. |

## **14.1 Timing wrapper**

```js
function timedMorph(root, nextHtml, options = {}) {
  const start = performance.now();

  try {
    return morph(root, nextHtml, options);
  } finally {
    const duration = performance.now() - start;

    if (duration > 50) {
      console.warn(`[morph] slow commit: ${duration.toFixed(1)}ms`);
    }
  }
}
```

> Tip
> Keep timing at the wrapper level. Timing inside per-node hooks adds noise and overhead.

---

# **15. Production Rollback Strategy**

When a morph-powered feature breaks, the fastest rollback is usually not “remove `dom.js`.”

It is:

1. Disable soft updates.
2. Fall back to full reload/navigation.
3. Keep server-rendered pages working.

## **15.1 Soft navigation fallback flag**

```js
const ENABLE_SOFT_NAV = true;

async function navigate(url) {
  if (!ENABLE_SOFT_NAV) {
    location.href = url;
    return;
  }

  try {
    await softNavigate(url);
  } catch (error) {
    console.warn("[navigation] soft navigation failed; using hard load", error);
    location.href = url;
  }
}
```

## **15.2 Outlet update fallback**

```js
function updateOutletOrReload(outlet, nextHtml) {
  try {
    return morph(outlet, nextHtml);
  } catch (error) {
    console.error("[morph] update failed", error);
    location.reload();
    return outlet;
  }
}
```

---

# **16. Final Production Rules**

## **16.1 Do**

* Use one stable morph root.
* Use stable `data-key` values.
* Keep hooks cheap.
* Sanitize before morphing untrusted content.
* Capture the return value.
* Use static islands for widget roots.
* Add fallback behavior for navigation.
* Test forms and scroll manually.

## **16.2 Do not**

* Morph raw user HTML.
* Morph `document.body` for small updates.
* Use random keys.
* Use array indexes as keys for reorderable lists.
* Treat `onAfterMorphEl` as guaranteed cleanup.
* Veto reuse without cleanup.
* Treat `data-rn-nomorph` as a security boundary.
* Depend on non-exported internals.

---

# **17. Summary**

Production usage of `rawnodelivedom` is strongest when it is treated as a **commit engine** behind a small app-level adapter.

That adapter should provide:

* stable defaults
* diagnostics
* hook composition
* error fallback
* sanitization policy
* root tracking

With those boundaries in place, `dom.js` becomes a reliable foundation for RawNode Reactive’s SSR, SDSPA, hydration-like updates, and reactive rendering flows.

---

Reply: “Begin Chapter 21” to continue.
