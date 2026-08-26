# **RawNode Reactive — `resources/assets/js/reactive/libs/helpers.js` Documentation**

## **CHAPTER 5 — Safety & Security Utilities (Escaping + URL Allow‑List)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **safety primitives** exported by `helpers.js`:

* `escapeHtml(str)` — escape untrusted text so it can be rendered safely in HTML text contexts
* `escapeAttr(str)` — escape untrusted text for HTML attribute values (implemented as an alias of `escapeHtml`)
* `safeUrl(url, fallback?)` — a **tiny, allow‑list URL scheme filter** to reduce accidental dangerous `href/src` values

These functions are intentionally **small, deterministic, and dependency-free**. They do not attempt to be “smart sanitizers.” They are designed to be used as building blocks inside higher-level DOM/template systems. 

---

# **2. Core Safety Model**

## **2.1 Escape ≠ sanitize**

* **Escaping** converts special HTML characters like `<` into safe entity sequences like `&lt;`.

  * Result: the browser displays the characters literally (no HTML interpretation).
* **Sanitizing** tries to accept HTML and remove unsafe parts.

  * This module **does not** do that.

> **Warning**
> If your goal is “allow some HTML, but remove unsafe bits,” these helpers are not enough. Use a real sanitizer upstream, then render the sanitized output using your framework’s “unsafe HTML” escape hatch.

## **2.2 URL handling is allow‑list based**

`safeUrl()` does one job: **detect a URL scheme at the start** (e.g. `http:`), then allow/deny based on a fixed allow‑list.

Allowed:

* relative (no scheme detected)
* `http`, `https`
* `mailto`, `tel`
* `ws`, `wss`

Everything else returns `fallback` (default: `"about:blank"`). 

> **Note**
> “relative” means “no `scheme:` prefix was detected.” It does **not** mean “same-origin.”

---

# **3. API Reference**

## **3.1 Exports table (this chapter)**

| Export       | Type     | Purpose                                                            | Stable?     |
| ------------ | -------- | ------------------------------------------------------------------ | ----------- |
| `escapeHtml` | function | Escape untrusted text for HTML text contexts                       | ✅ Confirmed |
| `escapeAttr` | function | Escape untrusted text for attribute values (alias of `escapeHtml`) | ✅ Confirmed |
| `safeUrl`    | function | Allow‑list URL scheme filter with fallback                         | ✅ Confirmed |



---

## **3.2 `escapeHtml(str)`**

### **Signature**

```js
escapeHtml(str) => string
```

### **Parameters**

| Parameter | Type  | Required | Default           | Meaning         |
| --------- | ----- | :------: | ----------------- | --------------- |
| `str`     | `any` |    no    | `""` when nullish | Value to escape |

### **Behavior**

* Coerces input via `String(...)`.
* Treats `null`/`undefined` as `""`.
* Replaces these characters: `& < > " '`
* Uses the following entity mapping:

  * `&` → `&amp;`
  * `<` → `&lt;`
  * `>` → `&gt;`
  * `"` → `&quot;`
  * `'` → `&#39;`

### **Return value**

A string with special characters escaped.

### **Side effects**

None.

### **Throws**

* Typically none.
* If `str` is an exotic object whose string coercion throws, that error would propagate (rare).

### **Runtime environment**

SSR-safe; does not access DOM.

### **Examples**

#### Example A — Escape untrusted user text before string-based HTML rendering

```js
import { escapeHtml } from "./helpers.js";

const username = `<img src=x onerror=alert(1)>`;
const html = `<p>Hello, ${escapeHtml(username)}!</p>`;

// Safe: the injected tag becomes literal text.
document.querySelector("#out").innerHTML = html;
```

> Tip
> If you can, prefer `textContent` over `innerHTML`. But when you *must* produce HTML strings (templates, SSR output), escaping is essential.

#### Example B — Escaping preserves the exact characters (no “sanitizing”)

