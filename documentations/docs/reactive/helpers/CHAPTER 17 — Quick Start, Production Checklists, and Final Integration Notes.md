# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 17 — Quick Start, Production Checklists, and Final Integration Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter gives you a compact, production-ready way to start using `helpers.js` correctly.

Earlier chapters documented the module by category:

* Scheduling
* Safety
* DOM-lite helpers
* Object utilities
* Collections
* Type guards
* Timing
* Debugging
* Security
* Compatibility
* Recipes
* Configuration

This chapter brings those pieces together into a practical “first hour with the module” guide and a final production checklist.

Use this chapter when you want to answer:

* “What is the smallest useful setup?”
* “What should I import first?”
* “How do I avoid the common mistakes?”
* “What should I verify before shipping?”

---

# **2. Minimal Quick Start**

## **2.1 The smallest useful import**

```js
import {
  timeSlice,
  escapeHtml,
  safeUrl,
  on,
  qs,
} from "./helpers.js";
```

This gives you:

* `timeSlice()` for non-blocking work
* `escapeHtml()` for safe text in HTML strings
* `safeUrl()` for baseline URL scheme filtering
* `qs()` for SSR-safe DOM lookup
* `on()` for SSR-safe event binding with cleanup

---

## **2.2 Minimal browser example**

```html
<div id="app">
  <a id="profile" href="javascript:alert(1)">Profile</a>
  <button id="run">Run work</button>
  <pre id="out"></pre>
</div>

<script type="module">
  import {
    qs,
    on,
    timeSlice,
    escapeHtml,
    safeUrl,
  } from "./helpers.js";

  const button = qs(document, "#run");
  const out = qs(document, "#out");
  const link = qs(document, "#profile");

  // Baseline URL hardening.
  link.setAttribute("href", safeUrl(link.getAttribute("href")));

  function* work() {
    for (let i = 0; i < 25_000; i++) {
      if (i % 500 === 0) {
        out.innerHTML = escapeHtml(`Processed ${i} items...`);
        yield;
      }
    }

    return "done";
  }

  const stop = on(button, "click", async () => {
    const result = await timeSlice(work(), {
      mode: "raf",
      sliceMs: 7,
    });

    out.innerHTML = escapeHtml(`Finished: ${result}`);
  });

  // Later, if the app unmounts:
  // stop();
</script>
```

## **2.3 Expected behavior**

When the user clicks the button:

1. Work starts.
2. The loop progresses in chunks.
3. The UI remains responsive because `timeSlice()` yields between slices.
4. Output is escaped before being inserted as HTML.
5. The unsafe `javascript:` link is replaced with `"about:blank"` by `safeUrl()`.

---

# **3. Minimal SSR-Safe Example**

`helpers.js` can be imported in SSR because DOM helpers guard themselves.

```js
import {
  hasDoc,
  qs,
  qsa,
  on,
  stableStringify,
} from "./helpers.js";

console.log("DOM available?", hasDoc());

const app = qs(globalThis.document, "#app");
const buttons = qsa(app, "button");

const cleanup = on(app, "click", () => {
  console.log("clicked");
});

// Safe even if no DOM was available.
cleanup();

console.log(stableStringify({ ssr: true, buttons: buttons.length }));
```

In a non-DOM runtime:

* `hasDoc()` returns `false`
* `qs()` returns `null`
* `qsa()` returns `[]`
* `on()` returns a no-op cleanup function

> Warning
> `hasDoc()` is based on an import-time snapshot. If you install a DOM shim for tests, install it before importing `helpers.js`.

---

# **4. Recommended Production Setup**

## **4.1 UI-heavy application preset**

For apps that do frequent DOM work, list rendering, transitions, or hydration-like flows:

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "raf",
  sliceMs: 8,
});
```

Why:

* `mode: "raf"` aligns cooperative work with frame boundaries when possible.
* `sliceMs: 8` is a practical budget for keeping UI work responsive.

---

## **4.2 Background-processing preset**

For cache warming, speculative computation, or low-priority work:

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "idle",
  sliceMs: 10,
});
```

Why:

* `mode: "idle"` uses `requestIdleCallback` when available.
* If idle callbacks are unavailable, it falls back to microtask-style yielding.

> Note
> Idle mode is best-effort. It is not guaranteed to mean “only when the user is doing nothing.”

---

## **4.3 SSR/default preset**

For SSR or tiny utilities:

```js
import { setHelpersPolicy } from "./helpers.js";

setHelpersPolicy({
  mode: "microtask",
  sliceMs: 7,
});
```

Why:

* It matches the module default.
* It avoids depending on frame or idle browser APIs.

---

# **5. First-Time Usage Checklist**

Before using `helpers.js` in a module, answer these questions.

## **5.1 Scheduling**

