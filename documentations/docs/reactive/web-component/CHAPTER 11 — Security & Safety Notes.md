# **RawNode Reactive — `webComponent.js` Documentation**

## **CHAPTER 11 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`webComponent.js` is a browser-native custom-element bridge. That means its security model is mostly the browser’s security model plus RawNode Reactive’s renderer contracts.

This module does **not** try to sanitize every possible HTML string, CSS string, dynamic module URL, Blade view output, or SSR payload. Instead, it separates safer paths from trusted-rendering paths:

* component-backed templates can return real DOM nodes
* component-backed string returns are handled by `createComponent()` as safe text in that runtime
* Blade-backed rendering treats view output as HTML
* suspense treats string chunks as HTML
* SSR islands preserve and hydrate already-rendered HTML
* styles are developer-provided CSS
* dynamic module imports are developer-controlled configuration

This chapter explains those boundaries clearly so production applications can use the module safely.

> **Core rule**
> Treat `webComponent.js` as a **trusted UI runtime**, not as an HTML sanitizer, CSS sanitizer, URL validator, or access-control layer.

---

# **2. Security Model at a Glance**

| Area                                | Risk level                      | Safe default?                          | Main rule                                             |
| ----------------------------------- | ------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| component-backed DOM node templates | low                             | yes, when you build DOM nodes directly | prefer DOM APIs for untrusted text                    |
| component-backed string templates   | low in `createComponent()` path | yes                                    | strings become text in the component runtime          |
| Blade-backed view output            | higher                          | no universal sanitizer at this layer   | Blade/view output must be trusted or escaped upstream |
| suspense string output              | higher                          | no                                     | strings are inserted/parsed as HTML                   |
| SSR island `innerHTML`              | higher                          | no                                     | server-rendered HTML must already be trusted          |
| dynamic suspense `module` attribute | higher                          | no                                     | never let untrusted users choose module URLs          |
| `props` JSON attributes/payloads    | medium                          | parse errors are safe                  | payload data is not automatically trusted             |
| `style` option                      | medium to high                  | partially, depending on path           | CSS is developer-controlled                           |
| closed shadow-root styles           | higher                          | less processed                         | direct `<style>` injection path                       |
| devtools metadata                   | medium                          | enabled by default                     | avoid putting secrets in props/state                  |

---

# **3. DOM Injection and HTML Safety**

## **3.1 Component-backed elements are safest when templates return DOM nodes**

The safest production pattern is to build DOM with browser APIs:

```js
defineWebComponent("rn-safe-name", {
  template(ctx) {
    const p = document.createElement("p");

    // Safe text assignment.
    p.textContent = ctx.props.name || "";

    return p;
  }
}, {
  shadow: false,
  props: {
    name: String
  }
});
```

This avoids HTML parsing entirely.

When your data may come from users, APIs, databases, CMS fields, comments, profile names, search terms, or external feeds, prefer:

```js
el.textContent = value;
```

over:

```js
el.innerHTML = value;
```

---

## **3.2 Do not use `innerHTML` with untrusted props**

This is unsafe:

```js
defineWebComponent("rn-unsafe-card", {
  template(ctx) {
    const div = document.createElement("div");

    // Unsafe when ctx.props.html can contain untrusted content.
    div.innerHTML = ctx.props.html;

    return div;
  }
}, {
  props: {
    html: String
  }
});
```

If you intentionally want HTML, sanitize it **before** it reaches the component, or restrict it to trusted view output.

> **Warning**
> `webComponent.js` does not sanitize arbitrary HTML assigned by your own template code.

---

## **3.3 Blade-backed elements parse rendered output as HTML**

Blade mode executes a view and then treats the returned result as HTML.

The runtime path is conceptually:

```text
execute Blade view
      ↓
String(result)
      ↓
template.innerHTML = html
      ↓
morph root children
      ↓
compile directives
```

That means Blade-backed elements should be used with trusted view functions and the Blade engine’s own escaping rules.

```js
defineBladeComponent("rn-profile-card", "components.profile-card", {
  props: {
    user: "json"
  },
  shadow: false
});
```

