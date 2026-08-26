Yep — we can make the **template syntax fully isomorphic** (support both `{{$var}}` and `{{var}}`) and wire the **missing server endpoint** for hydration modules so the SSR → hydrate path always works, while keeping the controller/userland code unchanged.

Below are the concrete patches (Anchor/Action/Payload) to apply.

---

## 1) Wire the server endpoint for hydration modules (+ dev JIT template serving)

### File: `src/foundation/providers/ViewServiceProvider.js`

**Anchor: Locate this exact block:**

```js
        // Bind View Engine
        this.app.singleton("view", () => {
```

**Action: Insert before it:**

**Payload:**

```js
        // ---------------------------------------------------------------------
        // RawNode Reactive / Isomorphic endpoints
        // ---------------------------------------------------------------------
        // 1) Hydration view modules (SSR -> hydrate):
        //    createBladeSsrRenderer() points to: /__rnv__/views/<view>.rnv.js
        //
        // 2) Dev-only: raw templates for client JIT (ViewLoader):
        //    ViewLoader fetches: /resources/views/<view>.rnv (URI-encoded view name)
        //
        // These are registered here so SSR + hydrate works with zero userland wiring.
        const router = this.app.resolve("router");
        const isProdEnv =
            process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";

        // Fast ETag hash (FNV-1a 32-bit)
        const _fnv1a32 = (str) => {
            let h = 0x811c9dc5;
            for (let i = 0; i < str.length; i++) {
                h ^= str.charCodeAt(i);
                h = Math.imul(h, 0x01000193);
            }
            return h >>> 0;
        };

        // Serve compiled hydration modules:
        // GET /__rnv__/views/<encodeURIComponent(viewName)>.rnv.js
        router.get("/__rnv__/views/:file", async (req, res) => {
            const raw = req.params?.file ?? "";
            let decoded = "";
            try {
                decoded = decodeURIComponent(String(raw));
            } catch {
                decoded = String(raw);
            }

            if (!decoded.endsWith(".rnv.js")) {
                res.status(404);
                return res.send("Not Found");
            }

            const viewName = decoded.slice(0, -".rnv.js".length);

            // Basic traversal guards (viewName is a logical name; allow "/" only if encoded)
            if (!viewName || viewName.includes("..") || viewName.includes("\0")) {
                res.status(404);
                return res.send("Not Found");
            }

            try {
                const view = this.app.resolve("view");

                // Force hydrate-capable DOM module output
                const code = await view.clientModule(viewName, {
                    compiler: "ir-dom",
                    hydrate: true,
                });

                const etag = `W/"${code.length.toString(36)}-${_fnv1a32(code).toString(36)}"`;
                const inm = req.header("if-none-match");
                if (inm && inm === etag) {
                    res.status(304);
                    res.header("ETag", etag);
                    return res.end();
                }

                res.header("Content-Type", "application/javascript; charset=utf-8");
                res.header("Cache-Control", "public, max-age=0, must-revalidate");
                res.header("ETag", etag);
                return res.send(code);
            } catch {
                res.status(404);
                return res.send("Not Found");
            }
        });

        // Dev-only: serve raw view source for client-side JIT compilation
        // GET /resources/views/<encodeURIComponent(viewName)>.rnv
        if (!isProdEnv) {
            const viewsRoot = path.resolve(viewPath);

            router.get("/resources/views/:file", async (req, res) => {
                const raw = req.params?.file ?? "";
                let decoded = "";
                try {
                    decoded = decodeURIComponent(String(raw));
                } catch {
                    decoded = String(raw);
                }

                // Only allow known template extensions
                const allowed =
                    decoded.endsWith(".rnv") ||
                    decoded.endsWith(".rp.php") ||
                    decoded.endsWith(".blade.php") ||
                    decoded.endsWith(".php");

                if (!allowed) {
                    res.status(404);
                    return res.send("Not Found");
                }

                // Prevent traversal
                if (decoded.includes("..") || decoded.includes("\\") || decoded.startsWith("/")) {
                    res.status(404);
                    return res.send("Not Found");
                }

                const abs = path.resolve(viewsRoot, decoded);

                // Ensure abs stays inside viewsRoot
                if (!abs.startsWith(viewsRoot + path.sep) && abs !== viewsRoot) {
                    res.status(404);
                    return res.send("Not Found");
                }

                try {
                    const st = await stat(abs);
                    if (!st.isFile()) {
                        res.status(404);
                        return res.send("Not Found");
                    }

                    const content = await readFile(abs, "utf8");
                    res.header("Content-Type", "text/plain; charset=utf-8");
                    res.header("Cache-Control", "no-store");
                    return res.send(content);
                } catch {
                    res.status(404);
                    return res.send("Not Found");
                }
            });
        }
```

