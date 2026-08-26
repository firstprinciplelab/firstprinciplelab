export * from './browser.js';
export * from './protocol.js';
export * from './props.js';
export * from './tree.js';
export * from './views.js';
export {
  LiveOperationConflictError,
  LiveOperationLedger,
  LiveActionSchedulerError,
  LiveActionScheduler,
  LiveResumeRegistry,
} from '../live-vnext.js';
export type {
  LiveOperationRecord,
  LiveOperationLedgerOptions,
  LiveActionSchedulerOptions,
  LiveResumeRecord,
} from '../live-vnext.js';

export interface LiveConnectionOptions {
  transport: 'ws' | 'tcp' | string;
  socket: unknown;
  logger?: Console | Record<string, (...args: unknown[]) => unknown>;
}

export class LiveConnection {
  constructor(options: LiveConnectionOptions);
  transport: string;
  socket: unknown;
  rooms: Set<string>;
  meta: Record<string, unknown>;
  protocolVersion: number;
  capabilities: string[];
  id(): string;
  join(room: string): unknown;
  leave(room: string): unknown;
  send(event: string, data?: unknown): boolean;
  sendEnvelope(type: string, payload?: unknown, meta?: Record<string, unknown>): boolean;
  close(code?: number, reason?: string): void;
  snapshot(): Readonly<Record<string, unknown>>;
}

export interface LiveRuntimeOptions extends Record<string, unknown> {
  secret?: string;
  keys?: readonly { id?: string; kid?: string; secret: string; primary?: boolean }[];
  explicitActions?: boolean;
  maxPacketBytes?: number;
  maxActionPayloadBytes?: number;
  maxHtmlBytes?: number;
  actionTimeoutMs?: number;
  batching?: { enabled?: boolean; maxActions?: number; maxBytes?: number | string; maxConcurrency?: number };
  props?: import('./props.js').LivePropsResolverOptions;
  propsResolver?: import('./props.js').LivePropsResolver;
  tree?: import('./tree.js').LiveTreeRegistryOptions & { enabled?: boolean; requireSignedChildren?: boolean };
  treeRegistry?: import('./tree.js').LiveComponentTreeRegistry;
  views?: Record<string, unknown>;
  viewRenderer?: import('./views.js').LiveViewRenderer;
}

export interface LiveComponentRenderResult {
  readonly html: string;
  readonly view: import('./views.js').LiveViewPublicMetadata | null;
  readonly [key: string]: unknown;
}

