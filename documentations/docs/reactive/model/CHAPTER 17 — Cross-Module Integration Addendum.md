# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 17 — Cross-Module Integration Addendum**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents how `Model.js` fits into the wider RawNode Reactive runtime **without expanding the scope of the module documentation**.

`Model.js` remains the source of truth for:

* endpoint-backed records
* raw-object model caching
* identity-map reuse
* dirty tracking
* route-key helpers
* CRUD operations
* `Store.param()` binding through `Model.bindParam()`

Other modules are referenced here only as **integration boundaries**. They are not documented in full.

> **Scope Rule**
> This chapter explains how `Model.js` can cooperate with Store, router, reactivity, views, directives, components, persistence, and hydration. It does **not** redefine those modules as part of the `Model.js` API.

`Model.js` imports the default Store from `./Store.js`, uses `store.models` by default when available, and explicitly states that cache entries are raw JSON objects rather than model instances.  The provided `Store.js` exposes the dedicated `models` cache and the `param(...)` resolver system that `Model.bindParam()` integrates with. 

---

# **2. Integration Map**

At a high level, `Model.js` sits between application data and the rest of the frontend runtime.

```text
HTTP API / custom fetcher
          │
          ▼
      Model.request()
          │
          ▼
   raw payload normalization
          │
          ▼
      Model.upsert()
          │
          ▼
   Store models cache
          │
          ├── persistence / broadcast / live sync
          │
          ├── route param resolution
          │
          └── reactive selectors
          │
          ▼
      Model.from()
          │
          ▼
 live Model instance
          │
          ├── controllers / route handlers
          ├── views / templates
          ├── components
          ├── directives
          └── user interaction flows
```

The integration model is intentionally simple:

```txt
Store owns cache infrastructure.
Model owns record semantics.
Router owns navigation.
Views/directives/components own rendering.
```

---

# **3. Store Integration**

The Store is the most important direct dependency of `Model.js`.

`Model.js` imports:

```js
import { store as defaultStore } from './Store.js';
```

Then resolves its active cache with:

```js
static getCache() {
  return this.cache || this.getStore().models || this.getStore().cache;
}
```

That means `Model` prefers:

1. an explicit model-specific `static cache`
2. the Store’s dedicated `models` cache
3. the Store’s general `cache`

---

## **3.1 Default model cache**

The provided `Store.js` creates a dedicated `models` cache for model data:

```js
this.models = createCache({
  maxSize: 500,
  ttl: 10 * 60 * 1000,
  persist: true,
  persistKey: 'app_models',
  broadcast: true,
});
```

This makes the default model cache suitable for:

* raw record persistence
* cross-tab broadcast
* TTL-based model freshness
* model-level route-key indexes

The important model-side rule still holds:

> **Model cache entries are raw JSON-like objects, not live model instances.**

---

## **3.2 Store param resolvers**

The provided Store supports model-like param transforms through:

```js
store.param(name, loader, opts)
```

and reverse serialization through:

```js
store.serializeParam(name, value)
```

`Model.bindParam()` uses this surface to connect route values to model loading.

Example:

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

This registers a Store param named `"doc"` that resolves incoming route values through:

```js
Doc.findByRouteKey(raw, { ttlMs })
```

---

## **3.3 Why `bindParam()` disables Store-level model caching**

`Model.bindParam()` intentionally passes:

```js
cache: "none"
```

into `Store.param(...)`.

This is not an optimization detail. It is a correctness decision.

Without that, Store param resolution could cache **live model instances** in Store-level persistence or broadcast layers. `Model.js` avoids that and keeps model caching under its own raw-object `upsert()` pipeline.

```text
Route param value
      │
      ▼
Store resolver
      │
      ▼
Model.findByRouteKey()
      │
      ▼
Model.upsert(raw)
      │
      ▼
raw object in store.models
```

---

# **4. Router Integration**

`Model.js` does not import the router.

Its router compatibility is convention-based.

The two key instance methods are:

