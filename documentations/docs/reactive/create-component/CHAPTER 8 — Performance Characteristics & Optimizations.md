# **RawNode Reactive — `createComponent.js` Documentation**

`Module:` `resources/assets/js/reactive/component/createComponent.js`

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the performance profile of `createComponent.js`.

The goal is to make component performance **predictable**.

You will learn:

* what work happens at factory creation
* what work happens per mounted instance
* which operations are `O(1)`, `O(n)`, or proportional to DOM size
* where the hot paths are
* how scheduling affects perceived responsiveness
* how to avoid memory leaks
* how to write components that scale cleanly from small widgets to large hydrated pages

The most important idea is simple:

## **`createComponent.js` is optimized for “mount once, update fine-grained.”**

It avoids a virtual DOM rerender loop. Instead, it creates a stable context, materializes the template once, attaches or hydrates DOM, compiles directives, and lets signals/effects/directives update the existing subtree afterward. The module imports fine-grained primitives from `effect-shim.js`, delegates hydration/morph work to `liveDomAdapter.js`, delegates directive binding to `compileAll()`, and uses runtime style scoping only when `definition.style` is present.     

---

# **2. Performance Philosophy**

`createComponent.js` is not designed around “call render again whenever anything changes.”

It is designed around:

* **cheap factories**
* **one-time DOM materialization**
* **signal-backed props**
* **deferred mount/hydration work**
* **post-attach directive compilation**
* **explicit cleanup**

That means the fastest components are written like this:

```js
const FastLabel = createComponent({
    name: "FastLabel",

    props: {
        label: { default: "Ready" }
    },

    template(ctx) {
        const el = document.createElement("span");

        const stop = ctx.effect(() => {
            el.textContent = ctx.props.label;
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

Not like this:

```js
const SlowMentalModel = createComponent({
    name: "SlowMentalModel",

    template(ctx) {
        const el = document.createElement("span");
        el.textContent = ctx.props.label;
        return el;
    }
});

// Later:
inst.update({ label: "Changed" });
// This does not rerender template().
```

The first component uses the actual runtime model.

The second one expects behavior this module does not provide.

---

# **3. Big-O Summary**

The table below describes the complexity of the main operations in practical terms.

| Operation                          | Approximate complexity                    | What `n` means                                         | Notes                                                                             |
| ---------------------------------- | ----------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `createComponent(definition)`      | `O(1)`                                    | —                                                      | Validates definition, normalizes name, builds scheduler, stores lazy style handle |
| `mount()` instance setup           | `O(p + s)`                                | `p = prop keys`, `s = slot keys`                       | Creates signals/context, resolves props, normalizes slots                         |
| `resolveProps()` with array props  | `O(p)`                                    | `p = declared prop names`                              | Extra incoming props are dropped                                                  |
| `resolveProps()` with object props | `O(d + i)`                                | `d = declared props`, `i = incoming props`             | Declared defaults/validators plus extra key preservation                          |
| `normalizeSlots()`                 | `O(s)`                                    | `s = slot names passed in children map`                | Converts values to functions                                                      |
| `fillSlots(root, slots)`           | `O(k + m)`                                | `k = `<slot>`nodes,`m = inserted slot nodes`           | Finds slot elements and inserts provided nodes once                               |
| `template(ctx)`                    | user-defined                              | depends on user code                                   | The module calls it once per mount                                                |
| Default DOM attach                 | `O(c)`                                    | `c = existing target children + appended root size`    | Clears target text and appends root                                               |
| Hydration                          | proportional to DOM/directive size        | target subtree size                                    | Delegated to Live DOM adapter                                                     |
| `childrenOnly` morph               | proportional to subtree diff              | target/root subtree size                               | Delegated to Live DOM adapter morph path                                          |
| `compileAll(root, ctx)`            | proportional to scanned DOM               | element count + directive count                        | Advanced directives first, then registry                                          |
| `update(nextProps)`                | `O(p)` or `O(d + i)` plus reactive fanout | prop schema size + effects depending on props          | Does not rerun template                                                           |
| `unmount()`                        | `O(h + d)`                                | `h = lifecycle hooks`, `d = directive/style disposers` | Does not remove DOM nodes                                                         |