export class LiveRuntime {
  constructor(app: unknown, options?: LiveRuntimeOptions);
  app: unknown;
  register(name: string, ComponentClass: typeof LiveComponent): this;
  manifest(): Readonly<Record<string, unknown>>;
  health(): Readonly<Record<string, unknown>>;
  renderComponent(name: string, props?: Record<string, unknown>, context?: Record<string, unknown>): Promise<string>;
  renderComponentResult(name: string, props?: Record<string, unknown>, context?: Record<string, unknown>): Promise<LiveComponentRenderResult>;
  renderChild(parent: LiveComponent, name: string, props?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  onConnect(connection: LiveConnection): LiveConnection;
  onDisconnect(connection: LiveConnection): Promise<void>;
  handleHello(connection: LiveConnection, payload?: Record<string, unknown>): Promise<unknown>;
  handleResume(connection: LiveConnection, payload?: Record<string, unknown>): Promise<unknown>;
  handleCancel(connection: LiveConnection, payload?: Record<string, unknown>): Promise<unknown>;
  handleActionStatus(connection: LiveConnection, payload?: Record<string, unknown>): Promise<unknown>;
  handlePing(connection: LiveConnection, payload?: unknown): unknown;
  handleJoin(connection: LiveConnection, room: string, payload?: Record<string, unknown>): Promise<unknown>;
  handleLeave(connection: LiveConnection, room: string): Promise<unknown>;
  handleDispatchSignal(connection: LiveConnection, payload: Record<string, unknown>, broadcaster?: Function): Promise<unknown>;
  handleNavigate(connection: LiveConnection, payload: Record<string, unknown>): Promise<unknown>;
  handleLiveAction(connection: LiveConnection, payload: Record<string, unknown>, broadcaster?: Function): Promise<unknown>;
  handleLiveBatch(connection: LiveConnection, payload: Record<string, unknown>, broadcaster?: Function): Promise<unknown>;
  close(): Promise<void>;
}

export class LiveProtocolRouter {
  constructor(runtime: LiveRuntime, options?: Record<string, unknown>);
  attachWs(endpoint: unknown): this;
  attachTcp(endpoint: unknown): this;
  close(): Promise<void>;
  snapshot(): Readonly<Record<string, unknown>>;
}

export class LiveComponent {
  static key?: string;
  static view?: string | import('./views.js').LiveViewDescriptorInput;
  static rootTag?: string;
  static props?: Record<string, import('./props.js').LivePropDefinition | import('./props.js').LivePropType | import('./props.js').LivePropOptions>;
  static actions?: readonly string[] | Record<string, unknown>;
  static shouldPersist?: boolean;
  static persistScope?: string;
  static persistKey?: string | null;
  static persistFields?: readonly string[] | null;
  static shouldBroadcast?: boolean;
  static broadcastRoom?: string | null;
  static broadcastFields?: readonly string[] | null;
  constructor(context?: Record<string, unknown>);
  readonly cid: string | null;
  readonly componentName: string | null;
  readonly treeId: string | null;
  readonly rootId: string | null;
  readonly parentId: string | null;
  readonly componentKey: string | null;
  readonly treePath: string | null;
  readonly treeDepth: number;
  readonly treeGeneration: number;
  readonly componentRevision: number;
  readonly propsRevision: string | null;
  readonly publicPropsRevision: string | null;
  readonly stateRevision: string | null;
  readonly renderRevision: number;
  readonly props: Readonly<Record<string, unknown>>;
  readonly publicProps: Readonly<Record<string, unknown>>;
  readonly protectedProps: Readonly<Record<string, unknown>>;
  readonly sensitiveProps: readonly string[];
  readonly viewRenderer: import('./views.js').LiveViewRenderer | null;
  boot(): Promise<void>;
  mount(props?: Record<string, unknown>): Promise<void>;
  hydrate(data: Record<string, unknown>): void;
  hydrated(): Promise<void>;
  dehydrateHook(state: Record<string, unknown>): Promise<void>;
  applySync(sync: Record<string, unknown>): void;
  dehydrate(): Record<string, unknown>;
  getListeners(): Record<string, string>;
  dispatchBrowserEvent(event: string, data?: unknown): this;
  emit(event: string, data?: unknown): this;
  takeBrowserEvents(): unknown[];
  error(field: string, message: string): this;
  errors(): Record<string, string[]>;
  clearErrors(): this;
  beforeAction(context: Record<string, unknown>): Promise<void>;
  afterAction(context: Record<string, unknown>): Promise<void>;
  propsUpdating(changes: Record<string, unknown>, context: Record<string, unknown>): Promise<void>;
  propsUpdated(changes: Record<string, unknown>, context: Record<string, unknown>): Promise<void>;
  beforeRender(context: Record<string, unknown>): Promise<void>;
  rendering(context: Record<string, unknown>): Promise<void>;
  rendered(context: Record<string, unknown>): Promise<void>;
  exception(error: unknown, context: Record<string, unknown>): Promise<boolean>;
  unmount(context: Record<string, unknown>): Promise<void>;
  destroy(): Promise<void>;
  child(name: string, props?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  onDispose(callback: (context: Record<string, unknown>) => unknown | Promise<unknown>): () => void;
  dispose(context?: Record<string, unknown>): Promise<boolean>;
  getBroadcastRoom(defaultRoom?: string | null): string | null;
  renderInner(): Promise<string>;
  renderContent(context?: Record<string, unknown>): Promise<string>;
  wrapContent(inner: string, options?: Record<string, unknown>): Promise<string>;
  renderRoot(options: Record<string, unknown>): Promise<string>;
}

export class ComponentRegistry {
  register(name: string, ComponentClass: typeof LiveComponent): this;
  resolve(name: string): typeof LiveComponent;
  has(name: string): boolean;
  list(): string[];
  autoRegisterFromDir(directory: string, options?: { prefix?: string }): Promise<number>;
}

export class LiveForm<T extends Record<string, unknown> = Record<string, unknown>> {
  constructor(initial?: T);
  data: T;
  errors: Record<string, string[]>;
  rules(rules?: Record<string, string | string[]>): this;
  submit(action: string): this;
  set(path: string, value: unknown): this;
  get(path: string, fallback?: unknown): unknown;
  reset(next?: Partial<T> | null): this;
  validate(): boolean;
  toJSON(): Readonly<Record<string, unknown>>;
}
export function form<T extends Record<string, unknown> = Record<string, unknown>>(initial?: T): LiveForm<T>;

export class LiveActionDefinition {
  constructor(options?: Record<string, unknown>);
  public(): this;
  private(): this;
  auth(enabled?: boolean): this;
  can(ability: string): this;
  middleware(...items: unknown[]): this;
  rateLimit(spec: unknown): this;
  validate(validator: unknown): this;
  do(handler: Function): this;
}
export function action(handlerOrOptions?: Function | Record<string, unknown>): LiveActionDefinition;
export function resolveLiveAction(component: LiveComponent, actionName: string, options?: Record<string, unknown>): unknown;

export class LiveMetrics {
  constructor(options?: Record<string, unknown>);
  start(): number;
  inc(name: string, amount?: number, labels?: Record<string, string | number>): number;
  set(name: string, value: number, labels?: Record<string, string | number>): number;
  observe(name: string, value: number, labels?: Record<string, string | number>): number;
  event(name: string, data?: Record<string, unknown>): void;
  time(name: string, started: number, labels?: Record<string, string | number>): number;
  snapshot(): Readonly<Record<string, unknown>>;
  prometheus(prefix?: string): string;
}

export class LiveRoomPolicy {
  constructor(options?: Record<string, unknown>);
  room(pattern: string): unknown;
  allow(pattern: string, authorize?: Function | null): unknown;
  deny(pattern: string): unknown;
  find(room: string): unknown;
  authorize(room: string, context?: Record<string, unknown>): Promise<boolean>;
  join(connection: LiveConnection, room: string, context?: Record<string, unknown>): Promise<boolean>;
  leave(connection: LiveConnection, room: string): boolean;
  snapshot(): Readonly<Record<string, unknown>>;
}

export abstract class LiveStateStore {
  get(key: string): Promise<unknown>;
  put(key: string, state: unknown, options?: Record<string, unknown>): Promise<unknown>;
  compareAndSwap(key: string, state: unknown, options?: Record<string, unknown>): Promise<unknown>;
  lock<T>(key: string, fn: () => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  snapshot(key: string): Promise<unknown>;
  history(key: string): Promise<unknown[]>;
  destroy(key: string): Promise<boolean>;
  close(): Promise<void>;
}
export class MemoryLiveStateStore extends LiveStateStore { constructor(options?: Record<string, unknown>); }
export class RedisLiveStateStore extends LiveStateStore { constructor(redis: unknown, options?: Record<string, unknown>); }

export class LiveCluster {
  constructor(options?: Record<string, unknown>);
  start(): Promise<this>;
  stop(): Promise<void>;
  publish(type: string, payload?: unknown): Promise<unknown>;
  broadcast(room: string, event: string, payload?: unknown): Promise<unknown>;
}

export class LivePageRenderer {
  constructor(app: unknown, options?: Record<string, unknown>);
  isEnabled(): boolean;
  settings(): Record<string, unknown>;
  safeSettings(): Record<string, unknown>;
  renderLiveRoute(context?: Record<string, unknown>): Promise<unknown>;
  applySdspaHeaders(response: unknown, meta?: Record<string, unknown>): unknown;
  manifest(): Readonly<Record<string, unknown>>;
  renderConfigJson(extra?: Record<string, unknown>): string;
}
export function createLivePageRenderer(app: unknown, options?: Record<string, unknown>): LivePageRenderer;

export class LiveServiceProvider { constructor(app: unknown); register(): void; boot(): Promise<void>; teardown(): Promise<void>; }
export class LiveDoctorCommand { constructor(app: unknown); handle(): Promise<unknown>; }
export class LivePageDoctorCommand { constructor(app: unknown); handle(): Promise<unknown>; }
export class LivePageInstallCommand { constructor(app: unknown); handle(): Promise<unknown>; }
export class LiveViewDoctorCommand { constructor(app: unknown); handle(): Promise<unknown>; }
export class MakeLiveMarkdownCommand { constructor(app: unknown); handle(...args: unknown[]): Promise<unknown>; }

export function signChecksum(payload: unknown, secret: string): string;
export function verifyChecksum(payload: unknown, signature: string, secret: string): boolean;
export function signSnapshot(snapshot: unknown, secretOrKeyRing: unknown, options?: Record<string, unknown>): unknown;
export function verifySnapshot(token: unknown, secretOrKeyRing: unknown, options?: Record<string, unknown>): unknown;
export function createSnapshot(input?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export function checksumContract(): Readonly<Record<string, unknown>>;
export function normalizeKeyRing(input: unknown, options?: Record<string, unknown>): readonly Readonly<Record<string, unknown>>[];
export function assertLiveSecretConfigured(input: unknown, options?: Record<string, unknown>): true;
export function createLive(app: unknown, options?: LiveRuntimeOptions): Promise<{ runtime: LiveRuntime; router: LiveProtocolRouter }>;
