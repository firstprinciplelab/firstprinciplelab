# **RawNode Reactive View — `resources/assets/js/reactive/renderer/view.js` Documentation**

## **CHAPTER 19 — Type Contracts, Runtime Shapes, and `.d.ts` Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter provides a **TypeScript-style contract reference** for the public runtime exposed by `resources/assets/js/reactive/renderer/view.js`.

The module itself is plain JavaScript, but production teams often want:

* editor autocomplete
* safer imports
* stable mental models for return values
* lightweight `.d.ts` files for application code
* runtime shape clarity for framework wrappers

This chapter does **not** introduce new APIs. The types below are documentation-style declarations inferred from the actual JavaScript implementation.

> Note
> These declarations describe the runtime as implemented. They are not generated from TypeScript source and should be treated as a strongly documented compatibility layer, not as an official compiled type artifact.

---

# **2. Public Export Type Index**

```ts
export {
  createSignal,
  createEffect,
  createMemo,
  createStore,
  createRouter,
  createResource,
  createClient,
  createSocket,
  createPersistedSignal,
  onMount,
  onCleanup,
  renderToString,
  reconcile,
  view,
  html
};

export class HTTPError extends Error {}
export class CircuitOpenError extends Error {}
export class HTTPClient {}
export class WebSocketClient {}
export class RawSocket {}
```

The exports fall into six practical groups:

| Group      | Exports                                                                         |
| ---------- | ------------------------------------------------------------------------------- |
| Reactivity | `createSignal`, `createEffect`, `createMemo`, `onCleanup`, `onMount`            |
| State      | `createStore`, `createPersistedSignal`                                          |
| Rendering  | `view`, `html`, `reconcile`, `renderToString`                                   |
| Routing    | `createRouter`                                                                  |
| Data       | `createResource`, `createClient`, `HTTPClient`, `HTTPError`, `CircuitOpenError` |
| Realtime   | `createSocket`, `RawSocket`, `WebSocketClient`                                  |

---

# **3. Core Utility Types**

These helper types describe common runtime shapes used throughout the module.

```ts
export type SignalGetter<T> = () => T;

export type SignalSetter<T> = (
  next: T | ((previous: T) => T)
) => void;

export type Signal<T> = [
  read: SignalGetter<T>,
  write: SignalSetter<T>
];

export type MaybeSignal<T> = T | (() => T);

export type CleanupFunction = () => void;

export type EffectFunction = () => void;

export type RawNodeViewResult =
  | Node
  | DocumentFragment
  | string;
```

## **3.1 Important signal distinction**

The module’s `createSignal()` returns a tuple:

```ts
const [read, write] = createSignal("Ada");
```

But some directives, especially `rn-model`, expect a **single callable getter/setter**:

```ts
type ModelAccessor<T> = {
  (): T;
  (next: T): void;
};
```

These are different shapes.

---

# **4. Reactivity Type Contracts**

## **4.1 `createSignal<T>()`**

```ts
export function createSignal<T = unknown>(
  initialValue?: T
): Signal<T>;
```

### Runtime behavior

```js
const [count, setCount] = createSignal(0);

count();          // read current value
setCount(1);      // set direct value
setCount(c => c + 1); // functional update
```

### Notes

* The getter tracks dependency when called inside `createEffect()`.
* The setter only notifies subscribers when `value !== nextValue`.
* Updates are synchronous.

---

## **4.2 `createEffect()`**

```ts
export function createEffect(
  fn: EffectFunction
): void;
```

### Runtime behavior

```js
createEffect(() => {
  console.log("count:", count());
});
```

### Notes

* Runs immediately.
* Re-runs when read signals change.
* Does **not** return a disposer.

> Warning
> Do not type this as returning `() => void`. This implementation returns `undefined`.

---

## **4.3 `onCleanup()`**

```ts
export function onCleanup(
  fn: CleanupFunction
): void;
```

### Runtime behavior

```js
createEffect(() => {
  const id = setInterval(() => {}, 1000);

  onCleanup(() => {
    clearInterval(id);
  });
});
```