The key optimization is that `update()` is not proportional to the rendered DOM tree by default. It is proportional to prop resolution and whatever reactive work is actually subscribed to the changed props.

---

# **4. Factory Creation Performance**

Factory creation is intentionally cheap.

```js
const Button = createComponent({
    name: "Button",
    template(ctx) {
        return document.createElement("button");
    }
});
```

At this point, the module has not mounted DOM.

It mainly does:

1. validate the definition object
2. validate `template`
3. normalize `name`
4. call the `onBeforeCreate` plugin hook
5. read directive scheduler policy
6. build the shared component scheduler
7. initialize `scopeFactory` to `null`

The style scope is **not** created during factory creation. It is lazy and only created on mount when `definition.style` is present and the resolved root is an element. 

---

## **4.1 Factory Creation Cost Table**

| Feature in definition | Adds factory-time cost?       | Adds mount-time cost?                 |
| --------------------- | ----------------------------- | ------------------------------------- |
| `name`                | tiny `String(...)` conversion | no                                    |
| `template`            | validation only               | yes, user-defined work                |
| `setup`               | no                            | yes                                   |
| `props`               | no                            | yes, during `resolveProps()`          |
| `style`               | no real CSS work yet          | yes, style scope creation/mount       |
| `scheduler`           | yes, scheduler policy merge   | affects `ctx.schedule`                |
| `slots`               | no                            | no direct runtime use from definition |
| `directives`          | no direct use here            | no direct use here                    |
| `plugins`             | no direct use here            | no direct use here                    |

> **Tip**
> It is safe and cheap to define component factories ahead of time. The expensive work starts when instances are mounted.

---

# **5. Mount-Time Performance**

Mounting is where most real work happens.

```js
const inst = Button.mount(target, props, children, runtime);
```

During mount, the module creates a complete instance:

* `uid`
* mounted signal
* props signal
* normalized slots
* provide/inject bag
* lifecycle arrays
* `ctx`
* public `inst`
* setup result
* template output

Then it schedules DOM attach/hydration work through `deferEffects(...)`.  

---

## **5.1 Mount Work Breakdown**

| Phase                   | Cost profile                             | Optimization advice                             |
| ----------------------- | ---------------------------------------- | ----------------------------------------------- |
| UID generation          | `O(1)`                                   | No action needed                                |
| Mounted signal creation | `O(1)`                                   | No action needed                                |
| Props resolution        | `O(p)` / `O(d+i)`                        | Keep prop schemas intentional                   |
| Slot normalization      | `O(s)`                                   | Keep slot maps small and return fresh nodes     |
| Context creation        | `O(1)`                                   | Avoid adding many dynamic fields later          |
| `setup(ctx)`            | user-defined                             | Keep heavy work out of setup where possible     |
| `template(ctx)`         | user-defined                             | Create the minimum DOM needed                   |
| Slot filling            | proportional to slot placeholders        | Avoid deeply nested unused slots                |
| Style scoping           | proportional to CSS size                 | Use static component-level CSS                  |
| Attach/hydrate          | proportional to target/root DOM          | Prefer hydration/children-only only when needed |
| Directive compilation   | proportional to DOM scan/directive count | Avoid unnecessary directive attributes          |

---

## **5.2 `mount()` Returns Before the Deferred Attach Wave Completes**

This module schedules the DOM attach/hydration/compile phase inside `deferEffects(...)`.

That means:

```js
const inst = Comp.mount(target);

console.log(inst.ctx.isMounted()); // usually false immediately
```

The instance handle is returned immediately. The mounted signal flips to `true` later, after attach/hydrate and directive compilation finish.  

### **Correct pattern**

