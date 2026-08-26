## RawNode Live has a genuine component lifecycle

`propsUpdated()` is not merely an example convention. It is a **first-class lifecycle hook declared by `LiveComponent` and invoked by the canonical Live runtime** at a specific point during nested-component prop reconciliation. The base component also defines hooks for mounting, hydration, actions, rendering, teardown, and cleanup. 

For the code you highlighted:

```js
async propsUpdated(changes = []) {
  this.state.propUpdates++;

  this.state.lastChangedProps = changes
    .map((change) => String(change?.name || ''))
    .filter(Boolean)
    .slice(0, 16);
}
```

RawNode Live is effectively saying:

> “Whenever this existing child component receives genuinely changed props from its parent, run this method after the new props have been validated and installed.”

## The exact prop-update lifecycle

For a stable keyed child, the flow is approximately:

```text
Parent begins rerender
    ↓
Child is identified by component name + stable key
    ↓
Incoming props are resolved, coerced, and validated
    ↓
Previous props are compared with incoming props
    ↓
propsUpdating(changes, context)
    ↓
New resolved props are committed to the child
    ↓
propsUpdated(changes, context)
    ↓
Child renders using:
    - its preserved local state
    - its newly updated props
    ↓
Signed response and targeted browser patch
```

The prop resolver creates a structured change record for every changed prop:

```js
{
  name,
  previous,
  value,
  removed,
}
```

It does not invoke the hooks when the resolved values are unchanged. It also rejects changes to props declared immutable before completing reconciliation. 

For example, changing the parent’s message from `"Hello"` to `"Welcome"` could produce:

```js
[
  {
    name: 'message',
    previous: 'Hello',
    value: 'Welcome',
    removed: false,
  },
]
```

Changing both props could produce:

```js
[
  {
    name: 'message',
    previous: 'Hello',
    value: 'Welcome',
    removed: false,
  },
  {
    name: 'accent',
    previous: 'indigo',
    value: 'emerald',
    removed: false,
  },
]
```

Your example then turns that lifecycle information into component state:

```js
this.state.propUpdates++;
this.state.lastChangedProps = ['message', 'accent'];
```

Because `propsUpdated()` runs before the child’s resulting render, those state changes can appear in the **same server response**.

## Why the stable child key matters

This line is essential:

```js
static key = 'nested-rnv-simple-child';
```

And the parent should also render repeated or dynamic children with stable keys.

When the component name and key remain stable:

```text
Parent changes message prop
    ↓
Existing child instance is retained
    ↓
localClicks remains unchanged
    ↓
propsUpdated() runs
    ↓
Child rerenders with:
    new message + existing localClicks
```

That means the child can preserve:

```js
this.state.localClicks
```

while independently receiving new:

```js
this.props.message
this.props.accent
```

This is one of the major benefits of the v5 component tree: **prop updates do not automatically destroy child-local state**.

By contrast, when the child’s key changes:

```text
Old identity removed
    ↓
Old child unmounted and disposed
    ↓
New identity created
    ↓
New child mounted with fresh local state
```

So a changed key represents component replacement, not a normal prop update.

## RawNode Live’s current server lifecycle

The latest implementation exposes the following lifecycle surface.