```js
model.getRouteKey()
model.toRouteKey()
```

`getRouteKey()` returns:

```js
routeKey() ?? id()
```

and `toRouteKey()` is an alias.

---

## **4.1 Reverse route serialization**

A router or URL builder can serialize a model by checking:

```js
if (typeof value.toRouteKey === "function") {
  return value.toRouteKey();
}
```

The provided Store’s `serializeParam(...)` also falls back to model-style serialization hooks when no explicit param rule exists. 

Example:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = Doc.from({
  id: 1,
  slug: "intro-to-rawnode",
  title: "Intro"
});

console.log(doc.toRouteKey());
// "intro-to-rawnode"
```

---

## **4.2 Route param resolution**

A route system can resolve params through Store:

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});

const doc = await store.resolveParam("doc", "intro-to-rawnode");
```

This pattern keeps route handlers clean:

```js
async function showDoc(ctx) {
  const doc = await store.resolveParam("doc", ctx.params.slug);

  return {
    doc
  };
}
```

---

## **4.3 Integration with the client router**

The provided router public surface exports `createRouter`, `navigate`, `preload`, `Link`, and route signals such as `useRoute`, `useParams`, and `useQuery`. 

`Model.js` does not call those APIs directly.

A typical integration uses the router to obtain route params, then uses `Model.findByRouteKey()` or Store param resolution to load the model.

```js
import { useRoute } from "../router/router.js";
import { Model } from "../core/Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const route = useRoute();

async function loadCurrentDoc() {
  const r = route?.();
  const slug = r?.params?.slug;

  if (!slug) return null;

  return await Doc.findByRouteKey(slug);
}
```

> **Note**
> The route signal APIs belong to the router. `Model.js` only provides the model loading and route-key serialization side.

---

# **5. Reactivity Integration**

`Model.js` does not import the reactive engine directly.

Its reactive integration happens through the cache.

The model exposes:

```js
Model.select(id)
```

This wraps the active cache’s `select(key)` result and converts raw cache values into model instances.

```js
const selectedDoc = Doc.select(1);

const doc = selectedDoc();
```

The reactivity behavior depends on the cache implementation. `Model.js` adapts the selected value shape; it does not implement the reactive graph itself.

---

## **5.1 Using model selectors with effects**

The reactivity modules provide signal/effect primitives and a cooperative scheduler. The core reactivity source exports primitives such as `signal`, and the effect shim exposes `signal`, `computed`, `memo`, `effect`, `batch`, `onCleanup`, `deferEffects`, `subscribe`, and related helpers.  

A model selector can be read inside an effect-like system:

```js
import { effect } from "../libs/effect-shim.js";

const selectedDoc = Doc.select(1);

effect(() => {
  const doc = selectedDoc();

  titleEl.textContent = doc
    ? doc.get("title", "Untitled")
    : "Loading...";
});
```

The important boundary:

```txt
effect() tracks reactive reads.
cache.select() supplies a reactive getter.
Model.select() converts raw value → model instance.
```

---

## **5.2 Avoid repeated selector reads**

Because `Model.select(id)` converts raw cache values through `from()`, read it once per render/effect pass.

Good:

```js
effect(() => {
  const doc = selectedDoc();

  titleEl.textContent = doc?.get("title", "") || "";
  slugEl.textContent = doc?.get("slug", "") || "";
});
```

Avoid:

```js
effect(() => {
  titleEl.textContent = selectedDoc()?.get("title", "") || "";
  slugEl.textContent = selectedDoc()?.get("slug", "") || "";
});
```

The second version can perform duplicate model materialization work.

---

# **6. View and Template Integration**

`Model.js` is compatible with RawNode’s Blade-like view system because model instances expose ordinary methods and proxy-backed attributes.

The view/compiler side is external.

The provided `ViewLoader.js` normalizes view names, loads precompiled views when available, and falls back to fetching and compiling template files in development.  The `Engine.js` / VanillaBlade runtime prepares view context, escapes values, handles safe HTML wrappers, and hydrates server-provided state into its store setup. 

