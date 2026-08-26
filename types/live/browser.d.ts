export type LiveDomOwner = 'live' | 'reactive' | 'client' | 'hybrid' | 'permanent';
export type LiveOfflinePolicy = 'reject' | 'local-only' | 'queue' | 'optimistic' | 'optimistic-and-queue';
export type LiveOptimisticState = 'pending' | 'acknowledged' | 'committed' | 'rolledBack' | 'conflicted' | 'outcomeUnknown';
export type LiveUploadState = 'idle' | 'negotiating' | 'uploading' | 'finalizing' | 'completed' | 'failed' | 'cancelled';
export type LiveDictionary = Record<string, unknown>;

export interface LiveBrowserControlPlaneOptions {
  engine?: unknown;
  config?: LiveDictionary;
  lifecycle?: LiveLifecycleBus;
  diagnostics?: LiveBrowserDiagnostics;
  capabilities?: LiveCapabilityRegistry;
  id?: string;
}

export class LiveLifecycleBus {
  constructor(options?: LiveDictionary);
  on(event: string, listener: (payload: unknown, envelope: LiveDictionary) => unknown, options?: LiveDictionary): () => void;
  once(event: string, listener: (payload: unknown, envelope: LiveDictionary) => unknown, options?: LiveDictionary): () => void;
  off(event: string, listener?: Function | null): number;
  emit(event: string, payload?: unknown, options?: LiveDictionary): Promise<unknown[]>;
  snapshot(): LiveDictionary;
  close(): void;
}

export class LiveComponentScope {
  constructor(options?: LiveDictionary);
  readonly id: string;
  readonly componentId: string | null;
  readonly signal: AbortSignal;
  readonly closed: boolean;
  use<T>(disposer: T): T;
  resource(name: string): unknown;
  resource<T>(name: string, value: T): T;
  child(options?: LiveDictionary): LiveComponentScope;
  close(reason?: string): Promise<boolean>;
  snapshot(): LiveDictionary;
}

export class LiveCapabilityRegistry {
  constructor(options?: LiveDictionary);
  define(name: string, loader: (context: LiveDictionary) => unknown | Promise<unknown>, options?: LiveDictionary): this;
  has(name: string): boolean;
  get(name: string): unknown;
  load(name: string, context?: LiveDictionary): Promise<unknown>;
  loadAll(names: Iterable<string>, context?: LiveDictionary): Promise<unknown[]>;
  loadEager(context?: LiveDictionary): Promise<unknown[]>;
  snapshot(): LiveDictionary;
  close(): Promise<void>;
}

export class LiveOwnershipRegistry {
  constructor(options?: LiveDictionary);
  normalize(value: unknown, fallback?: LiveDomOwner): LiveDomOwner;
  inspect(node: Node): LiveDictionary;
  scan(root?: ParentNode): LiveDictionary[];
  ownerOf(node: Node): LiveDomOwner;
  boundaryFor(node: Node, options?: LiveDictionary): Element | null;
  isOpaque(node: Node, actorRoot?: Node | null): boolean;
  canMutate(node: Node, options?: LiveDictionary): boolean;
  shouldPreserve(fromNode: Node, actorRoot?: Node | null): boolean;
  forget(root: Node): number;
  snapshot(): LiveDictionary;
  close(): void;
}

export class LiveComponentGraph {
  constructor(options?: LiveDictionary);
  scan(root?: ParentNode): LiveDictionary[];
  adopt(root: Element, options?: LiveDictionary): LiveDictionary;
  get(idOrRoot: string | Element): LiveDictionary | null;
  resolve(node: Node): LiveDictionary | null;
  descendants(idOrRoot: string | Element, options?: LiveDictionary): LiveDictionary[];
  collectSnapshotBundle(idOrRoot: string | Element, options?: LiveDictionary): LiveDictionary[];
  actionMetadata(idOrRoot: string | Element, options?: LiveDictionary): LiveDictionary;
  updateMetadata(idOrRoot: string | Element, metadata?: LiveDictionary): LiveDictionary | null;
  setRevision(id: string, revision: number): boolean;
  addPending(id: string, operationId: string): boolean;
  settlePending(id: string, operationId: string): boolean;
  remove(idOrRoot: string | Element, reason?: string): Promise<boolean>;
  prune(): number;
  snapshot(): LiveDictionary[];
  close(): Promise<void>;
}

export class LiveDomState {
  constructor(options?: LiveDictionary);
  start(document?: Document): this;
  capture(root: Element): LiveDictionary;
  restore(root: Element, snapshot: LiveDictionary): LiveDictionary;
  close(): void;
}