```js
import { escapeHtml } from "./helpers.js";

console.log(escapeHtml(`<b>"hi"</b> & 'ok'`));
// -> &lt;b&gt;&quot;hi&quot;&lt;/b&gt; &amp; &#39;ok&#39;
```



---

## **3.3 `escapeAttr(str)`**

### **Signature**

```js
escapeAttr(str) => string
```

### **Behavior**

`escapeAttr()` is implemented as:

```js
return escapeHtml(str);
```

So it escapes the exact same character set, with the exact same mapping.

### **When to use**

* Building attribute values via string concatenation (SSR templates, HTML string builders)
* Escaping dynamic values for `title=""`, `data-*=""`, `aria-*=""`, etc.

> **Note**
> This is **not** a context-aware attribute encoder for every possible context (CSS-in-attr, JS-in-attr, etc.). It’s specifically for “plain string attribute values.”

### **Examples**

#### Example A — Safe attribute string construction

```js
import { escapeAttr } from "./helpers.js";

const title = `5" screen & <fast>`;
const html = `<div title="${escapeAttr(title)}">Hover me</div>`;

document.querySelector("#out").innerHTML = html;
```

#### Example B — Data attribute encoding

```js
import { escapeAttr } from "./helpers.js";

const payload = `{"role":"admin","x":"<bad>"}`;
const html = `<div data-payload="${escapeAttr(payload)}"></div>`;

document.querySelector("#out").innerHTML = html;
```



---

## **3.4 `safeUrl(url, fallback = "about:blank")`**

### **Signature**

```js
safeUrl(url, fallback = "about:blank") => string
```

### **Parameters**

| Parameter  | Type     | Required | Default           | Meaning                                   |
| ---------- | -------- | :------: | ----------------- | ----------------------------------------- |
| `url`      | `any`    |    no    | `""` when nullish | The candidate URL                         |
| `fallback` | `string` |    no    | `"about:blank"`   | Value returned when scheme is not allowed |

### **Behavior (exact, code-driven)**

1. Coerces to string and trims:

   * `const s = String(url == null ? "" : url).trim()`
2. Attempts to match a leading scheme:

   * `^([a-zA-Z][a-zA-Z0-9+.-]*):`
3. If no scheme match exists, scheme is treated as `"relative"`.
4. Allowed schemes:

   * `"relative"`, `"http"`, `"https"`, `"mailto"`, `"tel"`, `"ws"`, `"wss"`
5. Returns:

   * `s` if allowed
   * otherwise `fallback`

### **Return value**

A string: either the trimmed original URL, or the fallback.

### **Side effects**

None.

### **Throws**

* Typically none.
* As with other helpers, errors would only come from extreme `String(...)` coercion edge cases.

### **Runtime environment**

SSR-safe; does not access DOM.

### **Examples**

#### Example A — Safe `href` assignment

```js
import { safeUrl } from "./helpers.js";

const userUrl = "javascript:alert(1)";
const a = document.querySelector("a");

a.setAttribute("href", safeUrl(userUrl)); // -> "about:blank"
```

#### Example B — Allow-list permits `mailto:` / `tel:`

```js
import { safeUrl } from "./helpers.js";

console.log(safeUrl("mailto:support@example.com")); // allowed
console.log(safeUrl("tel:+15551234567"));           // allowed
```

#### Example C — Custom fallback (e.g. “stay on page”)

```js
import { safeUrl } from "./helpers.js";

const href = safeUrl("data:text/html,hi", "#");
document.querySelector("a").setAttribute("href", href); // "#"
```



---

# **4. Security Notes, Gotchas, and Hardening Patterns**

## **4.1 `safeUrl("")` returns `""` (not the fallback)**

Because an empty string has no scheme, it’s treated as `"relative"` and therefore allowed.

```js
import { safeUrl } from "./helpers.js";

console.log(safeUrl(""));                // ""
console.log(safeUrl("   "));             // ""
console.log(safeUrl(null, "about:blank"));// ""
```

> **Tip**
> If you want “empty becomes fallback,” wrap it:

```js
import { safeUrl } from "./helpers.js";