---

## **6.1 Passing models into views**

A controller or route handler can pass a model instance as context:

```js
const doc = await Doc.findByRouteKey("intro");

await engine.render("docs.show", {
  doc
});
```

Then a view context can access:

```js
doc.title
doc.slug
doc.getRouteKey()
```

depending on how the template compiler/proxy layer exposes values.

---

## **6.2 Safer serialization for SSR payloads**

When server-rendering or embedding hydration state, serialize only safe fields.

Risky:

```js
window.__RAWNODE_STATE__ = {
  doc: doc.toJSON()
};
```

Safer:

```js
window.__RAWNODE_STATE__ = {
  doc: {
    id: doc.id(),
    slug: doc.get("slug"),
    title: doc.get("title")
  }
};
```

Why?

`toJSON()` serializes all top-level `_attrs` fields. That is correct for model payloads, but may be too broad for public hydration state.

---

## **6.3 Hydrating preloaded model data**

When the server provides raw JSON state, hydrate the model layer with `upsert()`.

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "doc": {
    "id": 1,
    "slug": "intro",
    "title": "Intro"
  }
}
</script>

<script type="module">
  import { Model } from "/resources/assets/js/reactive/core/Model.js";

  class Doc extends Model {
    static endpoint = "/api/docs";
    static routeKeyName = "slug";
  }

  const state = JSON.parse(
    document.getElementById("__RAWNODE_STATE__").textContent || "{}"
  );

  const doc = Doc.upsert(state.doc);

  console.log(doc.title);
</script>
```

This keeps hydration aligned with the raw-cache rule.

---

# **7. Directives and DOM Binding Integration**

`Model.js` does not compile directives.

But model instances can be used as values in directive contexts.

The directives layer provides a registry, `applyDirectivesTree(...)`, core directives, directive parsing, cleanup tracking, and scheduler policy controls.  The `directives-on-bind.js` module provides `ron(...)`, `rbind(...)`, `disposeOnBind(...)`, event modifiers, non-blocking scheduling, and binding registries. 

---

## **7.1 Binding model attributes**

Given a model:

```js
const doc = await Doc.find(1);
```

A context can expose it:

```js
const ctx = {
  doc,
  title: () => doc.get("title", "")
};
```

Then a directive binding system can bind `title` to the DOM.

Conceptually:

```html
<h1 r-bind:textContent="title"></h1>
```

The directive owns DOM binding.

The model owns attribute state.

---

## **7.2 Updating a model from input**

A directive or event handler can call model methods:

```js
const ctx = {
  doc,

  updateTitle(event) {
    doc.set("title", event.target.value);
  },

  async saveDoc() {
    if (doc.isDirty()) {
      await doc.save();
    }
  }
};
```

Conceptual template:

```html
<input r-on:input="updateTitle">
<button r-on:click="saveDoc">Save</button>
```

This keeps the architecture clean:

```text
Directive handles event.
Model mutates record state.
save() persists remotely.
```

---

## **7.3 Cleanup boundary**

Directive cleanup belongs to the directive/DOM layer.

Model identity cleanup belongs to the model layer.

For example:

```js
const unbind = applyDirectivesTree(root, ctx);

// later
unbind();
Doc.forgetIdentity(doc.id());
```

These are separate operations.

`unbind()` removes directive effects/listeners.

`forgetIdentity()` removes the live model instance from the model identity map.

---

# **8. `html.js` Template Integration**

The `html.js` module builds cached template plans, escapes text by default, supports explicit raw HTML through `htmlUnsafe(...)`, and wires dynamic holes through effects/directive compilation. 

`Model.js` can be used with `html.js` by passing model values into template expressions.

---

## **8.1 Safe text rendering**

```js
import { html } from "../libs/html.js";

const doc = await Doc.find(1);

