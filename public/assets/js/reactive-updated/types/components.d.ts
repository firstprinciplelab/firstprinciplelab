export interface Signal<T> {
  (): T;
  set(value: T | ((current: T) => T)): T;
  readonly peek?: () => T;
  value?: T;
}

export interface ReactiveComponentContext<
  State extends Record<string, unknown> = Record<string, unknown>,
  Props extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly component: ReactiveComponent<State, Props>;
  readonly id: string;
  readonly key: string;
  readonly host: Element | null;
  readonly root: Element | null;
  readonly refs: Map<string, Element>;
  readonly state: State;
  readonly props: Readonly<Props>;
  readonly status: string;
  readonly pending: Signal<boolean>;
  readonly error: Signal<Error | null>;
  readonly signal: AbortSignal;
  dispatch(name: string, params?: unknown[] | unknown, options?: ReactiveActionOptions): Promise<unknown>;
  emit(name: string, detail?: unknown, options?: Record<string, unknown>): ReactiveComponent<State, Props>;
  onCleanup(callback: () => void | Promise<void>): unknown;
  [key: string]: unknown;
}

export interface ReactiveActionOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  concurrency?: number;
  swallowErrors?: boolean;
  [key: string]: unknown;
}

export interface ReactiveComponentMountOptions {
  id?: string;
  registry?: ReactiveComponentRegistry;
  runtime?: unknown;
  container?: unknown;
  parent?: ReactiveComponent | null;
  replace?: boolean;
  swallowErrors?: boolean;
  [key: string]: unknown;
}

export interface ReactiveComponentDefinition<
  State extends Record<string, unknown> = Record<string, unknown>,
  Props extends Record<string, unknown> = Record<string, unknown>,
> {
  key?: string;
  name?: string;
  aliases?: string[];
  props?: Record<string, unknown> | string[];
  actions?: string[] | Record<string, unknown>;
  metadata?: Record<string, unknown>;
  state?: State | ((this: ReactiveComponent<State, Props>, props: Props) => State | Promise<State>);
  initialState?: State;
  computed?: Record<string, (this: ReactiveComponent<State, Props>) => unknown>;
  effects?: Array<(this: ReactiveComponent<State, Props>, context: ReactiveComponentContext<State, Props>) => unknown>;
  watch?: Record<string, unknown>;
  watchers?: Record<string, unknown>;
  bindings?: Record<string, unknown> | ((this: ReactiveComponent<State, Props>) => Record<string, unknown>);
  methods?: Record<string, (...args: any[]) => any>;
  render?: string | Node | ((this: ReactiveComponent<State, Props>, context: ReactiveComponentContext<State, Props>) => unknown);
  template?: string | Node | ((this: ReactiveComponent<State, Props>, context: ReactiveComponentContext<State, Props>) => unknown);
  setup?: (this: ReactiveComponent<State, Props>, context: ReactiveComponentContext<State, Props>) => unknown;
  [key: string]: unknown;
}

export class ReactiveComponentError extends Error {
  code: string;
  status: number;
  component: string | null;
  action: string | null;
  details: Record<string, unknown> | null;
  toJSON(): Record<string, unknown>;
}

export type ReactiveComponentConstructor = new (...args: any[]) => any;

export class ReactiveComponent<
  State extends Record<string, unknown> = Record<string, unknown>,
  Props extends Record<string, unknown> = Record<string, unknown>,
> {
  static key: string | null;
  static actions: string[] | Record<string, unknown>;
  static props: Record<string, unknown> | string[];
  static aliases: string[];
  static metadata: Record<string, unknown>;
  static componentKey(): string;
  static isReactiveComponent(value: unknown): boolean;
  static mount<T extends typeof ReactiveComponent>(
    this: T,
    target: string | Element,
    props?: Record<string, unknown>,
    options?: ReactiveComponentMountOptions,
  ): Promise<InstanceType<T>>;

  readonly id: string;
  readonly key: string;
  readonly props: Readonly<Props>;
  readonly state: State;
  readonly host: Element | null;
  readonly root: Element | null;
  readonly refs: Map<string, Element>;
  readonly children: Set<ReactiveComponent>;
  readonly signal: AbortSignal;
  readonly pending: Signal<boolean>;
  readonly error: Signal<Error | null>;
  readonly errorMessage: Signal<string>;
  readonly status: string;
  readonly isMounted: boolean;
  readonly isDisposed: boolean;

  constructor(props?: Partial<Props>, options?: ReactiveComponentMountOptions);
  initialState(props?: Props): State | Promise<State>;
  computedState(): Record<string, (this: this, state: State, props: Props) => unknown>;
  effects(): Array<(this: this, context: ReactiveComponentContext<State, Props>) => unknown> | Record<string, Function>;
  watchers(): Record<string, unknown>;
  bindings(): Record<string, unknown>;
  render(context?: ReactiveComponentContext<State, Props>): unknown;
  requestUpdate(options?: Record<string, unknown>): Promise<this>;
  setProps(props: Partial<Props>, options?: Record<string, unknown>): Promise<this>;
  dispatch(action: string, params?: unknown[] | unknown, options?: ReactiveActionOptions): Promise<unknown>;
  isPending(action?: string | null): boolean;
  abortActions(reason?: unknown, action?: string | null): number;
  createComputed<T>(getter: (this: this, state: State, props: Props) => T, options?: Record<string, unknown>): Signal<T>;
  createEffect(callback: (this: this, context: ReactiveComponentContext<State, Props>) => unknown, options?: Record<string, unknown>): () => void;
  createWatch(source: unknown, callback: Function, options?: Record<string, unknown>): () => void;
  createWatchEffect(callback: Function, options?: Record<string, unknown>): () => void;
  transaction<T>(callback: (this: this, state: State, props: Props) => T): T;
  withoutTracking<T>(callback: (this: this, state: State, props: Props) => T): T;
  listen(target: EventTarget, type: string, listener: EventListenerOrEventListenerObject | Function, options?: AddEventListenerOptions | boolean): Function;
  timer(callback: Function, delay: number, options?: Record<string, unknown>): unknown;
  observe(observer: object, target?: Element | null, options?: unknown): unknown;
  on(event: string, listener: Function, options?: Record<string, unknown>): () => void;
  emit(event: string, detail?: unknown, options?: Record<string, unknown>): this;
  provide(key: string, value: unknown): unknown;
  inject<T = unknown>(key: string, fallback?: T): T;
  mountChild(component: unknown, target: string | Element, props?: Record<string, unknown>, options?: ReactiveComponentMountOptions): Promise<ReactiveComponent>;
  ref(name: string): Element | null;
  context(extra?: Record<string, unknown>): ReactiveComponentContext<State, Props>;
  snapshot(options?: { includeState?: boolean; includeProps?: boolean }): Readonly<Record<string, unknown>>;
  dispose(reason?: string, options?: { clear?: boolean }): Promise<this>;
  html(value: unknown, options?: Record<string, unknown>): unknown;
}

