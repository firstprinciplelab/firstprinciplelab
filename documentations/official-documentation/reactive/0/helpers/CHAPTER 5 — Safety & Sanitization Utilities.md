# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 5 — Safety & Sanitization Utilities**

*(Production-Grade, Enterprise-Level Documentation)*
*(Strictly based on the real source code — no invented APIs.)*


---

# **1. Introduction**

In the RawNode Reactive ecosystem, **safety is a first-class requirement**.
Because RawNode applications often:

* Render dynamic content
* Accept user-generated data
* Bind values into DOM nodes and attributes
* Construct URLs for navigation or data requests

…it is essential that the default behavior of RawNode's core utilities is **secure**, **predictable**, and **resistant to injection attacks**, without relying on third-party sanitizers.

helpers.js provides **three dedicated safety primitives**:

1. `escapeHtml` — Prevents HTML injection
2. `escapeAttr` — Protects attribute values
3. `safeUrl` — Ensures URLs use allowed schemes

These utilities are the **security backbone** for RawNode View templates, RawNode Reactive bindings, and DomX operations. They ensure that RawNode stays safe **by default**, and that unsafe operations must be *explicitly* requested by the developer.

---

# **2. escapeHtml(str)**

```js
export function escapeHtml(str) {
    const s = String(str == null ? "" : str);
    return s.replace(_escRe, (ch) => _escMap[ch]);
}
```

### **Purpose**

Converts potentially unsafe HTML content into **text**, by escaping characters that could be interpreted as markup.

### **Escaped Characters**

The `_escMap` replaces:

| Character | Replacement |
| --------- | ----------- |
| `&`       | `&amp;`     |
| `<`       | `&lt;`      |
| `>`       | `&gt;`      |
| `"`       | `&quot;`    |
| `'`       | `&#39;`     |

### **Why This Matters**

Without escaping, a user can inject:

```html
<script>alert('XSS')</script>
```

If inserted via `.innerHTML`, this becomes executable script.

RawNode requires that **all text content is safe unless explicitly marked unsafe**, so helpers.js enforces this rule and makes unsafe operations intentional.

### **Examples**

```js
escapeHtml("<b>Hello</b>")
// "&lt;b&gt;Hello&lt;/b&gt;"

escapeHtml("O'Reilly")
// "O&#39;Reilly"

escapeHtml(null)
// ""
```

### **Used By**

* RawNode View HTML renderer
* DomX `.text()` and safe `.html()` methods
* Directive system (`r-text`, `r-html` safe mode)
* Template interpolation
* Logging and debug output

---

# **3. escapeAttr(str)**

```js
export function escapeAttr(str) {
    return escapeHtml(str);
}
```

### **Purpose**

Ensures that **attribute values** do not break out of their attribute context.

HTML attributes are dangerous because:

```html
<div title="hello" onmouseover="alert(1)">
```

Or even:

```html
<input value="abc" autofocus onfocus="stealCookies()">
```

Using `escapeAttr`, RawNode ensures that:

* Quotes are escaped
* Special characters cannot terminate attributes
* No inline events or script injections work by accident

### **Examples**

```js
escapeAttr(`"onmouseover="hack()"`)
// "&quot;onmouseover=&quot;hack()&quot;"

escapeAttr(`<img src=x onerror=alert(1)>`)
// "&lt;img src=x onerror=alert(1)&gt;"
```

### **Used By**

* RawNode View attribute bindings
* DomX `.attr()` (safe mode)
* Directive: `r-attr:*`
* Any runtime attribute binding from signals

### **Mental Model**

> **escapeHtml handles DOM *text* safety.
> escapeAttr handles DOM *attribute* safety.**
>
> In RawNode, both are required for a secure frontend.

---

# **4. safeUrl(url, fallback = "about:blank")**

```js
export function safeUrl(url, fallback = "about:blank") {
    const s = String(url == null ? "" : url).trim();
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    const scheme = m ? m[1].toLowerCase() : "relative";
    const ok = scheme === "relative"
            || scheme === "http"
            || scheme === "https"
            || scheme === "mailto"
            || scheme === "tel"
            || scheme === "ws"
            || scheme === "wss";
    return ok ? s : fallback;
}
```

### **Purpose**

Protects DOM and network operations from unsafe protocols such as:

* `javascript:`
* `data:`
* `vbscript:`
* `file:`

These can trigger XSS or privilege escalation.

### **Allowed Schemes**

| Scheme     | Meaning                   |
| ---------- | ------------------------- |
| `relative` | URL without scheme (safe) |
| `http`     | Web content               |
| `https`    | Secure web content        |
| `mailto`   | Email links               |
| `tel`      | Telephone links           |
| `ws`       | WebSocket                 |
| `wss`      | Secure WebSocket          |

Everything else resolves to the fallback (`about:blank` by default).

### **Examples**

```js
safeUrl("https://example.com")
// "https://example.com"