const node = html`
  <article>
    <h1>${doc.get("title", "Untitled")}</h1>
    <p>${doc.get("summary", "")}</p>
  </article>
`;
```

The model provides data.

The template module decides how values become DOM/text.

---

## **8.2 Do not render model HTML blindly**

Avoid:

```js
html`
  <article>
    ${htmlUnsafe(doc.get("body_html"))}
  </article>
`;
```

unless `body_html` is trusted or sanitized.

`Model.js` does not sanitize HTML fields.

---

# **9. Component Integration**

Components can use `Model` instances as props, state values, or data loaded during setup.

The component factory module imports reactive primitives, the Live DOM adapter, directive compilation, plugin hooks, and style scoping. It exposes a component creation path built around `createComponent(...)`.  The component index module re-exports `createComponent`, a legacy `component` shim, `mount`, `slot`, `html`, and web component helpers. 

---

## **9.1 Passing a model as a prop**

```js
const DocCard = createComponent({
  name: "DocCard",

  props: {
    doc: {}
  },

  template(ctx) {
    const doc = ctx.props.doc;

    return html`
      <article>
        <h2>${doc.get("title", "Untitled")}</h2>
      </article>
    `;
  }
});
```

The component owns rendering.

The model owns data lifecycle.

---

## **9.2 Loading a model before mounting**

```js
const doc = await Doc.findByRouteKey("intro");

mount(DocCard, "#app", {
  doc
});
```

This is the simplest integration path.

---

## **9.3 Loading inside component setup**

A component may also load data during setup if its lifecycle supports async workflows, but that behavior belongs to the component module.

A safe model-side pattern is:

```js
const doc = await Doc.find(id);
```

or:

```js
const doc = await Doc.findByRouteKey(slug);
```

Then store the result in the component’s own reactive state or render context.

---

# **10. Live DOM / Hydration Integration**

The Live DOM adapter bridges RawNode Reactive to DOM morphing and directive hydration. It exposes `createLiveDomAdapter(...)`, can hydrate existing DOM, apply directives, and morph roots with non-blocking scheduling. 

`Model.js` integrates with this indirectly through raw hydration payloads and view/component contexts.

---

## **10.1 SSR to model cache to hydrated UI**

```text
Server renders HTML
        │
        ├── embeds safe raw JSON state
        │
        ▼
Client reads state
        │
        ▼
Model.upsert(raw)
        │
        ▼
Store models cache receives raw object
        │
        ▼
View/component/directive hydration reads model instance
```

Example:

```js
const doc = Doc.upsert(state.doc);

await adapter.hydrate(container, {
  doc
});
```

The adapter owns DOM hydration.

The model owns record materialization.

---

## **10.2 Hydration gotcha**

Hydrating the DOM does not automatically clear or reset model identity maps.

On hard session boundaries, do both:

```js
Doc.clearIdentityMap();
Doc.getCache().clear?.();
```

This is especially important after logout or tenant switching.

---

# **11. Persistence and IndexedDB Integration**

`Model.js` does not directly import IndexedDB persistence.

Persistence is a cache concern.

The Store and cache stack may use persistence drivers. The storage/persistence modules provide IndexedDB-oriented drivers and environment guards, including fallback behavior when IndexedDB is unavailable.  

Because the default Store’s `models` cache is configured with persistence and broadcast behavior, model records may outlive the current page session unless cache policy is changed. 

---

## **11.1 Ordinary model persistence**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static cacheTtlMs = 60_000;
}
```

This allows the default model cache to handle persistence policy.

---

## **11.2 Sensitive model isolation**

For sensitive records, override `static cache`.

```js
function createVolatileCache() {
  const map = new Map();

  return {
    get: (key) => map.get(String(key)),
    set: (key, value) => {
      map.set(String(key), value);
      return value;
    },
    del: (key) => map.delete(String(key)),
    has: (key) => map.has(String(key)),
    select: (key) => () => map.get(String(key)),
    subscribe: () => () => {},
    clear: () => map.clear()
  };
}

class SessionModel extends Model {
  static endpoint = "/api/session";
  static cache = createVolatileCache();
  static useProxy = false;
}
```