```js
const MeasuredBox = createComponent({
    name: "MeasuredBox",

    setup(ctx) {
        ctx.onMount(() => {
            ctx.schedule.postMeasure(() => {
                console.log(ctx.el.getBoundingClientRect());
            });
        });

        return {};
    },

    template() {
        const el = document.createElement("div");
        el.textContent = "Measure me";
        return el;
    }
});
```

Use `onMount()` for post-attach work.

Use `postMeasure()` for layout reads that should happen after paint.

---

# **6. Update Performance**

`instance.update(nextProps)` is intentionally small.

It does **not** rerun:

* `setup(ctx)`
* `template(ctx)`
* slot projection
* style scoping
* DOM attach
* directive compilation

Instead, it:

1. resolves the new props object
2. fires `onBeforeUpdate` plugin/lifecycle hooks
3. calls `propsSig.set(next)`
4. fires `onUpdate` lifecycle hooks
5. fires `onUpdated` plugin hooks

That makes `update()` cheap when your component is written in a fine-grained style. 

---

## **6.1 Update Cost Table**

| Props mode            | Resolution cost | Extra behavior                                   |
| --------------------- | --------------- | ------------------------------------------------ |
| `props` omitted       | `O(i)`          | Preserves incoming keys                          |
| `props: ["a", "b"]`   | `O(p)`          | Keeps only declared keys                         |
| `props: { a: {...} }` | `O(d + i)`      | Applies defaults/validators and preserves extras |

Then reactive cost depends on how many effects/directives actually read `ctx.props`.

If only one effect reads `ctx.props.label`, only that effect needs to respond.

If one hundred effects read `ctx.props`, one hundred subscribers may be scheduled.

---

## **6.2 Best Pattern for Cheap Updates**

```js
const StatusPill = createComponent({
    name: "StatusPill",

    props: {
        status: { default: "idle" }
    },

    template(ctx) {
        const el = document.createElement("span");

        const stop = ctx.effect(() => {
            const status = ctx.props.status;
            el.textContent = status;
            el.dataset.status = status;
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

This is cheap because:

* the DOM is created once
* updates only touch the existing `span`
* the effect reads exactly the prop it needs

---

## **6.3 Avoid Broad Prop Effects**

Less efficient:

```js
ctx.effect(() => {
    const props = ctx.props;

    expensiveUpdateEverything(props);
});
```

Better:

```js
ctx.effect(() => {
    title.textContent = ctx.props.title;
});