export class LiveTransitionCoordinator {
  constructor(options?: LiveDictionary);
  enter(root: Element, context?: LiveDictionary): Promise<void>;
  leave(root: Element, context?: LiveDictionary): Promise<void>;
  close(): void;
}

export class LiveMorphAdapter {
  constructor(options?: LiveDictionary);
  resolveMorph(): Promise<Function | null>;
  resolveDirectives(): Promise<LiveDictionary | null>;
  patch(root: Element, html: string, options?: LiveDictionary): Promise<Element>;
}

export class LivePatchPipeline {
  constructor(options?: LiveDictionary);
  apply(input?: LiveDictionary): Promise<LiveDictionary>;
  resolveRecord(input: LiveDictionary): LiveDictionary | null;
  flush(): Promise<unknown[]>;
  close(): void;
}

export class LiveReactiveAdapter {
  constructor(options?: LiveDictionary);
  runtime(): Promise<LiveDictionary>;
  attach(componentOrId: string | Element, options?: LiveDictionary): Promise<LiveDictionary>;
  get(componentOrId: string | Element): LiveDictionary | null;
  localState(componentOrId: string | Element): Promise<unknown>;
  setLocalState(componentOrId: string | Element, path: string | string[], value: unknown): Promise<unknown>;
  project(componentOrId: string | Element, serverState: unknown): unknown;
  detach(componentOrId: string | Element): boolean;
  snapshot(): LiveDictionary[];
  close(): void;
}

export class LiveCommandRegistry {
  constructor(options?: LiveDictionary);
  register(name: string, handler: Function, options?: LiveDictionary): this;
  unregister(name: string): boolean;
  has(name: string): boolean;
  get(name: string): LiveDictionary | null;
  list(): LiveDictionary[];
  close(): void;
}

export class LiveCommandExecutor {
  constructor(options?: LiveDictionary);
  execute(commands: LiveDictionary | LiveDictionary[], context?: LiveDictionary): Promise<unknown[]>;
  executeOne(command: LiveDictionary, context?: LiveDictionary): Promise<unknown>;
  close(): void;
}

export function registerLiveCommandBuiltins(registry: LiveCommandRegistry, services?: LiveDictionary): LiveCommandRegistry;

export class LiveRequestBundler {
  constructor(options?: LiveDictionary);
  enqueue(operation?: LiveDictionary, options?: LiveDictionary): Promise<unknown>;
  flush(options?: LiveDictionary): Promise<unknown[]>;
  close(reason?: string): void;
  snapshot(): LiveDictionary;
}

export class LiveStreamController {
  constructor(options?: LiveDictionary);
  register(name: string, root: Element, options?: LiveDictionary): LiveDictionary;
  resolve(name: string, context?: LiveDictionary): LiveDictionary | null;
  reindex(record: LiveDictionary): LiveDictionary;
  apply(message?: LiveDictionary, context?: LiveDictionary): Promise<unknown>;
  applyOne(record: LiveDictionary, operation: LiveDictionary): unknown;
  remove(name: string, componentId?: string | null): boolean;
  snapshot(): LiveDictionary[];
  close(): void;
}

export const LIVE_OPTIMISTIC_STATE: Readonly<Record<string, LiveOptimisticState>>;
export class LiveOptimisticManager {
  constructor(options?: LiveDictionary);
  begin(options?: LiveDictionary): Promise<LiveDictionary>;
  acknowledge(operationId: string, meta?: LiveDictionary): LiveDictionary | null;
  commit(operationId: string, result?: unknown): Promise<LiveDictionary | null>;
  rollback(operationId: string, error?: unknown): Promise<LiveDictionary | null>;
  conflict(operationId: string, error?: unknown): LiveDictionary | null;
  unknown(operationId: string, reason?: unknown): LiveDictionary | null;
  get(operationId: string): LiveDictionary | null;
  snapshot(): LiveDictionary[];
  close(): Promise<void>;
}

export const LIVE_OFFLINE_POLICY: Readonly<Record<string, LiveOfflinePolicy>>;
export class LiveOfflineCoordinator {
  constructor(options?: LiveDictionary);
  start(): this;
  admit(operation?: LiveDictionary, options?: LiveDictionary): LiveDictionary;
  reconcile(options?: LiveDictionary): Promise<LiveDictionary[]>;
  remove(operationId: string): boolean;
  prune(options?: LiveDictionary): number;
  load(): LiveDictionary[];
  persist(): boolean;
  snapshot(): LiveDictionary;
  close(): void;
}

export class LiveTabCoordinator {
  constructor(options?: LiveDictionary);
  start(): this;
  beat(): void;
  receive(message: LiveDictionary): void;
  broadcast(message: LiveDictionary): boolean;
  leaderId(): string | null;
  isLeader(): boolean;
  claim(operationId: string, options?: LiveDictionary): boolean;
  release(operationId: string): boolean;
  prune(now?: number): number;
  snapshot(): LiveDictionary;
  close(): void;
}

