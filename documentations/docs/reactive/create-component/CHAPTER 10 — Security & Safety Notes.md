# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the security and safety model of `createComponent.js`.

It focuses on what this module **does protect by default**, what it **does not protect automatically**, and what developers must do when composing it with:

* manually created DOM
* server-rendered HTML
* hydration
* directives
* scoped CSS
* plugins
* SSR state
* event handlers
* slots
* user-provided props

The most important security principle is:

## **`createComponent.js` is safe by restraint, not by pretending to sanitize everything.**

It avoids dangerous defaults. It does **not** automatically parse returned strings as HTML. It does **not** evaluate arbitrary template strings. It does **not** inject raw markup from `template(ctx)` unless user code explicitly constructs DOM or uses another HTML-capable layer. 

---

# **2. Security Baseline**

## **2.1 Confirmed Safe Defaults**

| Behavior                                                             | Safety impact                                                    | Status                    |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------- |
| Returned strings become `Text` nodes                                 | Prevents accidental HTML injection from component return values  | ✅ Confirmed               |
| `mount()` requires a DOM                                             | Prevents accidental DOM mutation in SSR/Node import paths        | ✅ Confirmed               |
| Factory creation is import-safe                                      | Components can be defined during SSR without touching `document` | ✅ Confirmed               |
| Hydration path attaches behavior to existing DOM                     | Avoids destructive replacement during hydrate mode               | ✅ Confirmed               |
| Directive cleanup is retained through `compileAll()` unbind function | Reduces lingering listener/effect risk after unmount             | ✅ Confirmed               |
| Scoped style runtime sanitizes unsafe `@import` patterns             | Reduces CSS injection risk from dangerous imports                | ✅ Confirmed in dependency |
| `unmount()` is idempotent                                            | Avoids duplicate teardown hazards                                | ✅ Confirmed               |

---

## **2.2 What This Module Does Not Automatically Secure**

| Area                                  | Not automatically handled by `createComponent.js`               |
| ------------------------------------- | --------------------------------------------------------------- |
| Manually assigned `innerHTML`         | You must sanitize or avoid it                                   |
| DOM nodes created from untrusted data | You must ensure safe construction                               |
| User-provided event handlers          | You must control what handlers can do                           |
| Untrusted plugins                     | You must not install them blindly                               |
| SSR state payloads                    | You must serialize, escape, and validate them outside this file |
| URLs in attributes                    | You must sanitize unsafe schemes before assigning them          |
| CSS generated from user data          | You must avoid unsafe dynamic CSS                               |
| Access control                        | This module is not an authorization layer                       |

> **Warning**
> `createComponent.js` gives you safe component mechanics. It does not replace input validation, output escaping, CSP, server-side authorization, or application-level trust boundaries.

---

# **3. String Templates Are Text, Not HTML**

The strongest safety decision in this file is the template string rule.

When `template(ctx)` returns a string, the runtime does this conceptually:

```js
root = document.createTextNode(String(nodeOrStr));
```

It does **not** call:

```js
element.innerHTML = nodeOrStr;
```

It does **not** parse markup.

It does **not** execute scripts.

It does **not** create elements from the string. 

---

## **3.1 Safe Example**

```js
const SafeMessage = createComponent({
    name: "SafeMessage",

    props: {
        message: { default: "" }
    },

    template(ctx) {
        return `<strong>${ctx.props.message}</strong>`;
    }
});

SafeMessage.mount(document.getElementById("app"), {
    message: "Hello"
});
```

### **Rendered result**

The browser displays literal text:

```text
<strong>Hello</strong>
```

Not bold HTML.

---

## **3.2 Why This Matters**

If a user controls `message`, this is still text:

```js
SafeMessage.mount(root, {
    message: `<img src=x onerror=alert(1)>`
});
```

The returned string becomes a text node, so the browser does not interpret it as an image tag.

---

## **3.3 Best Practice**

Use returned strings for **plain text only**.

Use real DOM APIs for structure:

```js
const SafeStructured = createComponent({
    name: "SafeStructured",

    props: {
        message: { default: "" }
    },

    template(ctx) {
        const strong = document.createElement("strong");
        strong.textContent = ctx.props.message;
        return strong;
    }
});
```

This is safe because `textContent` writes text, not HTML.

---

# **4. Manual DOM Construction Safety**

Because this module accepts real DOM nodes, developers have full power.

That is good.

It also means unsafe DOM APIs remain unsafe when you use them yourself.

---

## **4.1 Prefer Safe DOM APIs**

Prefer:

```js
el.textContent = userInput;
```

Avoid:

```js
el.innerHTML = userInput;
```

Prefer:

```js
const link = document.createElement("a");
link.textContent = label;
link.href = safeHref;
```

Avoid building strings:

```js
el.innerHTML = `<a href="${href}">${label}</a>`;
```

---

## **4.2 Unsafe Example**

```js
const UnsafeHtml = createComponent({
    name: "UnsafeHtml",

    props: {
        html: { default: "" }
    },

    template(ctx) {
        const el = document.createElement("div");

        // Unsafe if ctx.props.html is user-controlled.
        el.innerHTML = ctx.props.html;

        return el;
    }
});
```

This bypasses the safe string-return behavior entirely because you are manually using `innerHTML`.

---

## **4.3 Safer Example**

```js
const SafeHtmlText = createComponent({
    name: "SafeHtmlText",

    props: {
        html: { default: "" }
    },

    template(ctx) {
        const el = document.createElement("div");
        el.textContent = ctx.props.html;
        return el;
    }
});
```

---

## **4.4 Rule**

> **Warning**
> `createComponent.js` protects strings returned from `template(ctx)`.
> It does **not** protect strings you manually assign to `innerHTML`.

---

# **5. HTML-Capable Layers and Explicit Unsafe Opt-Ins**

RawNode Reactive has other modules that can produce or bind HTML.

Those modules have their own safety contracts.

For example, `html.js` exposes an explicit `htmlUnsafe(str)` wrapper, while its normal escaping path uses text escaping for interpolated content. 

The directive layer also includes HTML-related binding behavior. In the directive code shown, `r-bind:html` / `r-bind:innerHTML` escapes by default unless the value is explicitly marked unsafe through the directive layer’s unsafe helper. 

---

## **5.1 Safe Text Binding Pattern**

```js
const Message = createComponent({
    name: "Message",

    setup(ctx) {
        const message = ctx.signal("Hello <strong>world</strong>");

        return {
            state: { message }
        };
    },

    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = ctx.state.message();
        });

        ctx.onUnmount(stop);
        return el;
    }
});
```

This displays the literal text safely.

---

## **5.2 Explicit Unsafe HTML Pattern**

Use unsafe HTML only when all of these are true:

* the content is trusted
* the source is controlled
* the HTML has already been sanitized where appropriate
* the component author intentionally wants HTML parsing

Example using manual DOM:

```js
const TrustedHtmlBlock = createComponent({
    name: "TrustedHtmlBlock",

    props: {
        trustedHtml: { default: "" }
    },

    template(ctx) {
        const el = document.createElement("div");

        // Only safe if trustedHtml is already trusted/sanitized.
        el.innerHTML = ctx.props.trustedHtml;

        return el;
    }
});
```

> **Warning**
> Do not pass user-generated content into unsafe HTML paths unless it has been sanitized by an appropriate sanitizer outside this module.

---

# **6. Hydration Safety**

Hydration mode is designed to attach behavior to existing DOM.

When `runtime.hydrate === true`, `createComponent.js` uses the Live DOM adapter’s `hydrate(...)` path instead of normal child replacement. The adapter’s hydrate path applies directives to the existing root through the directives tree rather than replacing the server HTML first.  

---

## **6.1 Why Hydration Is Safer Than Blind Replacement**

Hydration can reduce risk by preserving server-rendered markup that was already escaped and validated by the server view layer.

Instead of doing this:

```text
download string → parse HTML on client → replace DOM
```

hydrate mode does this:

```text
existing DOM → attach behavior → compile directives
```