What this gives you immediately:

* SSR hydrate modules are always accessible at `/_ _rnv_ _/views/<view>.rnv.js`
* The JIT fallback (`ViewLoader`) can fetch view sources in dev without additional static wiring
* No controller changes required

---

## 2) Make `res.render()` optionally emit SSR+hydrate state automatically (no userland changes)

This is what makes SSR/isomorphic “just happen” from normal server controllers (while still being opt-in via env/config).

### File: `src/http/Response.js`

**Anchor: Locate this exact block:**

```js
    async render(viewName, data = {}) {
        const view = this.app.resolve("view");
        const sharedData = { ...this._shareData, ...data };
        const html = await view.render(viewName, sharedData);

        // since the front end uses dynamic scripts, we need to set the CSP header
        // allow unsafe-inline and unsafe-eval
        // but you should use a nonce in production
        // and remove unsafe-inline and unsafe-eval
        // this is just for development
        const csp = [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
            "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net",
            "img-src 'self' data: https:",
            "connect-src 'self' ws: wss:",
            "frame-src 'self'"
        ].join("; ");

        this.raw.setHeader('Content-Security-Policy', csp);

        this.end(html);
    }
```

**Action: Replace it with:**

**Payload:**

```js
    async render(viewName, data = {}) {
        const view = this.app.resolve("view");
        const sharedData = { ...this._shareData, ...data };

        // Enable SSR+hydrate injection with either:
        // - config keys (if present): reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = isoObj.bootModuleUrl === false ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = isoObj.autoBoot !== false;
            const compiler = String(isoObj.compiler || isoObj.viewCompiler || "ir-dom");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;

            // SSR render with hydration markers
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });

            // State payload (avoid serializing helper fns by using only user data + __rn)
            const payloadCtx =
                (data && typeof data === "object" && !Array.isArray(data))
                    ? { ...data, __rn: rnMeta }
                    : { value: data, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            // Optional modulepreload hints
            if (isoObj.preload !== false) {
                const preload = (href) =>
                    `<link rel="modulepreload" href="${_escapeAttr(href)}">`;

                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const headClose = html.indexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }
        } else {
            html = await view.render(viewName, sharedData);
        }

        // CSP (dev-friendly; tighten in production w/ nonce)
        const csp = [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
            "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net",
            "img-src 'self' data: https:",
            "connect-src 'self' ws: wss:",
            "frame-src 'self'"
        ].join("; ");

        this.raw.setHeader("Content-Security-Policy", csp);
        this.end(html);
    }
```

Now you can enable isomorphic “automatically” by setting:

* `RAWNODE_ISOMORPHIC=1` (or config if you already have it)

---

## 3) Ensure the View engine’s `clientModule()` supports compiler overrides cleanly

### File: `src/view/index.js`

**Anchor: Locate this exact block:**

```js
  async clientModule(viewName) {
    const loadOpts = { compiler: 'ir', target: 'dom', hydrate: true };
    return await load(viewName, this.root, loadOpts);
  }
```

**Action: Replace it with:**

**Payload:**