ctx.effect(() => {
    badge.textContent = ctx.props.badge;
});
```

The second style allows smaller effects to update independently.

---

# **7. Template Performance**

`template(ctx)` is user-defined, so its complexity depends on your code.

The module calls it once per mount.

That means expensive template work affects **initial mount**, not every prop update.

---

## **7.1 Good Template Habits**

Prefer:

```js
template(ctx) {
    const root = document.createElement("article");
    const title = document.createElement("h2");
    const body = document.createElement("p");

    root.appendChild(title);
    root.appendChild(body);

    const stop = ctx.effect(() => {
        title.textContent = ctx.props.title;
        body.textContent = ctx.props.body;
    });

    ctx.onUnmount(stop);

    return root;
}
```

Avoid:

```js
template(ctx) {
    const root = document.createElement("article");

    for (let i = 0; i < 5000; i++) {
        const row = document.createElement("div");
        row.textContent = String(i);
        root.appendChild(row);
    }

    return root;
}
```

The second example may be valid, but it creates a large synchronous DOM tree before the deferred attach phase even begins.

---

## **7.2 Large DOM Strategy**

For large trees:

* create only the initially visible DOM
* use directives like `r-for` only when needed
* chunk heavy list work outside the template
* hydrate server-rendered DOM when possible
* move optional enhancements into `ctx.schedule.nextTick(...)`
* use `requestIdleCallback`-style work through scheduler settings when non-critical

The directive layer itself includes cooperative scheduling and chunking for operations such as directive tree walking and keyed list movement, but the synchronous work you do inside `template(ctx)` is still your responsibility. 

---

# **8. Directive Compilation Performance**

After mount or hydrate, `createComponent.js` calls:

```js
compileAll(ctx.el, ctx)
```

or, when needed:

```js
compileAll(target, ctx)
```

`compileAll()` performs an advanced-first pass, normalizes directive shorthand syntax, mounts advanced directives, delegates to the registry compiler, and returns an `unbindAll()` cleanup function. 

---

## **8.1 What Makes Directive Compilation Expensive**

Directive compilation cost grows with:

* number of elements in the root subtree
* number of `r-*` attributes
* number of advanced directives such as transitions, portals, observers, hotkeys, scroll/suspense helpers
* amount of directive-created reactive work
* event/binder setup work

---

## **8.2 Directive Hot Path Table**

| Pattern                                      | Performance profile     | Advice                                           |
| -------------------------------------------- | ----------------------- | ------------------------------------------------ |
| Few directives on small subtree              | cheap                   | Use freely                                       |
| Many `r-bind`/`r-on` attributes              | moderate                | Prefer method flattening and stable handlers     |
| Large subtree with many directive attributes | proportional scan cost  | Split into smaller components or hydrate islands |
| Advanced directives using observers          | persistent runtime cost | Always unmount cleanly                           |
| Repeated remounting of large directive trees | expensive               | Prefer prop updates and fine-grained effects     |

---

## **8.3 Directive-Friendly Optimization**

Good:

```js
const SearchBox = createComponent({
    name: "SearchBox",

    setup(ctx) {
        const query = ctx.signal("");
        ctx.query = query;

        return {
            state: { query },
            methods: {
                clear() {
                    query.set("");
                }
            }
        };
    },

    template(ctx) {
        const root = document.createElement("div");

        const input = document.createElement("input");
        input.setAttribute("x-model", "query");

        const clear = document.createElement("button");
        clear.setAttribute("r-on:click", "clear");
        clear.textContent = "Clear";

        root.appendChild(input);
        root.appendChild(clear);

        return root;
    }
});
```

This works well because:

* `x-model` reads a directly exposed signal
* `r-on:click="clear"` uses a stable method name
* directive compilation happens once after mount

---

# **9. Hydration and Morph Performance**

Hydration and children-only morphing are delegated to the Live DOM adapter.

That adapter supports:

* hydration through `hydrate(root, ctx, opts)`
* morphing through `morph(root, to, opts)`
* scheduling modes such as `microtask`, `raf`, and `idle`
* chunked work for large node lists
* directive application after DOM work
* morph engine selection and graceful fallback 

---

## **9.1 Hydration Performance**

Hydration is best when:

* the server already rendered the correct DOM
* the client only needs to attach behavior
* you want to avoid replacing large markup
* you want to preserve initial content for perceived speed

```js
Island.mount(serverRoot, {}, {}, {
    hydrate: true,
    ssr: {
        state: { ready: true }
    }
});
```

Hydration can still be proportional to the subtree size because directive binding and DOM scanning still happen.

But it avoids the cost and visual disruption of throwing away existing markup.

---

## **9.2 Children-Only Morph Performance**

`childrenOnly: true` is useful when the host wrapper must stay intact.

```js
Widget.mount(host, props, {}, {
    childrenOnly: true
});
```

This path delegates to the adapter’s morph operation with `{ morph: { childrenOnly: true } }`.

It is a good fit for:

* CMS wrappers
* SSR host nodes
* layout containers
* custom-element-like shells

It is not automatically faster than default append in every case. It is more controlled because it preserves host identity.

---

## **9.3 Default Attach Performance**

The default non-hydrate, non-children-only path is straightforward:

* clear target content
* append the root or fragment

This is generally fastest for small components.

```js
target.textContent = "";
target.appendChild(root);
```

Use default mount when:

* the component owns the whole target
* you do not need to preserve host attributes
* you are not hydrating server HTML

---

# **10. Style Scope Performance**

When `definition.style` is present, this module lazily creates a style scope:

```js
scopeFactory = makeStyleScope(css, { mode: "attr", name: NAME });
scopeFactory.mount(ctx.el);
```

The lower-level style scoping module rewrites selectors, sanitizes unsafe `@import` usage, supports constructable stylesheets when available, falls back to `<style>`, and uses non-blocking rewriting/mounting behavior.  

---

## **10.1 Style Cost Table**

| Style pattern              | Performance               | Recommendation                            |
| -------------------------- | ------------------------- | ----------------------------------------- |
| No `style` option          | no style-scope cost       | Fastest                                   |
| Static short CSS string    | low cost                  | Recommended                               |
| Static medium CSS string   | moderate first-mount cost | Fine for reusable widgets                 |
| Large dynamic CSS function | higher cost               | Avoid when many instances mount           |
| Fragment root + `style`    | may not scope as expected | Prefer element root for styled components |

---

## **10.2 Best Style Pattern**

```js
const Card = createComponent({
    name: "Card",

    style: `
        .card {
            padding: 1rem;
            border-radius: 0.75rem;
        }

        .title {
            font-weight: 700;
        }
    `,

    template() {
        const root = document.createElement("section");
        root.className = "card";

        const title = document.createElement("h2");
        title.className = "title";
        title.textContent = "Card";

        root.appendChild(title);
        return root;
    }
});
```

Why this is good:

* CSS is static
* root is an element
* scoping is predictable
* teardown can unmount the scope cleanly

---

## **10.3 Avoid Dynamic Per-Instance CSS**

Avoid this pattern for many simultaneous instances:

```js
const DynamicStyled = createComponent({
    name: "DynamicStyled",

    style: () => `
        .box {
            width: ${Math.random() * 100}px;
        }
    `,

    template() {
        const el = document.createElement("div");
        el.className = "box";
        return el;
    }
});
```

Why?

The component factory stores a single `scopeFactory` variable. Dynamic per-instance style generation can make cleanup behavior harder to reason about when multiple instances of the same factory are mounted.

Prefer static component CSS and use reactive class/style bindings for instance-specific visual state.

---

# **11. Scheduler Performance**

The component context exposes:

```js
ctx.schedule.nextTick(fn)
ctx.schedule.postMeasure(fn)
ctx.schedule.setPolicy(opts)
```

The scheduler is built from the directive scheduler policy and `definition.scheduler`. The base policy uses modes such as `microtask`, `raf`, and `idle`, with a small default budget in the directives layer.  

---

## **11.1 Scheduler Modes**

| Mode        | Best for                               | Behavior                                            |
| ----------- | -------------------------------------- | --------------------------------------------------- |
| `microtask` | normal small follow-up work            | runs soon after the current stack                   |
| `raf`       | visual updates and animation alignment | runs through `requestAnimationFrame` when available |
| `idle`      | optional or low-priority work          | runs through `requestIdleCallback` when available   |

---

## **11.2 Good Scheduler Use**

```js
const AnimatedPanel = createComponent({
    name: "AnimatedPanel",
    scheduler: { mode: "raf" },

    template(ctx) {
        const el = document.createElement("section");
        el.className = "panel";

        ctx.onMount(() => {
            ctx.schedule.nextTick(() => {
                el.classList.add("is-ready");
            });
        });

        return el;
    }
});
```

This is good because the visual class change is aligned with frame timing.

---

## **11.3 `postMeasure()` for Layout Reads**

```js
ctx.onMount(() => {
    ctx.schedule.postMeasure(() => {
        const rect = ctx.el.getBoundingClientRect();
        console.log(rect.width, rect.height);
    });
});
```

`postMeasure()` uses double `requestAnimationFrame` when available, making it a better fit for layout reads than immediate code after `mount()`.

---

## **11.4 Scheduler Caveats**

### **Caveat 1 — Shared scheduler per factory**

The scheduler object is created at factory creation and shared by all instances from that factory.

So this affects sibling instances too:

```js
ctx.schedule.setPolicy({ mode: "idle" });
```

Use `setPolicy(...)` sparingly.

### **Caveat 2 — Initial `sliceMs` mismatch**

The `scheduler` typedef uses `sliceMs`, but initial scheduler construction reads `budgetMs`.

So `scheduler.mode` is reliable, while initial `scheduler.sliceMs` is not as strong as a direct directive policy budget. Later `ctx.schedule.setPolicy({ sliceMs })` does update the component-local scheduler.

### **Caveat 3 — It does not control the whole mount pipeline**

`definition.scheduler` mainly affects `ctx.schedule`.

The attach/hydrate phase re-reads the directive scheduler policy separately.

---

# **12. Memory Characteristics**

Each mounted instance keeps references to:

* `uid`
* `mounted` signal
* `propsSig`
* normalized slot functions
* provide/inject bag
* lifecycle callback arrays
* stable `ctx`
* instance handle
* optional directive cleanup function
* optional style scope reference
* any user-created effects/listeners/objects

The module is small, but user code can still leak memory if cleanup is skipped.

---

## **12.1 What `unmount()` Cleans Up**

`unmount()`:

* bails out if already unmounted
* runs plugin unmount hooks
* unmounts scoped style when present
* calls `unbindAll()` from directive compilation
* runs local `onUnmount` hooks
* sets `isMounted` to `false`
* fires plugin unmounted hooks 

---

## **12.2 What `unmount()` Does Not Clean Up Automatically**

It does **not** automatically remove:

* DOM nodes from the page
* effects you created but did not dispose
* event listeners you added manually without removing
* timers you started manually
* observers you created manually
* network requests you started manually

For those, use `ctx.onUnmount(...)`.

---

## **12.3 Cleanup Pattern**

```js
const CleanWidget = createComponent({
    name: "CleanWidget",

    template(ctx) {
        const el = document.createElement("button");
        const count = ctx.signal(0);

        const stop = ctx.effect(() => {
            el.textContent = `Clicked ${count()} times`;
        });

        const onClick = () => count.set((v) => v + 1);
        el.addEventListener("click", onClick);

        const timer = setInterval(() => {
            console.log("still alive");
        }, 1000);

        ctx.onUnmount(() => {
            stop();
            el.removeEventListener("click", onClick);
            clearInterval(timer);
        });

        return el;
    }
});
```

This pattern is production-safe.

---

# **13. Hot Paths**

These are the places most likely to affect performance in real projects.

## **13.1 Hot Path 1 — Large templates**

Large synchronous DOM creation inside `template(ctx)` can block before the deferred attach phase starts.

### **Avoid**

```js
template() {
    const root = document.createElement("div");

    for (let i = 0; i < 10000; i++) {
        const row = document.createElement("div");
        row.textContent = String(i);
        root.appendChild(row);
    }

    return root;
}
```

### **Prefer**

* render visible rows first
* load the rest later
* use hydration for server-rendered lists
* split into smaller components
* use directive/list systems designed for chunking

---

## **13.2 Hot Path 2 — Directive scanning on huge DOM trees**

Every mounted/hydrated component with an element root may pass through directive compilation.

Large trees with many elements cost more to scan.

### **Optimization**

Split this:

```html
<div id="huge-dashboard">
    <!-- hundreds of directive-heavy widgets -->