### Notes

* Cleanup runs before the same effect re-runs.
* Calling outside an effect logs a warning.

---

## **4.4 `onMount()`**

```ts
export function onMount(
  fn: () => void
): void;
```

### Runtime behavior

```js
onMount(() => {
  console.log("browser next tick");
});
```

### Notes

* Browser only.
* Internally uses `setTimeout(fn, 0)` if `window` exists.
* No-op during SSR.

---

## **4.5 `createMemo<T>()`**

```ts
export function createMemo<T>(
  fn: () => T
): SignalGetter<T>;
```

### Runtime behavior

```js
const fullName = createMemo(() => `${first()} ${last()}`);
fullName();
```

### Notes

* Returns a getter.
* Uses an internal signal.
* Updates downstream subscribers only when the computed value changes by strict inequality.

---

# **5. Store Type Contracts**

## **5.1 `createStore<T>()`**

```ts
export function createStore<T extends object = Record<string, unknown>>(
  initialState?: T
): T;
```

### Runtime behavior

```js
const state = createStore({
  user: {
    name: "Ada"
  }
});

state.user.name;       // reactive read inside effects/templates
state.user.name = "Grace"; // reactive write
```

### Notes

* Runtime return value is a `Proxy`.
* Nested objects are wrapped lazily when read.
* Deletes notify listeners by writing `undefined`.

## **5.2 Practical store typing**

For app code, define your store shape:

```ts
type AppState = {
  user: {
    name: string;
    role: string;
  };
  ui: {
    sidebarOpen: boolean;
  };
};

const state = createStore<AppState>({
  user: {
    name: "Ada",
    role: "admin"
  },
  ui: {
    sidebarOpen: true
  }
});
```

---

# **6. View Engine Type Contracts**

## **6.1 `view()`**

```ts
export function view(
  templateStr: string,
  context?: Record<string, unknown>
): Node | DocumentFragment | string;
```

### Runtime behavior

Browser:

```js
const node = view(`<p>{{ message }}</p>`, { message });
document.body.append(node);
```

SSR:

```js
const html = view(`<p>{{ message }}</p>`, { message: "Hello" });
// returns transpiled string, not evaluated final HTML
```

### Return type narrowing

Because `view()` can return different types, browser code can narrow like this:

```js
const result = view(`<p>Hello</p>`);

if (typeof result === "string") {
  console.log("SSR string:", result);
} else {
  document.body.append(result);
}
```

### Recommended browser helper

```ts
export function viewNode(
  template: string,
  context?: Record<string, unknown>
): Node | DocumentFragment {
  const result = view(template, context);

  if (typeof result === "string") {
    throw new Error("viewNode() requires a browser DOM environment.");
  }

  return result;
}
```

---

## **6.2 `ViewContext`**

The runtime accepts any object, but only valid JavaScript identifier keys are injected into expression scope.

```ts
export type ViewContext = Record<string, unknown>;
```

Practical shape:

```ts
type CounterContext = {
  count: () => number;
  setCount: (next: number | ((previous: number) => number)) => void;
};
```

Example:

```js
const ctx = {
  count,
  setCount
};

view(`<button @click="setCount(c => c + 1)">{{ count }}</button>`, ctx);
```

---

## **6.3 `ModelAccessor<T>` for `rn-model`**

```ts
export interface ModelAccessor<T> {
  (): T;
  (next: T): void;
}
```

Adapter:

```ts
export function model<T>(
  get: () => T,
  set: (next: T) => void
): ModelAccessor<T> {
  return function accessor(next?: T) {
    if (arguments.length) {
      set(next as T);
      return undefined as void;
    }

    return get();
  } as ModelAccessor<T>;
}
```

Usage:

```js
const [name, setName] = createSignal("Ada");

const nameModel = model(name, setName);

view(`
  <input rn-model="nameModel" />
  <p>{{ name }}</p>
`, {
  name,
  nameModel
});
```

---

# **7. Tagged Template Type Contracts**