| Question                                             | Recommended answer                                          |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| Is this work potentially large?                      | Use `timeSlice()` or return a generator from `withBudget()` |
| Does it affect visible UI?                           | Prefer `mode: "raf"`                                        |
| Is it background work?                               | Prefer `mode: "idle"` when supported                        |
| Can each step run quickly?                           | Add frequent `yield` points                                 |
| Am I passing an array of functions to `timeSlice()`? | Wrap them in a generator and call each function yourself    |

---

## **5.2 DOM**

| Question                                          | Recommended answer                                             |
| ------------------------------------------------- | -------------------------------------------------------------- |
| Could this code run in SSR?                       | Use `hasDoc()`, `qs()`, `qsa()`, `on()`                        |
| Do I need cleanup?                                | Store the disposer returned by `on()` or `delegate()`          |
| Am I delegating events?                           | Remember `delegate()` matches descendants, not the root itself |
| Do I call `preventDefault()` in delegated events? | Pass `{ passive: false }`                                      |

---

## **5.3 Security**

| Question                                 | Recommended answer                          |
| ---------------------------------------- | ------------------------------------------- |
| Am I inserting untrusted text into HTML? | Use `escapeHtml()`                          |
| Am I building attribute strings?         | Use `escapeAttr()`                          |
| Am I assigning untrusted URLs?           | Use `safeUrl()` at minimum                  |
| Do I require same-origin URLs?           | Wrap `safeUrl()` with `new URL(...)` policy |
| Am I logging sensitive payloads?         | Redact before `stableStringify()`           |

---

## **5.4 Caching**

| Question                            | Recommended answer                                  |
| ----------------------------------- | --------------------------------------------------- |
| Is the key an object?               | `memoWeak()` is usually appropriate                 |
| Is the key primitive and unbounded? | Use `LRU()` instead of `memoWeak()`                 |
| Do I only need recent history?      | Use `Ring()`                                        |
| Could cached data include secrets?  | Keep caps small and clear caches on session changes |

---

# **6. Copy/Paste Production Utility Wrappers**

These wrappers are not part of `helpers.js`; they are recommended patterns built on its real API.

---

## **6.1 Safe scheduler configuration wrapper**

```js
import { setHelpersPolicy } from "./helpers.js";

export function configureHelpersPolicySafe(p = {}) {
  const next = {};

  if (p.mode === "microtask" || p.mode === "raf" || p.mode === "idle") {
    next.mode = p.mode;
  }

  if (Number.isFinite(p.sliceMs) && p.sliceMs > 0) {
    next.sliceMs = Math.max(1, Math.min(50, p.sliceMs | 0));
  }

  setHelpersPolicy(next);
}
```

Use this if configuration can come from userland, environment variables, JSON, or plugins.

---

## **6.2 Strict non-empty safe URL**

```js
import { safeUrl } from "./helpers.js";

export function safeUrlNonEmpty(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  return out ? out : fallback;
}
```

Use this when empty URLs should not be allowed.

---

## **6.3 Same-origin URL wrapper**

```js
import { safeUrl } from "./helpers.js";

export function safeSameOriginUrl(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  if (!out) return fallback;

  try {
    const base = typeof location !== "undefined"
      ? location.href
      : "http://localhost/";

    const parsed = new URL(out, base);
    const expected = new URL(base).origin;

    return parsed.origin === expected ? parsed.href : fallback;
  } catch {
    return fallback;
  }
}
```

Use this for SPA navigation, redirect targets, and route handoff URLs where open redirects matter.

---

## **6.4 Abort-immediate sleep wrapper**

```js
import { sleep } from "./helpers.js";

export function sleepStrict(ms, signal) {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  return sleep(ms, signal);
}
```

Use this when an already-aborted signal must reject immediately.

---

## **6.5 Executable thunk queue for `timeSlice()`**

```js
import { timeSlice } from "./helpers.js";

export function runThunksInSlices(thunks, opts) {
  function* work() {
    for (const fn of thunks) {
      fn();
      yield;
    }
  }

  return timeSlice(work(), opts);
}
```

Use this because `timeSlice([fn1, fn2])` does not call the functions automatically.

---

# **7. Production Integration Example**

This example combines scheduler policy, DOM-lite helpers, URL safety, delegation, and cleanup.

```js
import {
  setHelpersPolicy,
  delegate,
  safeUrl,
  timeSlice,
  qs,
  escapeHtml,
  Ring,
} from "./helpers.js";

setHelpersPolicy({
  mode: "raf",
  sliceMs: 8,
});

const trace = Ring(20);

function log(type, payload = {}) {
  trace.push({ at: Date.now(), type, payload });
}

function navigate(url) {
  log("navigate", { url });

  const out = qs(document, "#out");
  if (out) {
    out.innerHTML = escapeHtml(`Navigated to ${url}`);
  }
}

const stopLinks = delegate(
  document,
  "click",
  "a[data-spa]",
  (e, a) => {
    const href = safeUrl(a.getAttribute("href"));

    if (!href || href === "about:blank") {
      log("blocked-url", { href });
      return;
    }

    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }

    e.preventDefault();
    navigate(href);
  },
  { passive: false }
);

async function renderRows(container, rows) {
  function* work() {
    for (let i = 0; i < rows.length; i++) {
      const div = document.createElement("div");
      div.textContent = rows[i];
      container.appendChild(div);

      if (i % 200 === 0) yield;
    }

    return rows.length;
  }

  return timeSlice(work(), {
    mode: "raf",
    sliceMs: 8,
  });
}

// Later app teardown:
// stopLinks();
```