```js
  async clientModule(viewName, opts = {}) {
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

    // Prefer instance compiler unless overridden.
    const preferred = (opts && opts.compiler != null) ? String(opts.compiler) : this.compiler;
    const compiler = (preferred && preferred.startsWith('ir')) ? preferred : 'ir';

    // Client modules are typically hydrate-capable; keep hydrate on by default.
    const hydrate = (opts && hasOwn(opts, 'hydrate')) ? !!opts.hydrate : true;

    const loadOpts = { compiler, target: 'dom', hydrate };
    return await load(viewName, this.root, loadOpts);
  }
```

This makes the `/__rnv__/views/...` endpoint stable even if you vary compiler settings.

---

## 4) Fix Reactive JIT compiler scoping + define the missing RESERVED/GLOBALS (keeps `$var` and `var` equivalent)

### File: `resources/assets/js/reactive/compiler/Compiler.js`

### 4.1 Add RESERVED/GLOBALS sets

**Anchor: Locate this exact block:**

```js
'use strict';

// resources/assets/js/reactive/compiler/Compiler.js
```

**Action: Insert after it:**

**Payload:**

```js
const RESERVED = new Set([
    "true", "false", "null", "undefined", "NaN", "Infinity",
    "this", "ctx", "globalThis", "window", "document",
    "new", "typeof", "instanceof", "in", "of", "void", "delete",
    "return", "await", "async", "throw", "try", "catch", "finally",
]);

const GLOBALS = new Set([
    "Math", "Date", "String", "Number", "Boolean", "Object", "Array", "JSON",
    "console", "Intl", "BigInt", "Symbol", "Map", "Set", "WeakMap", "WeakSet",
    "RegExp", "Error", "Promise", "URL", "URLSearchParams", "process",
]);
```

### 4.2 Fix `@foreach` scope tracking (so `$item` becomes `item` locally without breaking)

**Anchor: Locate this exact block:**

```js
    compileForeach(node, buffer) {
        const [arrStr, itemStr] = node.args.split(' as ').map(s => s.trim());
        const list = this.unwrap(this.transform(arrStr));

        buffer.push(`(${list} || []).forEach((${itemStr}, i) => {`);

        // Push local variable name to scopeStack so transform doesn't prefix it
        this.scopeStack.push(itemStr);

        this.processNodes(node.children, buffer);

        this.scopeStack.pop();

        buffer.push(`});`);
    }
```

**Action: Replace it with:**

**Payload:**

```js
    compileForeach(node, buffer) {
        const src = String(node.args || "");
        const parts = src.split(/\s+as\s+/i);

        const arrStr = (parts[0] || "").trim();
        const rhs = (parts[1] || "").trim();

        if (!arrStr || !rhs) return;

        let keyStr = null;
        let valStr = rhs;

        // Support: @foreach(list as key => value)
        if (rhs.includes("=>")) {
            const tmp = rhs.split("=>");
            keyStr = (tmp[0] || "").trim();
            valStr = tmp.slice(1).join("=>").trim();
        }

        const valJs = valStr.startsWith("$") ? valStr.slice(1) : valStr;
        const keyJs = keyStr
            ? (keyStr.startsWith("$") ? keyStr.slice(1) : keyStr)
            : "i";

        const list = this.unwrap(this.transform(arrStr));

        // Track locals as a Set (needed by transform() which expects .has())
        const scope = new Set();
        if (valJs) {
            scope.add(valJs);
            scope.add("$" + valJs);
        }
        if (keyJs) {
            scope.add(keyJs);
            scope.add("$" + keyJs);
        }

        buffer.push(`(${list} || []).forEach((${valJs}, ${keyJs}) => {`);

        this.scopeStack.push(scope);
        this.processNodes(node.children, buffer);
        this.scopeStack.pop();

        buffer.push(`});`);
    }
```

### 4.3 Fix `@error` scope tracking (so `$message` is local and can be referenced as `$message` or `message`)

**Anchor: Locate this exact block:**