| Phase          | Hook                          | Meaning                                           |
| -------------- | ----------------------------- | ------------------------------------------------- |
| Initialization | `mount(props)`                | Initializes a newly created component instance    |
| Initialization | `boot()`                      | Runs from the base mounting process               |
| Restoration    | `hydrate(state)`              | Restores component state from the signed snapshot |
| Restoration    | `hydrated()`                  | Runs after restored state has been installed      |
| Props          | `propsUpdating(changes, ctx)` | Runs before reconciled props are committed        |
| Props          | `propsUpdated(changes, ctx)`  | Runs after reconciled props are committed         |
| Action         | `beforeAction(ctx)`           | Runs immediately before an admitted action        |
| Action         | action method                 | Executes the explicit component action            |
| Action         | `afterAction(ctx)`            | Runs after the action method succeeds             |
| Rendering      | `beforeRender(ctx)`           | Runs at the start of rendering                    |
| Rendering      | `rendering(ctx)`              | Runs immediately before `renderInner()`           |
| Rendering      | `rendered(ctx)`               | Runs after the final component HTML is produced   |
| Snapshot       | `dehydrate()`                 | Selects state for the next signed snapshot        |
| Snapshot       | `dehydrateHook(state)`        | Performs post-dehydration lifecycle work          |
| Teardown       | `unmount(ctx)`                | Runs when the component leaves its tree           |
| Cleanup        | `onDispose(callback)`         | Registers component-owned cleanup functions       |
| Cleanup        | `dispose(ctx)`                | Executes cleanup callbacks exactly once           |
| Final teardown | `destroy(ctx)`                | Performs final component-specific cleanup         |

These hooks are asynchronous where meaningful, and the runtime awaits them rather than firing them without coordination. 

## The action lifecycle is also real

For an admitted action such as:

```js
incrementLocal()
```

the runtime follows a sequence equivalent to:

```text
Restore signed component
    ↓
hydrate()
    ↓
hydrated()
    ↓
Apply allowed browser synchronization
    ↓
Run action middleware
    ↓
Validate action parameters
    ↓
beforeAction()
    ↓
incrementLocal()
    ↓
afterAction()
    ↓
beforeRender()
    ↓
rendering()
    ↓
renderInner()
    ↓
dehydrate()
    ↓
dehydrateHook()
    ↓
rendered()
    ↓
Send targeted response
```

Because the example declares:

```js
static explicitActions = true;

static actions = {
  incrementLocal: action(),
  resetLocal: action(),
};
```

only those two methods form the browser-callable action surface. `propsUpdated()` is runtime-controlled lifecycle behavior, not an exposed browser action. RawNode Live’s explicit action policy separates public network operations from ordinary class and lifecycle methods. 

## Teardown is lifecycle-aware too

The component tree performs recursive teardown in the correct direction:

```text
Grandchildren
    ↓
Children
    ↓
Parent
```

For each removed component, the runtime:

```text
detaches the tree node
    ↓
calls unmount()
    ↓
calls dispose()
    ↓
runs registered cleanup callbacks in reverse order
    ↓
calls destroy()
```

The disposal process is guarded so the same component cannot be disposed twice. This is important for subscriptions, timers, database cursors, event listeners, and other component-owned resources. 

A component can therefore safely register cleanup:

```js
async mount(props = {}) {
  await super.mount({
    localClicks: 0,
  });

  const unsubscribe = this.app
    .resolve('events')
    .listen('project:updated', this.handleProjectUpdated.bind(this));

  this.onDispose(async () => {
    await unsubscribe?.();
  });
}
```

## One important distinction

This example demonstrates the **server-component lifecycle**.

RawNode Live also has browser-side lifecycle coordination through its Browser Control Plane, DOM ownership registry, patch pipeline, Reactive integration, SDSPA integration, and page-module lifecycle. Those browser mechanisms handle things such as:

```text
component discovery
DOM patch preparation
ownership preservation
focus restoration
Reactive mounting and cleanup
SDSPA page commits
browser listener disposal
```

But `propsUpdated()` specifically belongs to the trusted **server-side component lifecycle**.

## One current implementation caveat

The base component declares:

```js
async exception(_error, _ctx) {
  return false;
}
```

However, in the latest source I can verify its declaration but not a corresponding canonical runtime invocation. Therefore, the hooks listed above are actively wired, while `exception()` should presently be treated as a reserved error-boundary hook until its runtime path is explicitly completed and tested.

So your observation is correct:

> **RawNode Live has a real, deterministic, asynchronous component lifecycle—and `propsUpdated()` is the post-prop-reconciliation stage of that lifecycle.**

The nested example is demonstrating that a child is not just rendered HTML. It is a long-lived, keyed server component with its own state, props, actions, rendering phases, and teardown contract.