## **7.1 `html`` `**

```ts
export function html(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Node | DocumentFragment | string;
```

### Runtime behavior

Browser:

```js
const node = html`<p>Hello ${name}</p>`;
document.body.append(node);
```

SSR:

```js
const out = html`<p>Hello ${() => "Ada"}</p>`;
// returns string
```

### Interpolation values

Supported value shapes:

```ts
type HtmlValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Node
  | DocumentFragment
  | Array<string | number | Node>
  | (() => unknown);
```

### Practical helper

```ts
export type HtmlResult = Node | DocumentFragment | string;
```

---

# **8. Reconciliation Type Contracts**

## **8.1 `reconcile()`**

```ts
export interface ReconcileOptions {
  getNodeKey?: (node: Node) => string | null;
}

export function reconcile(
  fromNode: Node,
  toNodeOrHtml: Node | string,
  options?: ReconcileOptions
): Node;
```

### Runtime behavior

```js
reconcile(existingNode, nextNode);

reconcile(existingNode, `<div>Next</div>`);

reconcile(existingNode, nextNode, {
  getNodeKey(node) {
    return node.nodeType === 1
      ? node.getAttribute("data-id")
      : null;
  }
});
```

### Important typing note

The implementation currently ignores `childrenOnly`, even though another part of the module passes it.

Do not declare this as supported:

```ts
// Avoid documenting this as active behavior:
type ReconcileOptions = {
  childrenOnly?: boolean;
};
```

Only `getNodeKey` is consumed by the implementation.

---

# **9. SSR Type Contracts**

## **9.1 `renderToString()`**

```ts
export function renderToString(
  component: (() => string) | string
): string;
```

### Runtime behavior

```js
renderToString(() => html`<p>Hello</p>`);
renderToString("<p>Hello</p>");
```

### Notes

* If the component throws, returns `""`.
* Best paired with `html`` ` for SSR-style string output.

---

# **10. Router Type Contracts**

## **10.1 `createRouter()`**

```ts
export type RouteComponent = () => Node;

export type RouteTable = Record<string, RouteComponent>;

export function createRouter(
  routes: RouteTable
): () => Node;
```

### Runtime behavior

```js
const router = createRouter({
  "/": () => view(`<h1>Home</h1>`),
  "/about": () => view(`<h1>About</h1>`),
  "404": () => view(`<h1>Not Found</h1>`)
});
```

### More precise browser type

Because `view()` may technically return a string in SSR, route components should be browser-only and return DOM nodes:

```ts
type BrowserRouteComponent = () => Node | DocumentFragment;
```

However, the router itself returns either a route result or a fallback `TextNode`.

### Runtime constraints

* Browser-only.
* Uses `window.location.hash`.
* Uses `document.createTextNode()` for missing routes.
* No teardown API for installed listeners.

---

# **11. Resource Type Contracts**

## **11.1 `createResource<T>()`**

```ts
export interface ResourceMeta<E = unknown> {
  loading: () => boolean;
  error: () => E | null;
}

export function createResource<T = unknown, E = unknown>(
  fetcher: () => Promise<T> | T
): [
  data: () => T | undefined,
  meta: ResourceMeta<E>
];
```

### Runtime behavior

```js
const [user, meta] = createResource(() =>
  fetch("/api/user").then(r => r.json())
);
```

### Notes

* `data()` is initially `undefined`.
* `loading()` starts as `true`.
* `error()` starts as `null`.
* Previous async runs are logically cancelled via `onCleanup()`.

### Caveat

The implementation wraps `fetcher()` in `Promise.resolve(fetcher())`.

If `fetcher()` throws synchronously before returning, that throw can escape the promise chain. In production, prefer:

```js
const [data, meta] = createResource(() => {
  return Promise.resolve()
    .then(() => riskySyncWork())
    .then(() => fetch("/api/data"))
    .then(res => res.json());
});
```

---

# **12. Persistence Type Contracts**

## **12.1 `createPersistedSignal<T>()`**