This keeps sensitive model data out of the default persistent model cache.

---

# **12. Live Sync Integration**

`Model.js` does not sync records across devices by itself.

The provided Store can enable live sync through `attachLiveSyncedCache(...)`, and the live-sync module publishes cache set/delete/clear patches through `RawNode.Live` rooms while avoiding echo loops with an origin ID. 

If the active model cache participates in live sync, the model identity map can react through cache subscriptions when identity `subscribe` is enabled.

```text
Remote cache update
        │
        ▼
cache.set(model key, raw)
        │
        ▼
identity subscription
        │
        ▼
_identityHydrate(raw)
        │
        ▼
live model instance updated
```

---

## **12.1 Dirty preservation during live updates**

By default:

```js
Model.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

If a live-synced cache update arrives while the local instance is dirty, `_identityHydrate()` preserves dirty keys and updates only non-dirty keys.

This is excellent for edit forms.

For server-authoritative state, disable dirty preservation:

```js
PermissionState.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

---

# **13. Compiler, Parser, and Lexer Integration**

`Model.js` does not compile templates.

The RawNode template pipeline is external.

The `Lexer.js` tokenizes template strings into tokens such as text, interpolation, raw interpolation, component tags, and directives.  The `Parser.js` turns tokens into an AST with nodes such as `ROOT`, `TEXT`, `INTERPOLATION`, `RAW_INTERPOLATION`, `COMPONENT`, and `DIRECTIVE`.  The `Compiler.js` compiles the AST into render code and contains logic for expression handling, props parsing, globals, scope tracking, and escaping. 

Model values may appear in the view context that templates read from, but the compiler does not become part of the model API.

---

## **13.1 Recommended boundary**

Good:

```js
const doc = await Doc.find(1);

return engine.render("docs.show", {
  doc
});
```

Avoid documenting this as a `Model` feature:

```txt
Model compiles Blade templates.
```

That is not true.

The model provides data.

The compiler/view engine renders templates.

---

# **14. Profiling and Diagnostics Integration**

The `profile.js` module provides profiling primitives such as `startProfiling`, `stopProfiling`, `span`, `mark`, `withSpan`, `onSample`, and snapshot support. 

`Model.js` does not import the profiler.

But callers can profile model operations externally.

---

## **14.1 Profiling a model fetch**

```js
import { span } from "../libs/profile.js";

async function loadDoc(slug) {
  const s = span("Doc.findByRouteKey");

  try {
    return await Doc.findByRouteKey(slug);
  } finally {
    s.end();
  }
}
```

---

## **14.2 Profiling a save lifecycle**

```js
async function saveDoc(doc) {
  const s = span("Doc.save");

  try {
    await doc.save();
  } finally {
    s.end();
  }
}
```

This keeps profiling outside the model source while still making model operations measurable.

---

# **15. DevTools and Debug Dashboards**

Developer dashboards and devtools can inspect model-related state through Store/cache APIs.

The uploaded `devDashboard.js` shows a diagnostic panel style that can inspect cache, queue, online/offline state, and logs by receiving cache-like and queue-like dependencies. 

`Model.js` already exposes useful diagnostic methods:

```js
Model.getCache()
Model.cacheKey(id)
Model.routeIndexKey(routeValue)
Model.getIdentity(id)
Model.identityEnabled()
model.toJSON()
model.isDirty()
model.dirtyKeys()
```

---

## **15.1 Model debug adapter pattern**

A devtool can expose model state with a small adapter:

```js
function inspectModel(ModelClass, id, routeValue = id) {
  const cache = ModelClass.getCache();

  return {
    name: ModelClass.modelName(),
    pk: ModelClass.pk(),
    rk: ModelClass.rk(),
    raw: cache.get(ModelClass.cacheKey(id)),
    routeIndex: cache.get(ModelClass.routeIndexKey(routeValue)),
    identity: ModelClass.getIdentity(id),
    identityEnabled: ModelClass.identityEnabled()
  };
}
```