safeUrl("javascript:alert(1)")
// "about:blank"

safeUrl("/dashboard")
// "/dashboard"  (relative: safe)

safeUrl("data:text/html,<script>")
// "about:blank"
```

### **Used By**

* DomX `.attr("href")` safe mode
* RawNode View template sanitization
* Any directive binding URLs in attributes
* Router link generation

### **Why This Is Critical for RawNode**

RawNode generates HTML dynamically via:

* Signals
* DomX operations
* Directives
* Template expressions
* Server-rendered hydration

Therefore RawNode must ensure URLs cannot be hijacked via untrusted input.

---

# **5. Safety Philosophy in RawNode**

RawNode does **not** rely on browser heuristics or HTML parsing to ensure safety.
Instead, it enforces **immutable rules** at the helper level:

### **1. Unsafe operations must always be explicit.**

For example, DomX has `.htmlUnsafe()` — a name that makes the danger clear.

### **2. RawNode defaults to non-injectable text.**

Templates and reactive bindings always escape by default.

### **3. Helper-based verification is faster and safer than sanitizing after insertion.**

### **4. The security model is “escape first, ask questions later.”**

### **5. Safety is achieved without dependencies.**

No DOMPurify, no sanitizer libraries, no overhead.

---

# **6. How Helpers Work Together to Protect the System**

### **escapeHtml**

Prevents injection into DOM *content*.

### **escapeAttr**

Prevents injection into DOM *attributes*.

### **safeUrl**

Prevents injection through *protocol handlers*.

Combined, they form a **three-layer security ring** around the RawNode UI system.

Any RawNode reactive or template-driven system that binds user-facing text or URLs automatically benefits from these primitives.

---

# **7. Real-World Patterns**

---

### **7.1 Safe Interpolation in RawNode View**

```js
const name = signal("<script>XSS</script>");

<div r-text="name"></div>
```

Due to `escapeHtml`, the output becomes:

```
&lt;script&gt;XSS&lt;/script&gt;
```

---

### **7.2 Safe Attribute Binding**

```js
<a r-attr:href="userUrl"></a>
```

If `userUrl = "javascript:alert(1)"`, RawNode outputs:

```html
<a href="about:blank"></a>
```

---

### **7.3 Safe URL in DomX**

```js
$("#link").attr("href", safeUrl(untrusted));
```

---

### **7.4 Sanitizing Text from API Responses**

```js
fetch("/api/comments")
  .then(r => r.json())
  .then(list => {
     list.forEach(c => {
        $("#comments").append( escapeHtml(c.value) );
     });
  });
```

---

# **8. Limitations (By Design)**

helpers.js **does not**:

* Sanitize full HTML strings
* Parse HTML or attributes
* Support allow-listing HTML tags
* Remove embedded scripts
* Validate URLs beyond protocol

This is intentional.

RawNode maintains a clear separation:

* **helpers.js** → low-level safety primitives
* **RawNode View / Directives** → template-level security
* **domx.js** → DOM-safe insertion wrappers

---

# **9. Summary of Safety Utilities**

| Utility      | Protects Against                         | Safe By Default? | Context        |
| ------------ | ---------------------------------------- | ---------------- | -------------- |
| `escapeHtml` | Text-node HTML injection                 | ✔                | DOM content    |
| `escapeAttr` | Attribute breaking & inline handlers     | ✔                | DOM attributes |
| `safeUrl`    | Dangerous protocols (`javascript:` etc.) | ✔                | URLs           |

helpers.js ensures RawNode is **secure by construction**, not by convention.

---

# **Next Chapter**

If you're ready to continue:

👉 **Begin Chapter 6 — DOM-lite Utilities**

This chapter covers:

* `qs`, `qsa`
* `on`, `off`
* `delegate`
* `hasDoc`

…all implemented SSR-safe for RawNode Reactive.

Let me know when to begin!