```ts
export function createPersistedSignal<T>(
  key: string,
  initialValue: T
): Signal<T>;
```

### Runtime behavior

```js
const [theme, setTheme] = createPersistedSignal("theme", "light");
```

### Notes

* Browser: loads/saves JSON through `localStorage`.
* SSR: falls back to `createSignal(initialValue)`.
* Storage errors are caught and logged.

---

# **13. HTTP Client Type Contracts**

## **13.1 `HTTPError`**

```ts
export class HTTPError extends Error {
  name: "HTTPError";
  response: Response;
  data: unknown;

  constructor(response: Response, data: unknown);
}
```

### Runtime behavior

Thrown when a `fetch()` response is not OK.

---

## **13.2 `CircuitOpenError`**

```ts
export class CircuitOpenError extends Error {
  name: "CircuitOpenError";

  constructor(path: string);
}
```

### Runtime note

The class exists, but active circuit breaker behavior is not implemented in `HTTPClient.request()` in this build.

---

## **13.3 `HTTPClientOptions`**

```ts
export interface HTTPClientOptions {
  headers?: Record<string, string>;

  retries?: number;
  retryDelay?: number;
  timeout?: number;

  backoffStrategy?: "exponential" | string;
  backoffFactor?: number;

  circuitBreaker?: {
    enabled?: boolean;
    failureThreshold?: number;
    recoveryTimeout?: number;
  };

  metricsEnabled?: boolean;
}
```

### Runtime defaults

```js
{
  headers: {},
  retries: 1,
  retryDelay: 1000,
  timeout: 10000,
  backoffStrategy: "exponential",
  backoffFactor: 2,
  circuitBreaker: {
    enabled: false,
    failureThreshold: 5,
    recoveryTimeout: 60000
  },
  metricsEnabled: false
}
```

### Caveat

`backoffStrategy`, `backoffFactor`, `circuitBreaker`, and `metricsEnabled` are present in the default object, but not fully consumed by request logic in this build.

---

## **13.4 `HTTPRequestOptions`**

```ts
export interface HTTPRequestOptions extends HTTPClientOptions {
  cache?: {
    prefix?: string;
    ttl?: number;
  };

  [key: string]: unknown;
}
```

### Runtime caveat

The module uses `opts.cache` as custom localStorage cache configuration, but `fetch()` also has a native `cache` option.

A production wrapper may want a safer name:

```ts
interface AppRequestOptions extends Omit<RequestInit, "cache"> {
  rnCache?: {
    prefix?: string;
    ttl?: number;
  };
}
```

Then translate `rnCache` into the module’s expected `cache` field before calling `client.get()`.

---

## **13.5 `HTTPClient`**

```ts
export class HTTPClient {
  baseURL: string;
  defaultOptions: HTTPClientOptions;

  interceptors: {
    request: Array<(ctx: RequestInterceptorContext) =>
      RequestInterceptorContext | void | Promise<RequestInterceptorContext | void>>;
    response: Array<(res: ResponseWrapperLike) =>
      ResponseWrapperLike | void | Promise<ResponseWrapperLike | void>>;
  };

  state: {
    pending: number;
    lastError: unknown;
    online: boolean;
  };

  cacheDefaults: {
    prefix: string;
    ttl: number;
  };

  constructor(baseURL?: string, defaultOptions?: HTTPClientOptions);

  useRequest(
    fn: (ctx: RequestInterceptorContext) =>
      RequestInterceptorContext | void | Promise<RequestInterceptorContext | void>
  ): this;

  useResponse(
    fn: (res: ResponseWrapperLike) =>
      ResponseWrapperLike | void | Promise<ResponseWrapperLike | void>
  ): this;

  request(
    method: string,
    path: string,
    data?: unknown,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  get(path: string, opts?: HTTPRequestOptions): Promise<ResponseWrapperLike>;
  post(path: string, data?: unknown, opts?: HTTPRequestOptions): Promise<ResponseWrapperLike>;
  put(path: string, data?: unknown, opts?: HTTPRequestOptions): Promise<ResponseWrapperLike>;
  delete(path: string, opts?: HTTPRequestOptions): Promise<ResponseWrapperLike>;

  ws(path: string, protocols?: string | string[]): WebSocketClient;
}
```