The module’s Blade integration expects the engine/view layer to decide what is escaped and what is intentionally raw.

> **Important**
> Do not treat Blade mode as a sanitizer. Treat it as a renderer for trusted, framework-controlled templates.

---

## **3.4 Suspense string output is HTML**

Suspense is the highest-risk rendering path because it intentionally supports streamed HTML chunks.

In suspense:

* morph mode parses string chunks through a `<template>`
* append mode inserts string chunks with `insertAdjacentHTML("beforeend", chunk)`

This is powerful and intentional.

```js
// /demo/profile-module.js
export async function render({ props }) {
  return `<article><h2>${props.name}</h2></article>`;
}
```

That example is only safe when `props.name` is already escaped or trusted.

Prefer escaping untrusted data:

```js
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[ch]));
}

export async function render({ props }) {
  return `<article><h2>${escapeHtml(props.name)}</h2></article>`;
}
```

> **Warning**
> Suspense module renderers that return strings are responsible for their own escaping.

---

# **4. SSR Island Safety**

SSR islands are a trusted server/client contract.

The client runtime reads this shape:

```html
<rn-profile-card data-rnr-ssr>
  <article>
    <h2>Ada</h2>
  </article>

  <script type="application/json" data-rnr-props>
    {"props":{"user":{"name":"Ada"}}}
  </script>
</rn-profile-card>
```

The module can then hydrate or preserve this DOM.

That does **not** mean the client sanitizes the server HTML.

## **4.1 Server-rendered HTML must already be safe**

If the server emits unsafe HTML, the browser has already parsed it before `webComponent.js` gets a chance to do anything.

So this module assumes:

* server views escape user content correctly
* intentionally raw HTML is already trusted
* SSR payload JSON is generated safely
* server output does not include attacker-controlled scripts or dangerous attributes

---

## **4.2 Do not put secrets in SSR payloads**

SSR payloads are visible to anyone who can view the page source or DOM.

Avoid embedding:

* authentication tokens
* API keys
* private session data
* password-reset tokens
* privileged role decisions not already enforced server-side
* internal IDs that should not be exposed

This is unsafe:

```html
<script type="application/json" data-rnr-props>
  {
    "props": {
      "apiToken": "secret-token-here"
    }
  }
</script>
```

Use SSR payloads for UI state, not secrets.

---

## **4.3 `consumeSSRProps` is not a secrecy feature**

By default, the payload node is removed after being read.

That is useful for DOM cleanliness, but it is not security.

A payload that existed in the initial HTML may already be visible through:

* view source
* network response inspection
* browser devtools
* page snapshots
* extensions
* logs

```js
defineWebComponent("rn-card", Card, {
  consumeSSRProps: true
});
```

This removes the node after reading.
It does not make the original payload confidential.

---

# **5. Dynamic Module Import Safety**

The suspense element can dynamically import a module from an attribute:

```html
<rn-suspense module="/widgets/profile.js" export="render"></rn-suspense>
```

This is a powerful feature, but it must be treated as trusted configuration.

## **5.1 Never let untrusted users control `module`**

Do not bind raw user input into the `module` attribute.

Unsafe:

```js
suspenseEl.setAttribute("module", userProvidedUrl);
```

Safer:

```js
const allowedModules = {
  profile: "/widgets/profile.js",
  feed: "/widgets/feed.js",
  settings: "/widgets/settings.js"
};

const key = String(userChoice || "");
const moduleUrl = allowedModules[key] || allowedModules.profile;

suspenseEl.setAttribute("module", moduleUrl);
```

## **5.2 Use an allowlist**

A production suspense boundary should usually choose from known module URLs:

```js
function setSuspenseModule(el, name) {
  const modules = {
    comments: "/chunks/comments.js",
    related: "/chunks/related.js",
    author: "/chunks/author.js"
  };

  if (!Object.prototype.hasOwnProperty.call(modules, name)) {
    throw new Error(`Unsupported suspense module: ${name}`);
  }

  el.setAttribute("module", modules[name]);
}
```

## **5.3 Do not use suspense as a remote code loader**