This pattern is useful for:

* small SPAs
* hydrated islands
* RawNode Reactive view fragments
* progressive enhancement widgets

---

# **8. What Not to Ship**

Avoid these patterns in production.

## **8.1 Don’t use `innerHTML` with unescaped user input**

```js
// ❌ unsafe
out.innerHTML = `<p>${userInput}</p>`;
```

Use:

```js
import { escapeHtml } from "./helpers.js";

// ✅ safer
out.innerHTML = `<p>${escapeHtml(userInput)}</p>`;
```

Or better, where possible:

```js
// ✅ safest simple text insertion
out.textContent = userInput;
```

---

## **8.2 Don’t assume `timeSlice()` executes array items**

```js
// ❌ functions are iterated, not called
await timeSlice([
  () => console.log("A"),
  () => console.log("B"),
]);
```

Use:

```js
// ✅ generator executes functions
function* work() {
  console.log("A");
  yield;

  console.log("B");
  yield;
}

await timeSlice(work());
```

---

## **8.3 Don’t call `preventDefault()` from passive delegated handlers**

```js
// ❌ delegate defaults to passive: true
delegate(document, "click", "a", (e) => {
  e.preventDefault();
});
```

Use:

```js
// ✅ override passive
delegate(document, "click", "a", (e) => {
  e.preventDefault();
}, { passive: false });
```

---

## **8.4 Don’t use `memoWeak()` as an unbounded primitive cache**

```js
// ⚠️ primitive keys are String(first), stored strongly in Map
const cached = memoWeak((id) => load(id));
```

Prefer `LRU()`:

```js
import { LRU } from "./helpers.js";

const cache = LRU(500);

function cachedLoad(id) {
  const key = String(id);
  const hit = cache.get(key);
  if (hit) return hit;

  const value = load(id);
  cache.set(key, value);
  return value;
}
```

---

# **9. Final Quality Gate**

Before publishing or relying on an integration that uses `helpers.js`, verify the following.

## **9.1 Documentation coverage**

| Requirement            | Status                                 |
| ---------------------- | -------------------------------------- |
| Table of contents      | ✅ Covered                              |
| Quick start            | ✅ Covered in this chapter              |
| Full API reference     | ✅ Covered across Chapters 4–8 and 16   |
| Options tables         | ✅ Covered in Chapters 4, 13, and 16    |
| 8+ recipes             | ✅ Covered in Chapter 14                |
| Troubleshooting matrix | ✅ Covered in Chapters 8, 9, 11, and 16 |
| Performance section    | ✅ Covered in Chapter 15                |
| FAQ with 8+ questions  | ✅ Covered in Chapter 12                |
| Security notes         | ✅ Covered in Chapters 5 and 10         |
| Compatibility notes    | ✅ Covered in Chapter 11                |
| Reference appendix     | ✅ Covered in Chapter 13                |

---

## **9.2 Implementation checklist**

| Area       | Check                                                                   |
| ---------- | ----------------------------------------------------------------------- |
| Scheduling | Large workloads are generator-based and yield frequently                |
| Policy     | `setHelpersPolicy()` is configured once near app bootstrap              |
| DOM        | All event listeners store and call cleanup functions                    |
| SSR        | DOM shims/polyfills load before importing if tests require DOM behavior |
| Security   | User text is escaped or inserted via `textContent`                      |
| URLs       | `safeUrl()` is wrapped when stricter policy is required                 |
| Caching    | `LRU`/`Ring` capacities are intentional and bounded                     |
| Debugging  | `stableStringify()` logs are redacted and truncated                     |

---

# **10. Final Summary**

`helpers.js` is the compact foundation that keeps RawNode Reactive code:

* **safe** through escaping and URL scheme filtering
* **responsive** through cooperative scheduling
* **SSR-compatible** through guarded DOM utilities
* **predictable** through stable serialization and simple caches
* **clean** through disposer-first event helpers
* **small** by staying zero-dependency and build-free

The module’s philosophy is simple:

> Do the smallest useful thing, make it predictable, and let higher-level systems compose it.

For production use, remember the three most important rules:

1. **Generators do the work; `timeSlice()` only drives them.**
2. **Escaping is not sanitization; `safeUrl()` is not a full URL policy.**
3. **Caches and listeners must be bounded, intentional, and cleaned up.**

---

Reply: **“Begin Chapter 18”** to continue.