Helper types:

```ts
export interface RequestInterceptorContext {
  url: string;
  options: Record<string, unknown>;
}

export interface ResponseWrapperLike {
  ok: boolean;
  status: number;
  headers: Headers;
  clone(): ResponseWrapperLike;
  json(): Promise<unknown>;
  text(): Promise<string>;
  abort(): void;
}
```

---

## **13.6 `createClient()`**

```ts
export function createClient(
  baseURL?: string,
  options?: HTTPClientOptions
): HTTPClient;
```

### Runtime behavior

```js
const api = createClient("/api", {
  retries: 1,
  timeout: 10000
});
```

---

# **14. WebSocket Type Contracts**

## **14.1 `WebSocketClient`**

```ts
export class WebSocketClient {
  url: string;
  protocols?: string | string[];
  ws: WebSocket | null;

  handlers: Record<string, Array<(data: unknown) => void>>;

  messageQueue: unknown[];
  maxQueueLength: number;
  queueSuspended: boolean;

  shouldReconnect: boolean;
  reconnectInterval: number;

  constructor(
    url: string,
    protocols?: string | string[],
    options?: { metricsEnabled?: boolean }
  );

  on(event: string, fn: (data: unknown) => void): void;
  trigger(event: string, data: unknown): void;

  connect(): void;
  send(msg: unknown): void;
  queue(msg: unknown): void;
  flushQueue(): void;
}
```

### Runtime event names

```ts
type WebSocketClientEvent =
  | "open"
  | "message"
  | "close"
  | "error"
  | string;
```

---

## **14.2 `RawSocketOptions`**

```ts
export interface RawSocketOptions {
  autoConnect?: boolean;
  reconnectInterval?: number;
}
```

Runtime defaults:

```js
{
  autoConnect: true,
  reconnectInterval: 2000
}
```

---

## **14.3 `RawSocket`**

```ts
export class RawSocket {
  url: string;
  opts: Required<RawSocketOptions>;

  status: "idle" | "connecting" | "open" | "closed";

  constructor(url: string, opts?: RawSocketOptions);

  connect(): void;
  disconnect(): void;

  emit(event: string, data: unknown): void;

  on(
    event: string,
    fn: (data: unknown) => void
  ): () => void;

  off(
    event: string,
    fn: (data: unknown) => void
  ): void;
}
```

## **14.4 `createSocket()`**

```ts
export function createSocket(
  url: string,
  options?: RawSocketOptions
): RawSocket;
```

---

# **15. Full Suggested `.d.ts` File**

Save this as:

```txt
resources/assets/js/reactive/renderer/view.d.ts
```

or place it beside your app wrapper module.

