# **RawNode Reactive — `resources/assets/js/reactive/component/plugins.js` Documentation**

*(Primary implementation: `plugins.js` )*

## **CHAPTER 10 — Security & Safety Notes**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Your Security Baseline (What This Module Does / Does Not Do)**

`plugins.js` implements a **full component plugin runtime**: scoped plugin registration, capability-scoped context (`ctx`), cooperative scheduling, error isolation, and diagnostics. It is explicitly designed to be lightweight and “build-free,” with minimal imports. 

What it **does**:

* **Isolates plugin hook failures**: individual hook calls are wrapped so exceptions are recorded instead of crashing the entire plugin pipeline. 
* **Limits what it *hands* to a plugin** via `capabilities` (ex: `"dom"`, `"router"`), by conditionally attaching `ctx.dom`, `ctx.router`, etc. 
* **Maintains bounded diagnostics** (ring buffer) to prevent unbounded memory growth from error logs. 

What it **does not** do:

* **It is not a security sandbox.** If untrusted code runs in your page/app, it can still do anything normal JavaScript can do (network, DOM, storage, global access). Capabilities only constrain the `ctx` object provided by this module, not the overall JS environment. 
* **It does not sanitize HTML** or enforce safe DOM operations. Some related utilities in the directives layer can *explicitly* bypass escaping (see `htmlUnsafe`). 
* **It does not validate routes/URLs** passed into navigation. The router bridge passes `href` through to `navigate/preload` and silently swallows errors. 

---

# **2. Trust Model: “Capabilities” Are an API-Shaping Tool, Not a Boundary**

Plugins may declare `capabilities` like `['dom','router','ws','ssr']`. The runtime uses that array to decide which sub-APIs exist on `ctx`. 

Concretely:

* If `"dom"` is not included, `ctx.dom` is `undefined`.
* If `"router"` is not included, `ctx.router` is `undefined`. 

⚠️ Important implication:
This prevents *accidental* use of a capability in a plugin, but it does **not** prevent a plugin from doing the same work by importing modules directly (or using `window`, `document`, etc.). Treat the plugin system as a **trusted extension system**, unless you add an actual sandbox at the application level.

---

# **3. DOM Surface Area: Directives, Binders, and Rebinding**

If a plugin has the `"dom"` capability, it can:

* register directives (`ctx.dom.registerDirective`)
* register binders (`ctx.dom.registerBinder`)
* “rebind” a subtree (re-run compilation + directive scanning) via `ctx.dom.rebind(root, ctx)` 

## **3.1 XSS & HTML Injection Risks**

The directives layer includes an explicit escape bypass:

* `htmlUnsafe(html)` returns `{ __htmlUnsafe: true, html: String(html) }`
* When `rbind` is used with `key === "html" || "innerHTML"`, it:

  * sets `el.innerHTML = v.html` **only if** `__htmlUnsafe === true`
  * otherwise it **escapes** and assigns as text content 

**Security rule**:

* Only use `htmlUnsafe()` on HTML that has been sanitized by a trusted sanitizer **before** it reaches the DOM.
* For any user-controlled content, prefer text binding (`textContent`) or safe attribute binding.

## **3.2 Attribute/Property Injection**

Binders (like the example plugin binder) can set attributes directly:

```js
node.setAttribute(attr.name, attr.value || "");
```

That pattern is demonstrated in the example `DirectivePlugin`. 

This is not automatically unsafe, but it becomes risky if:

* attribute values come from untrusted sources (e.g., user-provided strings),
* the attributes are security-sensitive (`href`, `src`, `style`, `on*` handlers, etc.).

**Hardening tips**:

* Validate/normalize `href` and `src` (block `javascript:` and other dangerous schemes).
* Avoid binding untrusted strings into `style` without strict allowlisting.
* Never bind untrusted content into event handler attributes (the framework generally uses directives, but binders can still mutate attributes).

## **3.3 Rebinding Can Activate “Directive-Like” Behavior on New DOM**

`ctx.dom.rebind(root, ctx)` runs:

* `compileAll(root, ctx)`
* `applyDirectivesTree(root, ctx)` 

That means if you insert or expose DOM that contains directive attributes (like `r-bind:*`, `r-on:*`, `r-link`, etc.), rebinding can “activate” them.

**Security rule**:

* Do not run `rebind()` over DOM that includes **user-generated markup** unless you are confident that markup cannot introduce dangerous attributes or trigger privileged handlers.

---

# **4. Router Surface Area: Navigation and Preload Are “Thin Bridges”**

With `"router"` capability, `ctx.router` exposes:

* `navigate(href, opts)` → calls internal `_nav(href, opts)` inside try/catch
* `preload(href)` → calls internal `_preload(href)`
* `createRouter` (the router factory) 