export class ReactiveComponentRegistry {
  readonly definitions: Map<string, ReactiveComponentConstructor>;
  readonly instancesById: Map<string, ReactiveComponent>;
  readonly booted: boolean;
  readonly frozen: boolean;
  constructor(options?: Record<string, unknown>);
  configure(options?: Record<string, unknown>): this;
  provide(name: string, value: unknown): this;
  resolveService<T = unknown>(name: string, fallback?: T): T;
  use(plugin: unknown, options?: Record<string, unknown>): this;
  register(name: string | ReactiveComponentConstructor | ReactiveComponentDefinition, definition?: unknown, options?: Record<string, unknown>): ReactiveComponentConstructor;
  unregister(name: string, options?: Record<string, unknown>): Promise<boolean>;
  metadata(name: string): Readonly<Record<string, unknown>> | null;
  lazy(name: string, loader: Function, options?: Record<string, unknown>): this;
  alias(alias: string, target: string): this;
  has(name: string): boolean;
  resolve(name: string): Promise<ReactiveComponentConstructor>;
  get(name: string): ReactiveComponentConstructor | null;
  list(): string[];
  freeze(): this;
  unfreeze(): this;
  mount(component: unknown, target: string | Element, props?: Record<string, unknown>, options?: ReactiveComponentMountOptions): Promise<ReactiveComponent>;
  mountElement(element: Element, options?: Record<string, unknown>): Promise<ReactiveComponent | null>;
  mountAll(root?: ParentNode, options?: Record<string, unknown>): Promise<ReactiveComponent[]>;
  reconcile(root?: ParentNode, options?: Record<string, unknown>): Promise<ReactiveComponent[]>;
  disposeElement(element: Element, options?: Record<string, unknown>): Promise<boolean>;
  disposeTree(root: ParentNode, options?: Record<string, unknown>): Promise<number>;
  disposeDisconnected(options?: Record<string, unknown>): Promise<number>;
  instance(target: string | Element): ReactiveComponent | null;
  instances(options?: Record<string, unknown>): ReadonlyArray<Readonly<Record<string, unknown>>>;
  inspect(nameOrId: string, options?: Record<string, unknown>): Readonly<Record<string, unknown>> | null;
  snapshot(): Readonly<Record<string, unknown>>;
  doctor(): Readonly<Record<string, unknown>>;
  boot(options?: Record<string, unknown>): Promise<this>;
  stop(options?: Record<string, unknown>): Promise<this>;
  close(options?: Record<string, unknown>): Promise<void>;
}

export class ReactiveComponentRenderer {
  constructor(options?: Record<string, unknown>);
}

export class ReactiveComponentMetrics {
  constructor(options?: Record<string, unknown>);
  snapshot(): Readonly<Record<string, unknown>>;
}

export function defineReactiveComponent<T extends ReactiveComponentDefinition>(definition: T | ReactiveComponentConstructor | Function): ReactiveComponentConstructor;
export const defineClientComponent: typeof defineReactiveComponent;
export const defineComponent: typeof defineReactiveComponent;
export function componentHtml(value: unknown, options?: { allowInlineStyles?: boolean; allowDataImages?: boolean }): unknown;
export function getReactiveComponentRegistry(options?: Record<string, unknown>): ReactiveComponentRegistry;
export const reactiveComponents: ReactiveComponentRegistry;
export function bootReactiveComponents(options?: Record<string, unknown>): Promise<ReactiveComponentRegistry>;
export function stopReactiveComponents(options?: Record<string, unknown>): Promise<ReactiveComponentRegistry>;
export function reactiveComponentBootState(): Readonly<Record<string, unknown>>;