```ts
export type SignalGetter<T> = () => T;

export type SignalSetter<T> = (
  next: T | ((previous: T) => T)
) => void;

export type Signal<T> = [
  read: SignalGetter<T>,
  write: SignalSetter<T>
];

export type CleanupFunction = () => void;

export interface ModelAccessor<T> {
  (): T;
  (next: T): void;
}

export function createSignal<T = unknown>(
  initialValue?: T
): Signal<T>;

export function createEffect(
  fn: () => void
): void;

export function createMemo<T>(
  fn: () => T
): SignalGetter<T>;

export function onCleanup(
  fn: CleanupFunction
): void;

export function onMount(
  fn: () => void
): void;

export function createStore<T extends object = Record<string, unknown>>(
  initialState?: T
): T;

export function view(
  templateStr: string,
  context?: Record<string, unknown>
): Node | DocumentFragment | string;

export function html(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Node | DocumentFragment | string;

export interface ReconcileOptions {
  getNodeKey?: (node: Node) => string | null;
}

export function reconcile(
  fromNode: Node,
  toNodeOrHtml: Node | string,
  options?: ReconcileOptions
): Node;

export function renderToString(
  component: (() => string) | string
): string;

export type RouteComponent = () => Node;

export type RouteTable = Record<string, RouteComponent>;

export function createRouter(
  routes: RouteTable
): () => Node;

export interface ResourceMeta<E = unknown> {
  loading: () => boolean;
  error: () => E | null;
}

export function createResource<T = unknown, E = unknown>(
  fetcher: () => Promise<T> | T
): [
  data: () => T | undefined,
  meta: ResourceMeta<E>
];

export function createPersistedSignal<T>(
  key: string,
  initialValue: T
): Signal<T>;

export class HTTPError extends Error {
  name: "HTTPError";
  response: Response;
  data: unknown;

  constructor(response: Response, data: unknown);
}

export class CircuitOpenError extends Error {
  name: "CircuitOpenError";

  constructor(path: string);
}

export interface HTTPClientOptions {
  headers?: Record<string, string>;

  retries?: number;
  retryDelay?: number;
  timeout?: number;

  backoffStrategy?: "exponential" | string;
  backoffFactor?: number;

  circuitBreaker?: {
    enabled?: boolean;
    failureThreshold?: number;
    recoveryTimeout?: number;
  };

  metricsEnabled?: boolean;
}

export interface HTTPRequestOptions extends HTTPClientOptions {
  cache?: {
    prefix?: string;
    ttl?: number;
  };

  [key: string]: unknown;
}

export interface RequestInterceptorContext {
  url: string;
  options: Record<string, unknown>;
}

export interface ResponseWrapperLike {
  ok: boolean;
  status: number;
  headers: Headers;
  clone(): ResponseWrapperLike;
  json(): Promise<unknown>;
  text(): Promise<string>;
  abort(): void;
}

export class WebSocketClient {
  url: string;
  protocols?: string | string[];
  ws: WebSocket | null;

  handlers: Record<string, Array<(data: unknown) => void>>;

  messageQueue: unknown[];
  maxQueueLength: number;
  queueSuspended: boolean;

  shouldReconnect: boolean;
  reconnectInterval: number;

  constructor(
    url: string,
    protocols?: string | string[],
    options?: { metricsEnabled?: boolean }
  );

  on(event: string, fn: (data: unknown) => void): void;
  trigger(event: string, data: unknown): void;

  connect(): void;
  send(msg: unknown): void;
  queue(msg: unknown): void;
  flushQueue(): void;
}

export class HTTPClient {
  baseURL: string;
  defaultOptions: HTTPClientOptions;

  interceptors: {
    request: Array<
      (
        ctx: RequestInterceptorContext
      ) =>
        | RequestInterceptorContext
        | void
        | Promise<RequestInterceptorContext | void>
    >;

    response: Array<
      (
        res: ResponseWrapperLike
      ) =>
        | ResponseWrapperLike
        | void
        | Promise<ResponseWrapperLike | void>
    >;
  };

  state: {
    pending: number;
    lastError: unknown;
    online: boolean;
  };

  cacheDefaults: {
    prefix: string;
    ttl: number;
  };

  constructor(baseURL?: string, defaultOptions?: HTTPClientOptions);

  useRequest(
    fn: (
      ctx: RequestInterceptorContext
    ) =>
      | RequestInterceptorContext
      | void
      | Promise<RequestInterceptorContext | void>
  ): this;

  useResponse(
    fn: (
      res: ResponseWrapperLike
    ) =>
      | ResponseWrapperLike
      | void
      | Promise<ResponseWrapperLike | void>
  ): this;

  request(
    method: string,
    path: string,
    data?: unknown,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  get(
    path: string,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  post(
    path: string,
    data?: unknown,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  put(
    path: string,
    data?: unknown,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  delete(
    path: string,
    opts?: HTTPRequestOptions
  ): Promise<ResponseWrapperLike>;

  ws(
    path: string,
    protocols?: string | string[]
  ): WebSocketClient;
}

export function createClient(
  baseURL?: string,
  options?: HTTPClientOptions
): HTTPClient;

export interface RawSocketOptions {
  autoConnect?: boolean;
  reconnectInterval?: number;
}

export class RawSocket {
  url: string;

  opts: {
    autoConnect: boolean;
    reconnectInterval: number;
  };

  status: "idle" | "connecting" | "open" | "closed";

  constructor(url: string, opts?: RawSocketOptions);

  connect(): void;
  disconnect(): void;

  emit(event: string, data: unknown): void;

  on(
    event: string,
    fn: (data: unknown) => void
  ): () => void;

  off(
    event: string,
    fn: (data: unknown) => void
  ): void;
}

export function createSocket(
  url: string,
  options?: RawSocketOptions
): RawSocket;
```