</div>
```

Into independently mounted islands:

```html
<div id="filters"></div>
<div id="summary"></div>
<div id="chart"></div>
<div id="activity"></div>
```

This gives each island a smaller scan boundary.

---

## **13.3 Hot Path 3 — Too many broad effects**

Broad effects cause unnecessary work.

### **Avoid**

```js
ctx.effect(() => {
    renderEverything(ctx.props);
});
```

### **Prefer**

```js
ctx.effect(() => {
    title.textContent = ctx.props.title;
});

ctx.effect(() => {
    count.textContent = String(ctx.props.count);
});
```

Smaller effects are easier for the reactive scheduler to isolate.

---

## **13.4 Hot Path 4 — Repeated remounting**

Repeatedly doing this is expensive:

```js
inst.unmount();
inst = Comp.mount(target, props);
```

Prefer this when possible:

```js
inst.update(nextProps);
```

Because update does not rematerialize the template or recompile directives.

---

## **13.5 Hot Path 5 — Dynamic CSS scoping**

Creating new scoped CSS repeatedly can be expensive.

Prefer:

```js
style: `.badge { opacity: 1; }`
```

and reactive class changes:

```js
ctx.effect(() => {
    el.classList.toggle("is-active", ctx.props.active === true);
});
```

instead of generating new CSS strings for every instance.

---

# **14. Optimization Checklist**

## **14.1 Component Author Checklist**

Use this before shipping a component.

| Question                                                   | Good answer |
| ---------------------------------------------------------- | ----------- |
| Does `template(ctx)` create only necessary DOM?            | Yes         |
| Are prop-driven updates inside effects/directives?         | Yes         |
| Are effect disposers registered with `ctx.onUnmount(...)`? | Yes         |
| Are manual event listeners removed?                        | Yes         |
| Are timers and observers cleaned up?                       | Yes         |
| Is scoped CSS static or deterministic?                     | Yes         |
| Is the root an element when using `style`?                 | Yes         |
| Are large directive trees split into islands?              | Yes         |
| Are expensive visual reads done with `postMeasure()`?      | Yes         |
| Is `update()` used instead of remounting?                  | Yes         |

---

## **14.2 Runtime Integration Checklist**

| Scenario                          | Optimization                                                      |
| --------------------------------- | ----------------------------------------------------------------- |
| SSR page with interactive islands | Use `hydrate: true`                                               |
| Host wrapper must remain intact   | Use `childrenOnly: true`                                          |
| Visual follow-up work             | Use `scheduler: { mode: "raf" }` or `postMeasure()`               |
| Optional enhancement              | Use `scheduler: { mode: "idle" }` or `ctx.schedule.nextTick(...)` |
| Many sibling instances            | Avoid mutating shared `ctx.schedule` per instance                 |
| Large CSS                         | Keep CSS static and reuse component factory                       |
| Large lists                       | Avoid building everything synchronously in `template()`           |

---

# **15. “Avoid This” List**

## **15.1 Avoid expecting rerender behavior**

```js
inst.update({ title: "New" });
```

does not rerun:

```js
template(ctx) { ... }
```

Use effects or directives.

---

## **15.2 Avoid untracked effects**

```js
ctx.effect(() => {
    el.textContent = ctx.props.name;
});
```

Better:

```js
const stop = ctx.effect(() => {
    el.textContent = ctx.props.name;
});