This does not require internal mutation.

---

# **16. Cross-Module Security Boundaries**

Cross-module integrations can accidentally blur responsibility.

Keep these boundaries firm.

---

## **16.1 Model is not a sanitizer**

`Model.js` does not sanitize HTML.

If a model field enters the DOM, the rendering layer must handle escaping or sanitization.

Safe:

```js
titleEl.textContent = doc.get("title", "");
```

Risky:

```js
contentEl.innerHTML = doc.get("body_html", "");
```

---

## **16.2 Store persistence is not secrecy**

The default Store model cache may persist and broadcast raw model data.

Sensitive model data should be:

* omitted from API payloads
* sanitized before `upsert()`
* stored in a volatile cache
* cleared on logout/session switch

---

## **16.3 Router params are not authorization**

`bindParam(..., { where })` is useful for rejecting malformed values.

It is not access control.

Server-side authorization is still required.

---

## **16.4 Live sync is not conflict resolution**

If cache changes arrive from another tab/device, identity hydration may update instances.

But `Model.js` does not implement:

* merge conflict UI
* operational transforms
* revision checks
* optimistic conflict resolution

Those must be implemented at the app or backend level.

---

# **17. Cross-Module Performance Boundaries**

A model-heavy app can become slow if each layer repeats work.

Use these rules.

---

## **17.1 Cache once, materialize intentionally**

Good:

```js
const doc = await Doc.find(1);
```

Avoid repeatedly constructing isolated instances from the same raw object unless needed.

---

## **17.2 Read selectors once per reactive pass**

Good:

```js
effect(() => {
  const doc = selectedDoc();
  renderTitle(doc);
  renderSlug(doc);
});
```

Avoid:

```js
effect(() => {
  renderTitle(selectedDoc());
  renderSlug(selectedDoc());
});
```

---

## **17.3 Keep directive `hydrated` hooks light**

If using model lifecycle events for rendering diagnostics:

```js
Doc.on("hydrated", (doc) => {
  doc.meta.lastHydratedAt = Date.now();
});
```

Keep it lightweight.

`hydrated` can fire during lists, cache reads, selects, and upserts.

---

## **17.4 Avoid giant raw payloads in SSR state**

Large model payloads cost:

* server serialization
* HTML transfer
* client parse time
* model `upsert()` time
* cache storage
* identity hydration

Prefer minimal hydration payloads for first paint.

---

# **18. Cross-Module Integration Recipes**

These recipes show safe integration patterns without inventing new `Model.js` APIs.

---

## **18.1 Router param → model → view**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});

async function showDoc(ctx) {
  const doc = await Doc.findByRouteKey(ctx.params.slug);

  return engine.render("docs.show", {
    doc
  });
}
```

### **Why it works**

* router owns `ctx.params`
* model owns route-key lookup
* engine owns rendering

---

## **18.2 SSR payload → model cache → hydrated component**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const state = JSON.parse(
  document.getElementById("__RAWNODE_STATE__").textContent || "{}"
);

const doc = Doc.upsert(state.doc);

mount(DocCard, "#app", {
  doc
});
```

### **Why it works**

* server sends raw data
* model stores raw data
* component receives live instance

---

## **18.3 Store param reverse serialization**

```js
class Product extends Model {
  static endpoint = "/api/products";
  static routeKeyName = "slug";
}

Product.bindParam("product", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});

const product = Product.from({
  id: 1,
  slug: "desk-lamp",
  name: "Desk Lamp"
});

const routeValue = store.serializeParam("slug", product);

console.log(routeValue);
// "desk-lamp"
```

### **Why it works**

`bindParam()` registers a key serializer that calls `toRouteKey()` / `getRouteKey()` style hooks.

---

## **18.4 Reactive selector → DOM effect**

```js
const selectedDoc = Doc.select(1);

effect(() => {
  const doc = selectedDoc();

  heading.textContent = doc
    ? doc.get("title", "Untitled")
    : "Loading...";
});
```