---

# **16. Recommended App Wrapper Types**

For production teams, a small wrapper can make app code safer than importing the raw module everywhere.

## **16.1 Runtime wrapper**

```ts
import {
  createSignal,
  view
} from "/resources/assets/js/reactive/renderer/view.js";

export {
  createSignal,
  createEffect,
  createMemo,
  createStore,
  createResource,
  createPersistedSignal,
  view,
  html,
  renderToString
} from "/resources/assets/js/reactive/renderer/view.js";

export function model<T>(
  get: () => T,
  set: (next: T) => void
) {
  return function accessor(next?: T) {
    if (arguments.length) {
      return set(next as T);
    }

    return get();
  };
}

export function browserView(
  template: string,
  context?: Record<string, unknown>
): Node | DocumentFragment {
  const result = view(template, context);

  if (typeof result === "string") {
    throw new Error("browserView() requires a DOM environment.");
  }

  return result;
}
```

## **16.2 Why this wrapper helps**

It gives your team:

* a standard `model()` helper for `rn-model`
* a browser-only `view()` wrapper
* one import location for future upgrades
* a place to add sanitizers, URL guards, HTTP interceptors, and socket validation

---

# **17. Type Safety Gotchas**

## **17.1 `view()` cannot guarantee DOM output**

Do not type `view()` as returning only `Node`.

Correct:

```ts
Node | DocumentFragment | string
```

Because SSR mode returns a string.

---

## **17.2 `createEffect()` cannot be disposed**

Do not type it like:

```ts
function createEffect(fn: () => void): () => void;
```

Correct:

```ts
function createEffect(fn: () => void): void;
```

---

## **17.3 `rn-model` is not the same as `createSignal()`**

Incorrect:

```js
const [name, setName] = createSignal("");
view(`<input rn-model="name">`, { name });
```

This passes a getter function, but not a setter-compatible function.

Correct:

```js
const [name, setName] = createSignal("");

function nameModel(next) {
  if (arguments.length) return setName(next);
  return name();
}

view(`<input rn-model="nameModel">`, { nameModel });
```

---

## **17.4 HTTP cached responses are not full native `Response` objects**

The HTTP client returns a wrapper object, not a native `Response`.

On cache hits, the internally wrapped object is minimal. Treat the return as “response-like”, not as a full browser `Response`.

Use:

```js
const data = await res.json();
```

Avoid assuming every native `Response` method is present in every path.

---

# **18. Summary**

This module is plain JavaScript, but its runtime contracts are stable enough to describe with TypeScript-style declarations.

The most important contracts are:

* `createSignal<T>() -> [getter, setter]`
* `createEffect(fn) -> void`
* `view(...) -> Node | DocumentFragment | string`
* `html`` -> Node | DocumentFragment | string`
* `rn-model` needs a dual-mode callable model accessor
* `reconcile()` only consumes `getNodeKey` from options
* `createResource<T>() -> [dataGetter, { loading, error }]`
* `createClient()` returns an `HTTPClient` with response-wrapper semantics
* `createSocket()` returns a `RawSocket` with event cleanup from `.on()`

Adding a `.d.ts` file or app wrapper gives teams a safer development experience without changing the runtime module.

---

Reply: **“Begin Chapter 20”** to continue.