That means fewer opportunities for accidental client-side HTML injection during startup.

---

## **6.2 Hydration Does Not Make Unsafe Markup Safe**

If the server rendered unsafe HTML, hydration will preserve unsafe HTML.

Hydration is not a sanitizer.

```js
Component.mount(serverRoot, {}, {}, {
    hydrate: true
});
```

This says:

```text
Attach behavior to what is already there.
```

It does **not** say:

```text
Validate and sanitize the existing DOM.
```

---

## **6.3 Safe Hydration Checklist**

| Question                                                       | Safe answer |
| -------------------------------------------------------------- | ----------- |
| Was the server HTML escaped or sanitized?                      | Yes         |
| Is SSR state serialized safely?                                | Yes         |
| Are scripts inside server-delivered fragments controlled?      | Yes         |
| Are event/directive handlers resolved only from trusted `ctx`? | Yes         |
| Is `hydrate: true` intentional?                                | Yes         |
| Are DOM queries performed in `onMount()`?                      | Yes         |

---

## **6.4 Hydration Example With Safe Text Updates**

```js
const HydratedNotice = createComponent({
    name: "HydratedNotice",

    setup(ctx) {
        const message = ctx.signal(ctx.state.message || "Ready");

        ctx.onMount(() => {
            const output = ctx.el.querySelector("[data-message]");

            const stop = ctx.effect(() => {
                if (output) output.textContent = message();
            });

            ctx.onUnmount(stop);
        });

        return {
            state: { message }
        };
    },

    template() {
        return document.createDocumentFragment();
    }
});

HydratedNotice.mount(
    document.getElementById("notice"),
    {},
    {},
    {
        hydrate: true,
        ssr: {
            state: { message: "Hydrated safely" }
        }
    }
);
```

The component updates text via `textContent`, not HTML.

---

# **7. SSR State Safety**

`createComponent.js` can seed `ctx.state` from:

1. `runtime.ssr.state`
2. or `runtime.initialState`

Then `setup().state` is shallow-merged into that object. 

That behavior is useful, but it also means SSR state must be treated as a trust boundary.

---

## **7.1 Risk: Unsafe State Serialization**

Do not embed state into HTML like this:

```html
<script>
    window.__STATE__ = { "name": "</script><script>alert(1)</script>" };
</script>
```

This can break out of the script context if not escaped correctly.

---

## **7.2 Safer State Pattern**

Use a JSON script tag and escape dangerous characters on the server:

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
    "ctx": {
        "message": "Hello"
    }
}
</script>
```

Then parse it carefully:

```js
const stateEl = document.getElementById("__RAWNODE_STATE__");
const parsed = stateEl ? JSON.parse(stateEl.textContent || "{}") : {};

MyComponent.mount(root, {}, {}, {
    hydrate: true,
    ssr: {
        state: parsed.ctx || {}
    }
});
```

> **Note**
> The RawNode engine code also recognizes JSON state payloads from a `#__RAWNODE_STATE__` element in some hydration flows. This chapter focuses on the `createComponent.js` mount runtime, where `ssr.state` and `initialState` are the direct state inputs. 

---

## **7.3 State Validation Recommendation**

Validate state before trusting it:

```js
function normalizeNoticeState(raw) {
    return {
        message: typeof raw.message === "string" ? raw.message : "Ready",
        open: raw.open === true
    };
}

Notice.mount(root, {}, {}, {
    hydrate: true,
    ssr: {
        state: normalizeNoticeState(parsed.ctx || {})
    }
});
```

---

# **8. Props Safety**

`props` validation in this module is advisory.

Validators:

* run only when an incoming key exists
* must return exact `true` to avoid warning
* do not throw
* do not block mount or update
* do not strip invalid values 

---

## **8.1 What Prop Validators Are Good For**

Use them for:

* development hints
* console warnings
* documenting expected values
* catching obvious mistakes during testing

---

## **8.2 What Prop Validators Are Not Good For**

Do not use them as:

* a security gate
* an authorization layer
* a sanitizer
* a strict runtime schema
* a guarantee that values are safe for HTML, URLs, or CSS