The router module exports these functions from the router layer. 

## **4.1 URL / Route Validation Is Your Responsibility**

Because `navigate/preload` do not validate the `href` and swallow errors (`catch {}`), you should enforce your own rules:

* Only allow internal paths (e.g. `"/settings"`) unless you explicitly support external navigation.
* If external URLs are supported, validate protocol and hostname allowlists.
* Log and monitor suspicious navigation attempts (especially if plugin-provided).

## **4.2 Link Directive Behavior**

The directives layer provides router helpers like `rlink()` which:

* prevents default navigation for normal clicks,
* then calls `router.navigate(href, { replace })`. 

That makes it easy to create SPA-like navigation, but again: **treat `href` as untrusted** when it can be influenced by user input.

---

# **5. Global Exposure Risk: `RawNodeReactive.ComponentPlugins`**

This module attaches a `ComponentPlugins` API to a global `RawNodeReactive` object (non-enumerable, but still accessible):

* `register`, `unregister`, `enable`, `disable`, `use`, `withPlugins`, diagnostics, etc. 

**Security implication**:

* If an attacker can run JS in your page (XSS or malicious third-party script), they could call `RawNodeReactive.ComponentPlugins.register(...)` to install a plugin that exfiltrates data or manipulates behavior.

**Hardening tips**:

* Treat “no untrusted JS execution” as a core guarantee (CSP + careful templating + dependency hygiene).
* Avoid loading unknown third-party scripts in production.
* If you have a build step, consider shipping a version of the bundle where this UMD/global attachment is removed or gated (organizational choice; the module currently always attaches).

---

# **6. Diagnostics Can Leak Sensitive Data (Treat as Confidential)**

The runtime records errors in a bounded array (`DIAG.errors`) with:

* timestamp
* plugin name
* hook name
* error message
* stack trace (if present) 

And `getPluginDiagnostics()` returns those errors plus perf counters. 

**Security rule**:

* Do not expose `getPluginDiagnostics()` output to untrusted clients/users.
* Be mindful of logging: stack traces and messages can include tokens, routes, user IDs, or other sensitive values.

---

# **7. Error Isolation Improves Availability, But Can Hide Faults**

Hook execution is protected:

* Hook exceptions are caught
* The error is recorded
* If the plugin has `onError`, it is called (also protected) 

Scheduler tasks are also protected similarly:

* Task exceptions are caught
* Recorded with `{ hook: "schedule", plugin, tag }` metadata 

**Operational best practice**:

* In production, periodically sample diagnostics (or wire them into internal monitoring).
* In development/staging, consider failing fast when diagnostics show errors (organizational policy), because the runtime itself will continue after failures.

---

# **8. Scheduler Safety: Don’t Schedule Work You Can’t Cancel**

`ctx.schedule(fn, opts)` queues tasks into `high/normal/low` lanes and drains them within a time budget. 

Observations:

* There is **no built-in cancellation token** in the scheduler API.
* If a component unmounts, a scheduled task might still run unless *your plugin* guards against it.

**Safe patterns**:

* In `onMount`, keep a local flag like `let alive = true;` and flip it in `onUnmount` disposer; have scheduled tasks check `alive` before doing anything.
* Keep scheduled tasks idempotent and defensive (check `el.isConnected`, check instance state).
* Avoid scheduling functions that capture secrets or references you wouldn’t want hanging around longer than necessary.

---

# **9. SSR/Hydration Hooks: Be Careful With HTML and User Data**

The runtime lists SSR/hydration-related hooks among known hooks (`onSSRRender`, `onHydrateStart`, `onHydrateEnd`). 

Even if your app uses SSR:

* SSR HTML strings frequently contain user-specific content.
* Plugins that log or transmit SSR HTML create **data leakage risk**.

**Rules for SSR-facing plugins**:

* Never log full HTML responses in production.
* Never send SSR HTML to third-party analytics by default.
* Apply the same sanitization rules to any HTML injection as in DOM rendering (see `htmlUnsafe`). 

---

# **10. Security Checklist for Production Use**

Use this as a go/no-go list:

* ✅ Only install plugins you trust (same trust level as app code).
* ✅ Avoid `htmlUnsafe()` except with a real sanitizer pipeline. 
* ✅ Validate/normalize any plugin-driven navigation targets. 
* ✅ Treat diagnostics output as sensitive and keep it internal. 
* ✅ Add guards around scheduled work (no cancellation is built in). 
* ✅ Don’t `rebind()` user-generated DOM. 
* ✅ Minimize global exposure to untrusted scripts (CSP + no untrusted third-party JS). 

---

**Reply: “Begin Chapter 11” to continue.**