export class LiveFormController {
  constructor(options?: LiveDictionary);
  register(name: string, options?: LiveDictionary): LiveDictionary;
  get(idOrName: string, componentId?: string | null): LiveDictionary | null;
  set(idOrName: string, path: string | string[], value: unknown, options?: LiveDictionary): unknown;
  sync(record: LiveDictionary, path: string, options?: LiveDictionary): Promise<unknown>;
  setErrors(idOrName: string, errors: Record<string, string[]>, componentId?: string | null): boolean;
  clearErrors(idOrName: string, path?: string | null, componentId?: string | null): boolean;
  reset(idOrName: string, path?: string | null, componentId?: string | null): boolean;
  submit(idOrName: string, action?: string, options?: LiveDictionary): Promise<unknown>;
  settle(idOrName: string, values: unknown, revision?: number | null, componentId?: string | null): boolean;
  cancel(idOrName: string, componentId?: string | null): boolean;
  remove(idOrName: string, componentId?: string | null): boolean;
  snapshot(): LiveDictionary[];
  close(): void;
}

export const LIVE_UPLOAD_STATE: Readonly<Record<string, LiveUploadState>>;
export class LiveUploadManager {
  constructor(options?: LiveDictionary);
  create(files: Iterable<File | Blob>, options?: LiveDictionary): LiveDictionary;
  validateFile(file: File | Blob, options?: LiveDictionary): true;
  get(id: string): LiveDictionary | null;
  remove(id: string): boolean;
  snapshot(): LiveDictionary[];
  close(): void;
}

export class LiveBrowserDiagnostics {
  constructor(options?: LiveDictionary);
  record(type: string, detail?: unknown): LiveDictionary;
  inc(name: string, amount?: number): number;
  gauge(name: string, value: number): number;
  time(name: string, durationMs: number): number;
  measure(name: string, start: number): number;
  snapshot(options?: LiveDictionary): LiveDictionary;
  close(): void;
}

export const RAWNODE_LIVE_BROWSER_VERSION: '5.0.0';
export class LiveBrowserControlPlane {
  constructor(options?: LiveBrowserControlPlaneOptions);
  readonly id: string;
  readonly engine: unknown;
  readonly rootScope: LiveComponentScope;
  readonly lifecycle: LiveLifecycleBus;
  readonly capabilities: LiveCapabilityRegistry;
  readonly ownership: LiveOwnershipRegistry;
  readonly graph: LiveComponentGraph;
  readonly domState: LiveDomState;
  readonly transitions: LiveTransitionCoordinator;
  readonly patches: LivePatchPipeline;
  readonly reactive: LiveReactiveAdapter;
  readonly commands: LiveCommandRegistry;
  readonly commandExecutor: LiveCommandExecutor;
  readonly batches: LiveRequestBundler;
  readonly streams: LiveStreamController;
  readonly optimistic: LiveOptimisticManager;
  readonly offline: LiveOfflineCoordinator;
  readonly tabs: LiveTabCoordinator;
  readonly forms: LiveFormController;
  readonly uploads: LiveUploadManager;
  start(root?: ParentNode): this;
  supports(capability: string): boolean;
  actionTreePayload(component: string | Element, options?: LiveDictionary): LiveDictionary;
  applyComponentResponse(component: Element, response?: LiveDictionary, componentId?: string | null): Promise<Element>;
  applyChildOperations(operations?: LiveDictionary[], context?: LiveDictionary): Promise<unknown[]>;
  applyChildOperation(operation: LiveDictionary, context?: LiveDictionary): Promise<unknown>;
  processResponse(response?: LiveDictionary, context?: LiveDictionary): Promise<LiveDictionary>;
  callOperation(component: string | Element, action: string, params?: unknown[], options?: LiveDictionary): Promise<unknown>;
  reconcileOffline(): Promise<unknown[]>;
  localState(component: string | Element): Promise<unknown>;
  setLocalState(component: string | Element, path: string | string[], value: unknown): Promise<unknown>;
  command(commands: LiveDictionary | LiveDictionary[], context?: LiveDictionary): Promise<unknown[]>;
  stream(name: string, component?: string | Element | null): LiveDictionary | null;
  streamPatch(message: LiveDictionary, context?: LiveDictionary): Promise<unknown>;
  flushBatches(options?: LiveDictionary): Promise<unknown[]>;
  stats(options?: LiveDictionary): LiveDictionary;
  close(reason?: string): Promise<void>;
}

export function installLiveBrowserPublicApi(RawNode: LiveDictionary, plane: LiveBrowserControlPlane): LiveBrowserControlPlane;