---

## **8.3 Safe Prop Normalization Pattern**

```js
const LinkButton = createComponent({
    name: "LinkButton",

    props: {
        href: {
            default: "#",
            validate: (v) => typeof v === "string"
        },
        label: {
            default: "Open",
            validate: (v) => typeof v === "string"
        }
    },

    setup(ctx) {
        function safeUrl(value) {
            const raw = String(value || "#").trim();

            try {
                const url = new URL(raw, location.href);
                if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
                    return url.href;
                }
            } catch {}

            return "#";
        }

        return {
            methods: { safeUrl }
        };
    },

    template(ctx) {
        const a = document.createElement("a");

        const stop = ctx.effect(() => {
            a.textContent = ctx.props.label;
            a.href = ctx.methods.safeUrl(ctx.props.href);
        });

        ctx.onUnmount(stop);
        return a;
    }
});
```

This example validates and normalizes the URL before assigning it.

---

# **9. URL Handling Safety**

`createComponent.js` does not include a URL sanitizer.

If you assign URLs yourself, sanitize them yourself.

---

## **9.1 Unsafe URL Pattern**

```js
a.href = ctx.props.href;
```

This may allow unwanted schemes if `href` is user-controlled.

---

## **9.2 Safer URL Pattern**

```js
function safeUrl(value, fallback = "#") {
    const raw = String(value || "").trim();

    try {
        const url = new URL(raw, location.href);

        if (
            url.protocol === "http:" ||
            url.protocol === "https:" ||
            url.protocol === "mailto:" ||
            url.protocol === "tel:"
        ) {
            return url.href;
        }
    } catch {}

    return fallback;
}
```

Use it before assigning:

```js
a.href = safeUrl(ctx.props.href);
```

---

## **9.3 Attribute Safety Table**

| Attribute         | Risk                                         | Safer approach                                      |
| ----------------- | -------------------------------------------- | --------------------------------------------------- |
| `href`            | Unsafe schemes                               | Allow-list protocols                                |
| `src`             | Tracking, unwanted schemes, broken resources | Allow-list protocols and domains                    |
| `srcdoc`          | HTML execution context                       | Avoid unless trusted and sanitized                  |
| `style`           | CSS injection                                | Prefer class toggles or controlled style properties |
| `target="_blank"` | Reverse-tabnabbing                           | Add `rel="noopener noreferrer"`                     |
| `data-*`          | Usually low risk                             | Still avoid secrets                                 |
| `aria-*`          | Usually low risk                             | Use text-safe string values                         |

---

# **10. Event Handler Safety**

Events can come from two places:

1. manual DOM listeners in your template
2. directive-bound handlers compiled after attach

`createComponent.js` itself does not inspect what your event handlers do.

---

## **10.1 Manual Listener Safety**

Bad:

```js
button.addEventListener("click", () => {
    dangerousAction(ctx.props.userInput);
});
```

Better:

```js
button.addEventListener("click", () => {
    const value = String(ctx.props.userInput || "").trim();

    if (!value) return;

    safeAction(value);
});
```

---

## **10.2 Directive Handler Safety**

The directive layer resolves directive expressions from `ctx`. For example, `r-on:click="save"` expects a `save` handler on the component context. In `createComponent.js`, methods returned from `setup().methods` are placed on `ctx.methods` and flattened onto `ctx` when there is no existing key conflict.  

That means this is the safe pattern:

```js
const FormActions = createComponent({
    name: "FormActions",

    setup(ctx) {
        return {
            methods: {
                save(event) {
                    event.preventDefault();
                    console.log("trusted component method");
                }
            }
        };
    },

    template() {
        const form = document.createElement("form");
        const button = document.createElement("button");

        button.type = "submit";
        button.textContent = "Save";
        form.setAttribute("r-on:submit.prevent", "save");
        form.appendChild(button);

        return form;
    }
});
```

---

## **10.3 Avoid Dynamic Handler Names From Untrusted Input**

Avoid:

```js
button.setAttribute("r-on:click", ctx.props.handlerName);
```