```js
        // 🔥 FIX: Register $message as local so transform() doesn't prefix it with ctx.
        this.scopeStack.push('$message');
        this.processNodes(node.children, buffer);
        this.scopeStack.pop();
```

**Action: Replace it with:**

**Payload:**

```js
        // Register message as local (supports both $message and message)
        this.scopeStack.push(new Set(["message", "$message"]));
        this.processNodes(node.children, buffer);
        this.scopeStack.pop();
```

This makes the Reactive JIT compiler’s behavior match SSR/isomorphic expectations:

* `{{$user.name}}` and `{{user.name}}` both work
* locals from `@foreach` and `@error` don’t get incorrectly rewritten to `ctx.*`

---

## 5) Make ViewLoader work with nested view names by URI-encoding (matches your `/__rnv__/views` strategy)

### File: `resources/assets/js/reactive/core/ViewLoader.js`

**Anchor: Locate this exact block:**

```js
        const candidates = [
            `/resources/views/${name}.rnv`,
            `/resources/views/${name}.rp.php`,
        ];
```

**Action: Replace it with:**

**Payload:**

```js
        const safe = encodeURIComponent(name);

        const candidates = [
            `/resources/views/${safe}.rnv`,
            `/resources/views/${safe}.rp.php`,
        ];
```

Now `components/button` won’t become a multi-segment URL that breaks routing; it becomes a single segment (`components%2Fbutton`).

---

## 6) (Optional but recommended) Make the legacy renderer accept `$var` and `var` interchangeably

If you still use `resources/assets/js/app/src/renderer/view.js` anywhere, this removes the remaining mismatch.

### File: `resources/assets/js/app/src/renderer/view.js`

**Anchor: Locate this exact block:**

```js
function evaluate(expr, context) {
    try {
        const keys = Object.keys(context);
        const values = Object.values(context);
        const fn = new Function(...keys, `return ${expr};`);
        return fn(...values);
    } catch (e) {
        console.error(`[View] Eval Error in "{{ ${expr} }}":`, e.message);
        return "";
    }
}
```

**Action: Replace it with:**

**Payload:**

```js
function buildEvalArgs(context) {
    const ctx = (context && typeof context === "object") ? context : {};
    const keys = [];
    const values = [];
    const seen = new Set();

    const isValid = (k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k);

    const add = (k, v) => {
        if (!k || !isValid(k) || seen.has(k)) return;
        seen.add(k);
        keys.push(k);
        values.push(v);
    };

    for (const k of Object.keys(ctx)) {
        const v = ctx[k];

        // original key
        add(k, v);

        // alias: support both $foo and foo
        if (k[0] === "$") add(k.slice(1), v);
        else add("$" + k, v);
    }

    return { keys, values };
}

function evaluate(expr, context) {
    try {
        const { keys, values } = buildEvalArgs(context);
        const fn = new Function(...keys, `return (${expr});`);
        return fn(...values);
    } catch (e) {
        console.error(`[View] Eval Error in "{{ ${expr} }}":`, e.message);
        return "";
    }
}
```

And if you want events to also benefit from aliasing:

**Anchor: Locate this exact block:**

```js
                                const fn = new Function(...Object.keys(context), '$event', `return ${handlerExpr}`);
                                fn(...Object.values(context), e);
```

**Action: Replace it with:**

**Payload:**

```js
                                const { keys, values } = buildEvalArgs(context);
                                const fn = new Function(...keys, "$event", `return (${handlerExpr});`);
                                fn(...values, e);
```

---

# What you get after these patches

* **Templates are truly isomorphic**: `{{$user.name}}` and `{{user.name}}` work in:

  * server SSR (RawView)
  * client hydration modules
  * client JIT fallback (Reactive compiler)
* **Hydration modules always load** because the server finally serves:

  * `/__rnv__/views/<view>.rnv.js`
* **JIT fallback works in dev** because the server serves:

  * `/resources/views/<view>.rnv` (URI-encoded)