function safeUrlNonEmpty(url, fallback = "about:blank") {
  const out = safeUrl(url, fallback);
  return out ? out : fallback;
}
```



---

## **4.2 Scheme detection is simple (regex at the start)**

`safeUrl()` only detects a scheme when the string starts with something like `http:`.

That means strings **without** a direct `scheme:` prefix are treated as `"relative"` and allowed.

Example: protocol-relative URLs:

```js
import { safeUrl } from "./helpers.js";

console.log(safeUrl("//example.com")); // allowed (treated as "relative")
```

Example: a “nearly scheme-like” prefix that does **not** match the regex:

```js
import { safeUrl } from "./helpers.js";

// There is a space before the colon, so no scheme match → treated as "relative" → allowed.
console.log(safeUrl("javascript :alert(1)"));
```

✅ Confirmed: this is a direct consequence of the `scheme:` regex and “relative” fallback rule. 

> **Warning**
> Whether a browser treats odd strings like `"javascript :..."` as executable is environment-dependent. Don’t rely on this minimal filter for high-assurance security decisions. If you need hardened behavior, use one of the strict wrappers below.

---

## **4.3 Hardened wrappers (recommended for security-sensitive apps)**

### **A) Strict http/https only (no relative, no protocol-relative)**

```js
import { safeUrl } from "./helpers.js";

export function safeHttpUrl(url, fallback = "about:blank") {
  const u = safeUrl(url, fallback);

  // deny protocol-relative and relative paths
  if (u.startsWith("//")) return fallback;
  if (u.startsWith("/")) return fallback;
  if (u.startsWith("#")) return fallback;

  // only allow explicit http(s) absolute URLs
  if (!/^https?:\/\//i.test(u)) return fallback;

  return u;
}
```

### **B) Same-origin only (browser environments)**

```js
import { safeUrl } from "./helpers.js";

export function safeSameOriginUrl(url, fallback = "about:blank") {
  const u = safeUrl(url, fallback);
  if (!u) return fallback;

  // Requires `location` (browser). In SSR, provide a base explicitly.
  const base = typeof location !== "undefined" ? location.href : "http://localhost/";
  try {
    const parsed = new URL(u, base);
    const origin = new URL(base).origin;
    return parsed.origin === origin ? parsed.href : fallback;
  } catch {
    return fallback;
  }
}
```

> Tip
> These wrappers intentionally use **`URL` parsing** for stricter checks. That gives you normalized `protocol`, `origin`, etc.—things a regex cannot reliably provide.

---

## **4.4 Escaping context matters**

`escapeHtml()` / `escapeAttr()` are correct for:

* HTML text contexts
* “normal” attribute string contexts

They are **not** general-purpose encoders for:

* JavaScript contexts (`<script>var x = ...</script>`)
* CSS contexts (`style="background: ..."` with untrusted input)
* URL query encoding (use `encodeURIComponent` for query pieces)

> **Warning**
> Don’t mix escaping functions across contexts. Use the right encoder for the right sink.

---

# **5. Performance Characteristics**

These functions are small and fast:

* `escapeHtml` / `escapeAttr`:

  * Time: **O(n)** where `n` is the input string length (single regex pass)
  * Memory: O(n) output allocation
* `safeUrl`:

  * Time: **O(n)** due to `.trim()` + a single regex match
  * Memory: O(n) output allocation (trimmed string)

There is no caching in these functions—by design. If you call them in hot loops, cache at a higher layer (e.g., memoize per input) only if profiling shows it matters.



---

# **6. Summary**

* Use `escapeHtml()` when turning untrusted data into HTML text.
* Use `escapeAttr()` for attribute values (it’s the same escaping as `escapeHtml()` here).
* Use `safeUrl()` as a **baseline scheme allow‑list**, not a full security policy engine.
* For strict environments (same-origin, http-only, etc.), wrap `safeUrl()` with **URL parsing + explicit policy**.

---

Reply: **“Begin Chapter 6”** to continue.