If `handlerName` is user-controlled, it can cause unexpected context lookup.

Prefer explicit mapping:

```js
const allowedHandlers = {
    save: ctx.methods.save,
    cancel: ctx.methods.cancel
};

const name = String(ctx.props.handlerName || "");
button.addEventListener("click", allowedHandlers[name] || (() => {}));
```

---

# **11. Directive Safety**

`createComponent.js` calls `compileAll(...)` after mount/hydrate.

`compileAll()` normalizes directive shorthand syntax, mounts advanced directives first, delegates to the directive registry, and returns a cleanup function. 

This is powerful, but it means directive attributes in your returned DOM can activate behavior.

---

## **11.1 Safe Directive Principle**

Only render directive attributes you intend to activate.

Do not let untrusted users control directive names or directive expressions.

---

## **11.2 Unsafe Pattern**

```js
const UnsafeDirective = createComponent({
    name: "UnsafeDirective",

    props: {
        directiveName: { default: "r-on:click" },
        directiveValue: { default: "save" }
    },

    template(ctx) {
        const button = document.createElement("button");
        button.textContent = "Run";

        // Unsafe if props are user-controlled.
        button.setAttribute(ctx.props.directiveName, ctx.props.directiveValue);

        return button;
    }
});
```

---

## **11.3 Safer Pattern**

```js
const SafeDirective = createComponent({
    name: "SafeDirective",

    setup() {
        return {
            methods: {
                save() {
                    console.log("saved");
                }
            }
        };
    },

    template() {
        const button = document.createElement("button");
        button.textContent = "Save";
        button.setAttribute("r-on:click", "save");
        return button;
    }
});
```

The directive name and expression are controlled by the component author.

---

## **11.4 Advanced Directive Caveat**

Advanced directives can involve:

* portals
* observers
* hotkeys
* scroll state
* transitions
* suspense-like behavior
* animation hooks

Those behaviors are useful, but they can observe the DOM, move content, or attach global listeners depending on the directive. `compileAll()` is the bridge that activates those directives. 

> **Warning**
> Do not allow untrusted HTML to enter the component tree with active `r-*` attributes unless you deliberately want those attributes compiled.

---

# **12. Slot Safety**

Slots are real DOM node insertion.

`fillSlots(...)` finds `<slot>` elements and inserts the nodes returned by the caller’s slot function. It does not clone, sanitize, or inspect those nodes. 

---

## **12.1 Safe Slot Pattern**

```js
Panel.mount(root, {}, {
    default: () => {
        const p = document.createElement("p");
        p.textContent = "Safe projected text";
        return [p];
    }
});
```

---

## **12.2 Unsafe Slot Pattern**

```js
Panel.mount(root, {}, {
    default: () => {
        const div = document.createElement("div");
        div.innerHTML = userControlledHtml;
        return [div];
    }
});
```

The risk is not the slot system itself.

The risk is that slot content was created unsafely.

---

## **12.3 Slot Best Practices**

* Return fresh nodes.
* Use `textContent` for untrusted text.
* Do not pass untrusted HTML through slot functions.
* Avoid slot functions that create global listeners without cleanup.
* Treat third-party slot providers as trusted code only.

---

# **13. Scoped CSS Safety**

If `definition.style` exists and the resolved root is an element, `createComponent.js` creates a runtime style scope through `styleScope(css, { mode: "attr", name: NAME })`. 

The `styleScope.js` dependency includes safety features:

* sanitizes unsafe `@import` patterns containing `javascript:`
* supports CSP nonce handling for `<style>` tags
* does not rewrite `url(...)`
* avoids rewriting external imports
* can use constructable stylesheets or fall back to `<style>` elements 

---

## **13.1 Safe CSS Pattern**

```js
const Badge = createComponent({
    name: "Badge",

    style: `
        .badge {
            display: inline-block;
            padding: 0.25rem 0.5rem;
            border-radius: 999px;
        }
    `,

    template() {
        const el = document.createElement("span");
        el.className = "badge";
        el.textContent = "Safe";
        return el;
    }
});
```