Suspense is for loading application modules, not arbitrary remote scripts.

Keep module URLs:

* same-origin when possible
* controlled by app code
* protected by your normal deployment pipeline
* subject to CSP / import-map policy where applicable

---

# **6. Blade View Name Safety**

Blade-backed elements use a view name:

```js
defineBladeComponent("rn-user-card", "components.user-card");
```

The view loader normalizes names, maps dot notation to nested paths, strips known extensions, collapses repeated slashes, resolves `.` / `..` safely, and rejects names outside a conservative character allowlist. That prevents common path-traversal shapes in the view lookup path. 

Even with that protection, treat view names as application-controlled configuration.

## **6.1 Prefer static view names**

Good:

```js
defineBladeComponent("rn-user-card", "components.user-card");
```

Avoid:

```js
defineBladeComponent("rn-dynamic-view", userProvidedViewName);
```

If dynamic views are necessary, use an allowlist:

```js
const views = {
  profile: "components.profile-card",
  summary: "components.summary-card"
};

defineBladeComponent("rn-dynamic-card", views[kind] || views.summary);
```

---

# **7. CSS and Style Safety**

The `style` option accepts a string or a function returning a string:

```js
defineWebComponent("rn-card", Card, {
  style: `
    :host {
      display: block;
    }
  `
});
```

That CSS is developer-provided.

## **7.1 Do not build CSS from untrusted values**

Avoid this:

```js
defineWebComponent("rn-danger-style", Card, {
  style() {
    return `
      .box {
        background-image: url("${window.userProvidedUrl}");
      }
    `;
  }
});
```

Instead, prefer CSS custom properties with validated values:

```js
defineWebComponent("rn-safe-style", Card, {
  props: {
    color: { type: String, default: "#ffffff" }
  },

  template(ctx) {
    const div = document.createElement("div");
    div.className = "box";

    // Validate before assigning.
    const color = /^#[0-9a-f]{6}$/i.test(ctx.props.color)
      ? ctx.props.color
      : "#ffffff";

    div.style.setProperty("--box-bg", color);
    div.textContent = "Safe styled box";

    return div;
  },

  style: `
    .box {
      background: var(--box-bg, #ffffff);
    }
  `
});
```

---

## **7.2 `styleScope()` sanitizes unsafe `@import javascript:` URLs**

The companion `styleScope.js` runtime sanitizes `@import` rules that contain `javascript:` by dropping the unsafe import line. It also supports CSP nonces on `<style>` tags and avoids rewriting `url(...)` values. 

This helps, but it is not a complete CSS sanitizer.

Treat component CSS as trusted developer CSS.

---

## **7.3 Closed shadow roots use direct style injection**

When `shadow: { mode: "closed" }` is used, `webComponent.js` cannot rely on `host.shadowRoot`.
So it appends a raw `<style>` tag directly into the private shadow root.

That means the closed-shadow style path is simpler and less mediated.

```js
defineWebComponent("rn-private-card", Card, {
  shadow: { mode: "closed" },
  style: `
    :host {
      display: block;
    }
  `
});
```

> **Warning**
> In closed shadow mode, treat `options.style` as fully trusted CSS. Do not generate it from untrusted input.

---

# **8. Shadow DOM Is Encapsulation, Not a Security Boundary**

Shadow DOM is useful for:

* style isolation
* DOM encapsulation
* slot projection
* implementation hiding
* reducing accidental CSS collisions

It is not a complete security boundary.

## **8.1 Open shadow roots are inspectable**

```js
defineWebComponent("rn-widget", Widget, {
  shadow: true
});
```

With open shadow roots, outside code can access:

```js
document.querySelector("rn-widget").shadowRoot;
```

That is good for debugging and integrations.

Do not put secrets in the DOM just because it is in a shadow root.

---

## **8.2 Closed shadow roots are still not a secret vault**

Closed shadow roots hide `el.shadowRoot`, but they do not make the page secure against:

* same-origin scripts
* browser extensions
* compromised app code
* side-channel observation
* event leakage
* network inspection

Use closed shadow roots for API/implementation discipline, not for storing sensitive data.

---

# **9. Custom Events and Data Exposure**

The generated elements expose a convenience `emit()` function.

Its defaults are intentionally app-friendly:

* `bubbles: true`
* `composed: true`
* `cancelable: false`

That means custom events emitted through `this.emit(...)` can cross Shadow DOM boundaries unless you opt out.

## **9.1 Avoid emitting secrets**

Unsafe:

```js
ctx.parentCtx.emit("auth-token", {
  token: "secret"
});
```

Safer:

```js
ctx.parentCtx.emit("profile-selected", {
  id: user.id
});
```

## **9.2 Opt out of bubbling/composition when needed**

```js
this.emit("internal-change", { value }, {
  bubbles: false,
  composed: false
});
```

Use this when an event is only meant for the host or immediate integration code.

---

## **9.3 Built-in lifecycle events are host-local**

Events like:

* `rnr:connected`
* `rnr:mounted`
* `rnr:updated`
* `rnr:hydrated`
* `rnr:rendered`
* `rnr:disconnected`

are dispatched with `bubbles: false` and `composed: false`.

That makes them safer for local diagnostics.

But your own `emit()` events default to broader visibility.

---

# **10. DevTools Metadata Safety**

Devtools metadata is enabled by default:

```js
defineWebComponent("rn-card", Card, {
  devtools: true
});
```

When enabled, the module records metadata such as:

* tag
* mode
* props snapshot
* SSR state snapshot
* update/render counts
* timing values

It also emits `window` events named:

```text
rnr:wc:devtools
```

## **10.1 Do not store secrets in props/state**

Because props and state can be surfaced to diagnostics, avoid putting sensitive values into:

* custom-element props
* SSR payload state
* Blade data bags
* suspense props
* devtools-visible state snapshots

Bad:

```js
el.sessionToken = token;
```

Better:

```js
el.userId = currentUser.id;
```

Then resolve privileged data through authenticated API calls protected by server-side authorization.

---

## **10.2 Disable devtools metadata for sensitive widgets**

```js
defineWebComponent("rn-sensitive-widget", SensitiveWidget, {
  devtools: false,
  props: {
    label: String
  }
});
```

This removes the module’s devtools bookkeeping path for that element.

> **Note**
> Disabling devtools reduces metadata exposure, but it does not make props or DOM confidential. Anything rendered into the page can still be inspected by same-origin code and browser tooling.

---

# **11. Attribute Reflection Safety**

Prop reflection writes property values back to HTML attributes.

```js
props: {
  status: { type: String, reflect: true }
}
```

Reflection is useful for:

* booleans
* small labels
* state classes
* accessibility-ish state mirrors
* debugging

It is risky for:

* tokens
* private user data
* large objects
* raw HTML
* anything that should not appear in DOM attributes

## **11.1 Avoid reflecting sensitive or large JSON values**

Avoid:

```js
props: {
  user: { type: "json", reflect: true }
}
```

Prefer:

```js
props: {
  user: { type: "json", reflect: false },
  userId: { type: String, reflect: true }
}
```

## **11.2 Remember that reflected JSON is visible**

If you reflect an object, it becomes an attribute string:

```html
<rn-user user="{&quot;name&quot;:&quot;Ada&quot;}"></rn-user>
```

That can be read by:

* page scripts
* devtools
* CSS selectors in limited ways
* browser extensions
* serialized DOM snapshots

Use reflection intentionally.

---

# **12. Form-Associated Custom Element Safety**

Form-associated elements can submit values through native forms.

```js
defineWebComponent("rn-json-field", Field, {
  formAssociated: true,
  formValueProp: "value",
  formValueSerializer(value) {
    return JSON.stringify(value);
  },
  props: {
    value: { type: Object, default: () => ({}) }
  }
});
```

## **12.1 Client form values are not trusted**

Anything submitted by a form-associated custom element can be modified by the user or by client-side scripts.

Server-side code must validate:

* required fields
* types
* allowed values
* permissions
* ownership
* CSRF protections
* business rules

The custom element makes form integration ergonomic.
It does not make form data trustworthy.

---

## **12.2 Use deterministic serializers**

Avoid serializers that produce ambiguous or environment-dependent output.

Good:

```js
formValueSerializer(value) {
  return JSON.stringify({
    min: Number(value?.min ?? 0),
    max: Number(value?.max ?? 0)
  });
}
```

Bad:

```js
formValueSerializer(value) {
  return String(value);
}
```

for object data, because object stringification may become `[object Object]`.

---

## **12.3 Do not submit secrets from client state**

If a value is sensitive, it usually belongs in an authenticated server session or secure server-side store, not in a custom element’s submitted value.

---

# **13. Directive Compilation Safety**

`webComponent.js` calls `compileAll(...)` in several places:

* after Blade hydration
* after Blade morphing
* after suspense chunk application
* optionally for slot/light-DOM content
* during component runtime integration

The `compileAll` helper normalizes shorthand directives, mounts advanced directives first, then delegates to the directive registry; it returns an unbind function for cleanup. 

## **13.1 Compile trusted DOM**

Directive compilation makes markup interactive.
Do not compile arbitrary untrusted HTML unless you know the directive system cannot invoke dangerous behavior from the context.

For example, if untrusted HTML contains event directives and you compile it with a powerful context object, you may accidentally expose capabilities.

Unsafe pattern:

```js
root.innerHTML = untrustedHtml;
compileAll(root, powerfulCtx);
```

Safer pattern:

```js
root.textContent = untrustedText;
```

or sanitize and strip directives before compiling.

---

## **13.2 Keep directive contexts minimal**

When compiling slot content or suspense chunks, pass only what that subtree needs.

A minimal context reduces accidental exposure:

```js
compileAll(root, {
  $host: this,
  save() {
    // specific allowed action
  }
});
```

Avoid passing broad app internals into untrusted or semi-trusted DOM:

```js
compileAll(root, {
  app,
  store,
  router,
  adminApi,
  rawToken
});
```

---

# **14. URL and Resource Handling**

`webComponent.js` itself does not perform broad URL sanitization.

Relevant URL-like inputs include:

* suspense `module`
* Blade `view`
* CSS `url(...)` inside `style`
* props used by your templates for `href`, `src`, `action`, etc.

## **14.1 Sanitize URLs in your templates**

Unsafe:

```js
link.href = ctx.props.href;
```

Safer:

```js
function safeUrl(url, fallback = "about:blank") {
  const value = String(url ?? "").trim();

  try {
    const parsed = new URL(value, location.href);
    const ok = ["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol);
    return ok ? parsed.href : fallback;
  } catch {
    return fallback;
  }
}

link.href = safeUrl(ctx.props.href);
```

## **14.2 Do not put untrusted strings into dangerous URL attributes**

Be careful with:

* `href`
* `src`
* `srcdoc`
* `action`
* `formaction`
* SVG URL attributes
* CSS `url(...)`

The module does not validate those assignments for you.

---

# **15. Content Security Policy Notes**

A strong CSP can reduce impact from injection bugs.

Useful CSP ideas for apps using this module:

* restrict `script-src`
* restrict dynamic imports to trusted origins
* use nonces or hashes for inline scripts where applicable
* restrict `style-src`
* restrict `connect-src`
* avoid allowing arbitrary remote module origins

`styleScope.js` supports CSP nonces on generated `<style>` tags. 

> **Warning**
> CSP is defense-in-depth. It does not replace escaping, sanitization, server validation, or safe rendering practices.

---

# **16. Recommended Hardening Presets**

## **16.1 Public, inspectable, non-sensitive widget**

```js
defineWebComponent("rn-public-badge", Badge, {
  shadow: false,
  devtools: false,
  hydrate: false,
  props: {
    label: { type: String, default: "Badge", reflect: true },
    active: { type: Boolean, default: false, reflect: true }
  }
});
```

### Why this is safe

* no trusted HTML rendering path
* small reflected props only
* no SSR payload
* no devtools metadata
* easy to inspect in light DOM

---

## **16.2 Secure-ish SSR island preset**

```js
defineBladeComponent("rn-account-summary", "components.account-summary", {
  shadow: false,
  hydrate: "auto",
  consumeSSRProps: true,
  devtools: false,
  props: {
    accountId: { type: String, reflect: false }
  }
});
```

### Why this is safer

* no sensitive reflected attributes
* payload consumed after read
* devtools metadata disabled
* server still remains responsible for escaping and authorization

---

## **16.3 Suspense with allowlisted modules**

```js
defineSuspenseElement("rn-safe-suspense", {
  shadow: false,
  devtools: false
});

const modules = {
  profile: "/widgets/profile.js",
  feed: "/widgets/feed.js"
};

function loadBoundary(el, name, props) {
  if (!Object.prototype.hasOwnProperty.call(modules, name)) {
    throw new Error("Unsupported module");
  }

  el.setAttribute("module", modules[name]);
  el.setAttribute("export", "render");
  el.setAttribute("props", JSON.stringify(props || {}));
}
```

### Why this is safer

* dynamic imports are allowlisted
* devtools metadata disabled
* props are explicit JSON
* module choice is not arbitrary user input

---

# **17. Security Checklist**

Use this checklist before shipping a custom element built through `webComponent.js`.

## **17.1 Rendering**

* Are untrusted values assigned with `textContent` instead of `innerHTML`?
* Are Blade raw outputs intentional and trusted?
* Are suspense string outputs escaped before interpolation?
* Are SSR island HTML strings produced by trusted server views?

## **17.2 Data**

* Are secrets excluded from props, SSR payloads, reflected attributes, and devtools metadata?
* Are large object props kept non-reflected?
* Are form-associated values validated server-side?

## **17.3 URLs and modules**

* Is suspense `module` allowlisted?
* Are `href`, `src`, and similar props sanitized before assignment?
* Are view names static or allowlisted?

## **17.4 CSS**

* Is `options.style` developer-controlled?
* Are dynamic CSS values validated or passed through CSS variables?
* Are closed shadow roots avoided unless truly needed?

## **17.5 Diagnostics**

* Is `devtools: false` used for sensitive components?
* Are debug logs removed from production?
* Are payload nodes consumed unless debugging requires otherwise?

---

# **18. Common Security Mistakes**

| Mistake                                                      | Risk                                 | Safer alternative                           |
| ------------------------------------------------------------ | ------------------------------------ | ------------------------------------------- |
| returning unescaped user data inside suspense HTML strings   | XSS                                  | escape before interpolation                 |
| assigning user content to `innerHTML` in component templates | XSS                                  | use `textContent`                           |
| putting tokens in SSR payloads                               | data exposure                        | keep secrets server-side                    |
| reflecting full user objects as JSON attributes              | privacy/data leakage                 | reflect only small public identifiers       |
| allowing user-controlled suspense module URLs                | arbitrary module loading             | use an allowlist                            |
| compiling untrusted HTML with powerful directive context     | unwanted event/action execution      | sanitize and pass minimal context           |
| relying on Shadow DOM for secrecy                            | false sense of security              | treat DOM as inspectable                    |
| using closed shadow roots as a security feature              | false sense of security              | use server-side controls and safe rendering |
| generating CSS from untrusted strings                        | CSS injection / data exposure tricks | validate values or use CSS variables        |
| trusting form-associated custom element submissions          | tampering                            | validate everything server-side             |

---

# **19. Summary**

`webComponent.js` gives RawNode Reactive a powerful native custom-element runtime, but production safety depends on understanding its rendering boundaries.

The safest path is:

* build component-backed templates with DOM APIs
* use `textContent` for untrusted text
* avoid reflecting sensitive data
* keep SSR payloads free of secrets
* keep suspense modules allowlisted
* treat Blade and suspense string output as trusted HTML
* validate form values on the server
* disable devtools metadata for sensitive components

The key distinction is simple:

> **component DOM nodes are safe when you build them safely**
> **Blade, suspense strings, SSR HTML, and direct style strings are trusted-output paths**

Use those paths deliberately, and the module remains predictable, powerful, and production-ready.

---

## **CHAPTER 11 COMPLETE**

Reply: “Begin Chapter 12” to continue.