### **Why it works**

* cache selector supplies reactive raw data
* `Model.select()` wraps raw data into model instances
* effect updates DOM

---

## **18.5 Live sync update → identity hydration**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

When the underlying cache changes, identity subscriptions can hydrate the live instance.

### **Best for**

* collaborative-ish tabs
* cross-tab cache updates
* synced state where local edits should not be clobbered

---

# **19. Integration Anti-Patterns**

Avoid these cross-module mistakes.

---

## **19.1 Do not store model instances in Store manually**

Avoid:

```js
store.models.set(Doc.cacheKey(1), doc);
```

Use:

```js
Doc.upsert(doc.toJSON());
```

or:

```js
doc.commit();
```

when the model has an ID.

---

## **19.2 Do not make views responsible for fetching everything**

Avoid deeply burying model fetches inside rendering expressions.

Prefer controller/setup-level loading:

```js
const doc = await Doc.findByRouteKey(slug);

return engine.render("docs.show", { doc });
```

This keeps data flow clearer and errors easier to handle.

---

## **19.3 Do not rely on client route constraints for security**

This is helpful:

```js
where: /^[a-z0-9-]+$/i
```

But the server still must authorize:

```txt
Can this user read this doc?
```

---

## **19.4 Do not assume hydration clears old identities**

Hydration binds DOM and state.

It does not automatically reset model identity maps.

On session changes:

```js
Doc.clearIdentityMap();
Doc.getCache().clear?.();
```

---

## **19.5 Do not pass full sensitive model payloads into SSR state**

Avoid:

```js
state.user = user.toJSON();
```

unless every field is safe for the browser.

Prefer explicit payloads.

---

# **20. Integration Checklist**

Use this checklist when connecting `Model.js` to another module.

## **20.1 Store**

* `getCache()` resolves to the expected cache
* model data may safely persist/broadcast
* sensitive models use custom volatile cache
* `bindParam()` uses a Store with `param(...)`
* Store param constraints are configured

## **20.2 Router**

* route params map to `routeKeyName`
* backend supports the route-key item URL
* `showUrl()` is overridden if needed
* route values are constrained
* server authorization exists

## **20.3 Reactivity**

* `select()` is used only when cache supports `select()`
* selectors are read once per reactive pass
* identity settings match the workload
* dirty preservation is intentional

## **20.4 Views and components**

* models are loaded before rendering when practical
* templates receive model instances or safe plain payloads
* HTML rendering is escaped or sanitized
* hydration payloads contain only safe fields

## **20.5 Persistence and live sync**

* TTL policy is intentional
* logout/session switch clears relevant caches and identities
* live sync does not overwrite sensitive local edits unexpectedly
* conflict resolution is handled outside `Model.js`

---

# **21. Summary**

`Model.js` integrates cleanly with the wider RawNode Reactive ecosystem because it keeps its responsibility narrow:

```txt
Model.js owns endpoint-backed record semantics.
```

It does not own:

* route matching
* DOM rendering
* template compilation
* directive cleanup
* component lifecycle
* storage driver implementation
* live sync transport
* authorization
* HTML sanitization

Its strongest integration points are:

* `Store.models` for raw model caching
* `Store.param(...)` through `Model.bindParam()`
* `toRouteKey()` / `getRouteKey()` for router serialization
* `Model.select(id)` for cache-backed reactive reads
* `upsert(raw)` for SSR/hydration payloads
* identity subscriptions for cache-driven live instance hydration
* custom `fetcher` for transport policy

The central cross-module rule remains:

```txt
Let each module do its own job.
Use Model for records.
Use Store for cache.
Use Router for navigation.
Use Views/Components/Directives for rendering.
```

That separation is what makes RawNode Reactive’s frontend MVC mode scalable, debuggable, and production-friendly.

---

Reply: **“Begin Chapter 18”** to continue with an optional final implementation examples pack.