---

## **13.2 Risky CSS Pattern**

```js
const BadDynamicCss = createComponent({
    name: "BadDynamicCss",

    props: {
        imageUrl: { default: "" }
    },

    style() {
        return `
            .card {
                background-image: url("${userControlledUrl}");
            }
        `;
    },

    template() {
        return document.createElement("div");
    }
});
```

This is risky because CSS can load external resources, leak information through requests, or behave unexpectedly.

---

## **13.3 Safer CSS Variable Pattern**

Prefer controlled style properties:

```js
const ThemedCard = createComponent({
    name: "ThemedCard",

    props: {
        accent: { default: "#444" }
    },

    style: `
        .card {
            border-color: var(--accent);
        }
    `,

    template(ctx) {
        const el = document.createElement("section");
        el.className = "card";

        const stop = ctx.effect(() => {
            const accent = /^#[0-9a-f]{3,8}$/i.test(ctx.props.accent)
                ? ctx.props.accent
                : "#444";

            el.style.setProperty("--accent", accent);
        });

        ctx.onUnmount(stop);
        return el;
    }
});
```

---

# **14. Plugin Safety**

`createComponent.js` calls `_callPlugins(...)` at important lifecycle points:

* before create
* create
* after hydrate
* after mount DOM
* mounted
* before update
* updated
* before unmount
* unmounted
* error 

The plugin runtime is designed to isolate errors and provide scoped capabilities, diagnostics, and scheduler-aware execution. 

---

## **14.1 Trust Boundary**

Plugins are code.

Installing a plugin is equivalent to giving that plugin access to lifecycle data and whatever capability surface the plugin runtime exposes.

Do not install untrusted plugins.

---

## **14.2 Plugin Safety Checklist**

| Question                                                   | Safe answer |
| ---------------------------------------------------------- | ----------- |
| Is the plugin source trusted?                              | Yes         |
| Does it avoid reading secrets from props/state?            | Yes         |
| Does it clean up any listeners/timers it creates?          | Yes         |
| Does it avoid mutating component definitions unexpectedly? | Yes         |
| Does it handle errors without crashing the app?            | Yes         |
| Does it request only necessary capabilities?               | Yes         |

---

## **14.3 Important Veto Note**

The plugin runtime may support veto-like return values in some contexts, but `createComponent.js` ignores return values from its local plugin wrapper for most lifecycle calls.

So security-sensitive logic should not rely on plugin vetoes in this module alone.

Use explicit checks in your component, router, server, or authorization layer instead.

---

# **15. Provide/Inject Safety**

`provide()` / `inject()` are convenient, but they are not access control.

A child that receives `parentCtx` can access provided values by key.

---

## **15.1 Safe Use Cases**

Use provide/inject for:

* theme values
* locale
* feature flags
* service handles
* logger references
* non-sensitive configuration

---

## **15.2 Avoid Providing Secrets**

Avoid:

```js
ctx.provide("apiToken", secretToken);
```

Prefer:

```js
ctx.provide("apiClient", {
    getPublicData() {
        return fetch("/api/public").then((r) => r.json());
    }
});
```

Even then, authorization must happen server-side.

---

## **15.3 Injection Key Best Practices**

* Use stable, documented keys.
* Avoid user-controlled injection keys.
* Prefer namespaced keys for shared libraries.

```js
ctx.provide("app:theme", themeSignal);
```

---

# **16. Cleanup as Safety**

Resource cleanup is part of safety.

A component that leaks listeners, timers, observers, or effects can create:

* stale event handlers
* duplicate submissions
* memory leaks
* unexpected state mutation after teardown
* hidden privacy risks through ongoing observers

`unmount()` calls the directive cleanup function returned by `compileAll()`, unmounts style scope when present, runs local unmount hooks, and flips `isMounted` back to false. 

But manual resources remain your responsibility.

---

## **16.1 Safe Cleanup Pattern**