ctx.onUnmount(stop);
```

---

## **15.3 Avoid manual listeners without cleanup**

```js
button.addEventListener("click", onClick);
```

Better:

```js
button.addEventListener("click", onClick);

ctx.onUnmount(() => {
    button.removeEventListener("click", onClick);
});
```

---

## **15.4 Avoid huge synchronous template loops**

Move heavy work into scheduled chunks, hydrate server HTML, or split the UI.

---

## **15.5 Avoid dynamic per-instance style generation**

Use classes, CSS variables, or reactive style bindings instead.

---

## **15.6 Avoid calling `ctx.schedule.setPolicy(...)` casually**

It is shared across instances from the same factory.

Prefer definition-level scheduler defaults.

---

## **15.7 Avoid using fragment roots for scoped-style components**

If `style` matters, return an element root.

---

# **16. Performance Recipes**

## **16.1 Fast Reactive Text Component**

```js
const FastText = createComponent({
    name: "FastText",

    props: {
        value: { default: "" }
    },

    template(ctx) {
        const el = document.createElement("span");

        const stop = ctx.effect(() => {
            el.textContent = ctx.props.value;
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

### **Why it is fast**

* one node
* one effect
* no directive scan beyond the root
* no style scope
* cheap prop updates

---

## **16.2 Host-Preserving Island**

```js
const IslandBody = createComponent({
    name: "IslandBody",

    template() {
        const root = document.createElement("div");
        root.textContent = "Client-owned body";
        return root;
    }
});

IslandBody.mount(document.getElementById("server-owned-host"), {}, {}, {
    childrenOnly: true
});
```

### **Why it is efficient**

It avoids replacing the host element.

That is useful when host attributes are server-owned or important to layout.

---

## **16.3 Hydrated Server Markup**

```js
const HydratedPanel = createComponent({
    name: "HydratedPanel",

    setup(ctx) {
        const open = ctx.signal(false);

        ctx.onMount(() => {
            const button = ctx.el.querySelector("[data-toggle]");
            const panel = ctx.el.querySelector("[data-panel]");

            const onClick = () => open.set((v) => !v);
            button.addEventListener("click", onClick);

            const stop = ctx.effect(() => {
                panel.hidden = !open();
            });

            ctx.onUnmount(() => {
                stop();
                button.removeEventListener("click", onClick);
            });
        });

        return { state: { open } };
    },

    template() {
        return document.createDocumentFragment();
    }
});

HydratedPanel.mount(document.getElementById("panel"), {}, {}, {
    hydrate: true,
    ssr: {
        state: { open: false }
    }
});
```

### **Why it is efficient**

The server DOM is reused.

The client attaches behavior instead of recreating markup.

---

## **16.4 Animation-Aligned Follow-Up Work**

```js
const Toast = createComponent({
    name: "Toast",
    scheduler: { mode: "raf" },

    template(ctx) {
        const el = document.createElement("div");
        el.className = "toast";
        el.textContent = "Saved";

        ctx.onMount(() => {
            ctx.schedule.nextTick(() => {
                el.classList.add("toast--visible");
            });
        });

        return el;
    }
});
```

### **Why it is efficient**

Visual work is scheduled in a frame-friendly lane.

---

# **17. Practical Performance Defaults**

For most production components, this preset is a strong default:

```js
const ProductionWidget = createComponent({
    name: "ProductionWidget",

    props: {
        label: { default: "Ready" },
        active: { default: false }
    },

    style: `
        .widget {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
        }

        .widget.is-active {
            font-weight: 700;
        }
    `,

    setup(ctx) {
        return {};
    },

    template(ctx) {
        const el = document.createElement("span");
        el.className = "widget";

        const stop = ctx.effect(() => {
            el.textContent = ctx.props.label;
            el.classList.toggle("is-active", ctx.props.active === true);
        });

        ctx.onUnmount(stop);

        return el;
    }
});
```

Why this is a good default:

* explicit prop defaults
* static scoped CSS
* element root
* one effect
* explicit cleanup
* no unnecessary remounting
* update-friendly design

---

# **18. Summary**

`createComponent.js` performs best when you use it according to its real model:

## **Mount once. Update fine-grained. Clean up explicitly.**

The main performance rules are:

* factory creation is cheap
* mount cost depends on props, slots, template work, DOM size, style scoping, hydration/morphing, and directive compilation
* `update()` is cheap because it changes a props signal instead of rerunning the template
* large DOM trees should be split, hydrated, or scheduled carefully
* directive compilation cost scales with scanned elements and directive count
* scoped CSS is best when static and element-rooted
* manual effects/listeners/timers must be cleaned up in `onUnmount()`
* scheduler helpers are useful, but `ctx.schedule` is shared per factory

Use the module as a fine-grained live DOM bootstrapper, and it stays fast, predictable, and pleasant to maintain.

---

**Reply: “Begin Chapter 9” to continue.**