```js
const SafeObserver = createComponent({
    name: "SafeObserver",

    template(ctx) {
        const el = document.createElement("div");
        el.textContent = "Observed";

        const observer = new ResizeObserver(() => {
            console.log("size changed");
        });

        ctx.onMount(() => {
            observer.observe(el);
        });

        ctx.onUnmount(() => {
            observer.disconnect();
        });

        return el;
    }
});
```

---

## **16.2 Safe Effect Cleanup Pattern**

```js
const LiveText = createComponent({
    name: "LiveText",

    setup(ctx) {
        const value = ctx.signal("Ready");
        return { state: { value } };
    },

    template(ctx) {
        const el = document.createElement("p");

        const stop = ctx.effect(() => {
            el.textContent = ctx.state.value();
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

---

## **16.3 Safe Listener Cleanup Pattern**

```js
const SafeButton = createComponent({
    name: "SafeButton",

    template(ctx) {
        const button = document.createElement("button");
        button.textContent = "Click";

        const onClick = () => {
            console.log("clicked");
        };

        button.addEventListener("click", onClick);

        ctx.onUnmount(() => {
            button.removeEventListener("click", onClick);
        });

        return button;
    }
});
```

---

# **17. Accessibility Safety**

Accessibility is not only UX; it is also safety and reliability.

Interactive components should preserve keyboard behavior, semantic roles, and state indicators.

`createComponent.js` does not automatically infer ARIA state or keyboard handling for you.

---

## **17.1 Safe Toggle Button Example**

```js
const ToggleButton = createComponent({
    name: "ToggleButton",

    setup(ctx) {
        const open = ctx.signal(false);

        return {
            state: { open },
            methods: {
                toggle() {
                    open.set((v) => !v);
                }
            }
        };
    },

    template(ctx) {
        const button = document.createElement("button");
        button.type = "button";

        const onClick = () => ctx.methods.toggle();
        button.addEventListener("click", onClick);

        const stop = ctx.effect(() => {
            const open = ctx.state.open();
            button.textContent = open ? "Close panel" : "Open panel";
            button.setAttribute("aria-expanded", String(open));
        });

        ctx.onUnmount(() => {
            stop();
            button.removeEventListener("click", onClick);
        });

        return button;
    }
});
```

---

## **17.2 Accessibility Checklist**

| Pattern              | Recommendation                                               |
| -------------------- | ------------------------------------------------------------ |
| Clickable element    | Prefer `<button>` over clickable `<div>`                     |
| Toggle state         | Use `aria-expanded`, `aria-pressed`, or equivalent           |
| Hidden content       | Use `hidden`, `aria-hidden`, or directive patterns carefully |
| Keyboard shortcuts   | Document them and provide alternatives                       |
| Focus after mount    | Use `onMount()` and avoid stealing focus unexpectedly        |
| Animated transitions | Respect reduced-motion CSS where possible                    |

---

# **18. CSP Considerations**

`createComponent.js` itself does not use `eval`, `new Function`, or inline script generation.

However, the wider RawNode Reactive stack may include modules that compile templates or inject styles. For example, `styleScope.js` can inject styles and includes nonce support for `<style>` tags. 

---

## **18.1 Component-Level CSP-Friendly Practices**

Prefer:

```js
const el = document.createElement("button");
el.addEventListener("click", handler);
```

Avoid:

```js
el.setAttribute("onclick", "doSomething()");
```

Prefer static CSS:

```js
style: `.button { display: inline-flex; }`
```

Avoid generating CSS from untrusted input.

---

## **18.2 CSP Checklist**

| Concern                 | Recommendation                                                     |
| ----------------------- | ------------------------------------------------------------------ |
| Inline event attributes | Avoid them                                                         |
| `innerHTML`             | Avoid or sanitize                                                  |
| Style injection         | Configure nonce support in the style layer if your CSP requires it |
| Dynamic imports/views   | Govern through application-level CSP and trusted paths             |
| Third-party plugins     | Treat as executable code                                           |

---

# **19. Security Review Checklist for Components**

Before shipping a production component, review this table.

| Question                                                    | Safe answer |
| ----------------------------------------------------------- | ----------- |
| Does the component return strings only for text?            | Yes         |
| Are user strings written with `textContent`?                | Yes         |
| Is `innerHTML` avoided or sanitized?                        | Yes         |
| Are URLs allow-listed before assignment?                    | Yes         |
| Are directive names/expressions controlled by trusted code? | Yes         |
| Is hydration state safely serialized and validated?         | Yes         |
| Are slot nodes created safely?                              | Yes         |
| Are manual listeners removed on unmount?                    | Yes         |
| Are effects stopped on unmount?                             | Yes         |
| Are timers and observers cleaned up?                        | Yes         |
| Is scoped CSS static or sanitized?                          | Yes         |
| Are plugins trusted?                                        | Yes         |
| Are secrets kept out of props, state, and provide/inject?   | Yes         |
| Is authorization enforced server-side?                      | Yes         |

---

# **20. Common Security Mistakes**

## **20.1 Mistake: Trusting Prop Validators as Sanitizers**

```js
props: {
    html: {
        validate: (v) => typeof v === "string"
    }
}
```

This only verifies type.

It does not sanitize HTML.

---

## **20.2 Mistake: Assigning User Text to `innerHTML`**

```js
el.innerHTML = ctx.props.comment;
```

Use:

```js
el.textContent = ctx.props.comment;
```

---

## **20.3 Mistake: Letting Users Control Directive Attributes**

```js
el.setAttribute(ctx.props.directive, ctx.props.expression);
```

Use fixed directive names and trusted expressions.

---

## **20.4 Mistake: Trusting Hydration to Sanitize Markup**

Hydration attaches behavior to existing DOM.

It does not make unsafe server HTML safe.

---

## **20.5 Mistake: Providing Secrets Through Context**

```js
ctx.provide("token", token);
```

Avoid placing secrets in frontend component context.

---

## **20.6 Mistake: Forgetting Cleanup**

A leaked handler can continue acting on stale state after a component should be inactive.

Always register cleanup.

---

# **21. Safe Production Template**

This pattern is a strong default for production components:

```js
const SafeProductionComponent = createComponent({
    name: "SafeProductionComponent",

    props: {
        label: {
            default: "Open",
            validate: (v) => typeof v === "string"
        },
        href: {
            default: "#",
            validate: (v) => typeof v === "string"
        }
    },

    style: `
        .link-button {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
        }
    `,

    setup(ctx) {
        function safeUrl(value) {
            const raw = String(value || "").trim();

            try {
                const url = new URL(raw, location.href);
                if (url.protocol === "http:" || url.protocol === "https:") {
                    return url.href;
                }
            } catch {}

            return "#";
        }

        return {
            methods: { safeUrl }
        };
    },

    template(ctx) {
        const a = document.createElement("a");
        a.className = "link-button";
        a.rel = "noopener noreferrer";

        const stop = ctx.effect(() => {
            a.textContent = ctx.props.label;
            a.href = ctx.methods.safeUrl(ctx.props.href);
        });

        ctx.onUnmount(stop);

        return a;
    }
});
```

This component:

* uses text-safe rendering
* validates prop types
* allow-lists URLs
* uses static scoped CSS
* cleans up its effect
* avoids raw HTML
* avoids dynamic directive injection

---

# **22. Summary**

`createComponent.js` has a strong safety posture because it avoids dangerous defaults:

* returned strings become text nodes
* setup and template code run explicitly
* hydration attaches behavior instead of replacing markup
* directives are compiled after attach and cleaned up through `unmount()`
* scoped CSS is delegated to a runtime with import sanitization and CSP-aware behavior
* plugin errors are isolated by the plugin runtime

But the module is still a low-level, DOM-first component factory.

That means developers must still handle:

* user input validation
* URL sanitization
* unsafe HTML avoidance
* secure SSR state serialization
* plugin trust
* event cleanup
* authorization outside the client

The safest production rule is:

## **Use `textContent` for untrusted text, fixed DOM structure for markup, explicit cleanup for resources, and trusted-only opt-ins for HTML, directives, CSS, plugins, and hydration state.**

---

**Reply: “Begin Chapter 11” to continue.**
