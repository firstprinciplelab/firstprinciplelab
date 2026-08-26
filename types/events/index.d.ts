export type Awaitable<T> = T | Promise<T>;
export type EventPayloadMap = object;
export type EventNameOf<M extends EventPayloadMap> = Extract<keyof M, string>;
export type EventListener<T = unknown, R = unknown> = (payload: T, ...args: unknown[]) => R;

export interface EventContext {
  id?: string;
  eventId?: string;
  parentId?: string | null;
  causationId?: string | null;
  correlationId?: string | null;
  traceId?: string | null;
  spanId?: string | null;
  requestId?: string | null;
  tenantId?: string | null;
  actorId?: string | null;
  transport?: string | null;
  source?: unknown;
  [key: string]: unknown;
}

export interface ListenerOptions {
  priority?: number;
  prepend?: boolean;
  once?: boolean;
  replay?: number | boolean;
  replayConsumesOnce?: boolean;
  owner?: unknown;
  tags?: string[];
  tag?: string | string[];
  timeoutMs?: number;
  errorPolicy?: 'isolate' | 'propagate' | 'fail-fast' | string;
  signal?: AbortSignal;
  meta?: Record<string, unknown>;
  paused?: boolean;
}

export interface DispatchReport<T = unknown> {
  eventName: string;
  results: T[];
  errors: unknown[];
  durationMs: number;
  listeners: number;
}

export interface DisposableSubscription {
  readonly id?: string;
  readonly disposed?: boolean;
  pause(): this;
  resume(): this;
  dispose(): boolean | void;
  unsubscribe?(): boolean | void;
}

export class ListenerHandle implements DisposableSubscription {
  readonly id?: string;
  readonly disposed?: boolean;
  pause(): this;
  resume(): this;
  dispose(): boolean;
  unsubscribe(): boolean;
}

export class ListenerScope {
  on(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  once(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onPattern(pattern: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onAny(listener: EventListener, options?: ListenerOptions): ListenerHandle;
  dispose(): void;
}

export class AdvancedEventDispatcher<M extends EventPayloadMap = EventPayloadMap> {
  constructor(options?: Record<string, unknown>);
  on<K extends EventNameOf<M>>(eventName: K, listener: EventListener<M[K]>, options?: ListenerOptions): ListenerHandle;
  on(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  once(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  subscribe(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  subscribePattern(pattern: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  subscribeAny(listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onPattern(pattern: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onAny(listener: EventListener, options?: ListenerOptions): ListenerHandle;
  off(eventName: string, listener?: EventListener): boolean;
  removeOwner(owner: unknown): number;
  removeTag(tag: string): number;
  pause(eventName?: string): this;
  resume(eventName?: string): this;
  dispatch<K extends EventNameOf<M>>(eventName: K, payload: M[K], ...args: unknown[]): void;
  dispatch(eventName: string | Event, ...args: unknown[]): void;
  dispatchAsync<K extends EventNameOf<M>>(eventName: K, payload: M[K], ...args: unknown[]): Promise<void>;
  dispatchAsync(eventName: string | Event, ...args: unknown[]): Promise<void>;
  dispatchDeferred(eventName: string | Event, ...args: unknown[]): unknown;
  dispatchParallel(eventName: string | Event, ...args: unknown[]): Promise<unknown[]>;
  dispatchParallelWith(eventName: string | Event, args?: unknown[], options?: Record<string, unknown>): Promise<unknown[]>;
  dispatchSettled(eventName: string | Event, ...args: unknown[]): Promise<DispatchReport>;
  dispatchWithReport(eventName: string | Event, ...args: unknown[]): DispatchReport;
  dispatchFirst(eventName: string | Event, predicate?: (value: unknown) => boolean, ...args: unknown[]): Promise<unknown>;
  dispatchUntil(eventName: string | Event, predicate?: (value: unknown) => boolean, ...args: unknown[]): Promise<unknown>;
  waitFor(eventName: string, options?: Record<string, unknown>): Promise<unknown>;
  iterate(eventName: string, options?: Record<string, unknown>): AsyncIterable<unknown>;
  scope(owner?: unknown): ListenerScope;
  createContext(meta?: EventContext): EventContext;
  getContext(): EventContext | null;
  run<T>(context: EventContext | null, operation: () => T): T;
  inspect(eventName: string): unknown;
  history(eventName?: string): unknown;
  health(): unknown;
  snapshot(): unknown;
  metrics(): unknown;
  prometheus(prefix?: string): string;
  freezeRegistrations(options?: Record<string, unknown>): this;
  registrationsFrozen(): boolean;
  close(options?: Record<string, unknown>): Promise<unknown>;

  fabric?(): UniversalEventFabric;
  event?(name: string, payload?: unknown): EventOperationBuilder;
  publish?(eventOrOperation: string | EventOperation, payload?: unknown, options?: PublishOptions): Promise<EventDeliveryResult>;
  requestEvent?(eventOrOperation: string | EventOperation, payload?: unknown, options?: RequestOptions): Promise<unknown>;
}

export class EventDispatcher {
  constructor(options?: Record<string, unknown>);
  on(eventName: string, listener: EventListener): void;
  once(eventName: string, listener: EventListener): void;
  off(eventName: string, listener?: EventListener): void;
  dispatch(eventName: string, ...args: unknown[]): void;
  emit(eventName: string, ...args: unknown[]): boolean;
  removeAllListeners(eventName?: string): this;
}

export class Event<T = unknown> {
  static eventName?: string;
  id?: string;
  payload?: T;
  ctx?: EventContext;
  version?: number;
  constructor(payload?: T, context?: EventContext);
}
export class ProtocolEvent<T = unknown> extends Event<T> {}
export class Broadcastable<T = unknown> extends Event<T> {
  broadcastOn?(): string | string[];
  broadcastAs?(): string;
  broadcastWith?(): unknown;
}

export class EventRegistry {
  register(name: string, value: unknown): this;
  get(name: string): unknown;
  has(name: string): boolean;
  remove(name: string): boolean;
}
export class EventMetrics { snapshot(): unknown; }
export class DispatchReport {}
export class ListenerBuilder {}
export class SubscriptionBuilder {}
export class EventConfiguration { constructor(options?: Record<string, unknown>); readonly value: Readonly<Record<string, unknown>>; }
export class EventJournal { constructor(options?: Record<string, unknown>); snapshot(): unknown; }
export class DeferredEventScheduler { constructor(options?: Record<string, unknown>); flush(): Promise<unknown>; close(): Promise<unknown>; }
export class EventMetricsStore { constructor(options?: Record<string, unknown>); snapshot(): unknown; }
export class EventHealth { constructor(dispatcher?: AdvancedEventDispatcher, options?: Record<string, unknown>); snapshot(): unknown; }
export class EventDiagnostics { constructor(options?: Record<string, unknown>); snapshot(): unknown; }
export class EventRedactor { redact(value: unknown): unknown; }
export class EventSecurityPolicy { constructor(options?: Record<string, unknown>); }

export class SafeJsonCodec { encode(value: unknown): string | Uint8Array; decode(value: string | Uint8Array): unknown; }
export class EventCodecRegistry { constructor(options?: Record<string, unknown>); register(name: string, codec: unknown, options?: Record<string, unknown>): this; get(name: string): unknown; use(name: string): this; }
export class EventSchemaRegistry { constructor(options?: Record<string, unknown>); register(eventName: string, version: number, definition: unknown, options?: Record<string, unknown>): this; validate(eventName: string, version: number, payload: unknown, context?: unknown): unknown; }

export class RedisEventBridge { constructor(app?: unknown, options?: Record<string, unknown>); start(options?: Record<string, unknown>): Promise<this>; publish(eventName: string, args?: unknown[], options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; health(): unknown; close(): Promise<void>; }
export class RedisStreamTransport { constructor(client: unknown, options?: Record<string, unknown>); publish(eventName: string, args?: unknown[], options?: Record<string, unknown>): Promise<unknown>; }
export class BroadcastManager { constructor(dispatcher?: AdvancedEventDispatcher, options?: Record<string, unknown>); register(name: string, transport: unknown, options?: Record<string, unknown>): this; broadcast(event: unknown, options?: Record<string, unknown>): Promise<unknown>; start(dispatcher?: AdvancedEventDispatcher): this; close(): Promise<void>; }

export interface OutboxRecord { id: string; event: string; version: number; args: unknown[]; status: string; attempts: number; [key: string]: unknown; }
export class MemoryOutboxStore { constructor(options?: Record<string, unknown>); append(input: Partial<OutboxRecord>): Promise<unknown>; claim(options?: Record<string, unknown>): Promise<OutboxRecord[]>; complete(id: string, options?: Record<string, unknown>): Promise<OutboxRecord>; fail(id: string, error: unknown, options?: Record<string, unknown>): Promise<OutboxRecord>; snapshot(): unknown; close(): void; }
export class EventOutbox { constructor(options?: Record<string, unknown>); enqueue(eventOrName: string | Event, args?: unknown[], options?: Record<string, unknown>): Promise<unknown>; dispatchAfterCommit(transaction: unknown, eventOrName: string | Event, args?: unknown[], options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class OutboxPublisher { constructor(store: unknown, transport: unknown, options?: Record<string, unknown>); start(): this; runOnce(options?: Record<string, unknown>): Promise<unknown>; flush(options?: Record<string, unknown>): Promise<unknown>; close(options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class MemoryEventInbox { constructor(options?: Record<string, unknown>); run<T>(id: string, handler: () => Awaitable<T>, options?: Record<string, unknown>): Promise<T | unknown>; }

export class EventJobQueue { constructor(options?: Record<string, unknown>); register(name: string, handler: EventListener, options?: Record<string, unknown>): this; add(name: string, payload?: unknown, options?: Record<string, unknown>): unknown; enqueue(name: string, payload?: unknown, options?: Record<string, unknown>): unknown; start(): this; drain(options?: Record<string, unknown>): Promise<unknown>; close(options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class EventScheduler { constructor(options?: Record<string, unknown>); event(name: string, args?: unknown[], options?: Record<string, unknown>): unknown; every(intervalMs: number, task: EventListener, options?: Record<string, unknown>): unknown; at(at: number | Date, task: EventListener, options?: Record<string, unknown>): unknown; cron(expression: string, task: EventListener, options?: Record<string, unknown>): unknown; close(): Promise<unknown>; snapshot(): unknown; }
export class MemoryWorkflowStore { constructor(options?: Record<string, unknown>); }
export class WorkflowEngine { constructor(options?: Record<string, unknown>); define(name: string, steps: unknown[], options?: Record<string, unknown>): this; run(name: string, input?: unknown, options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; close(): Promise<unknown>; }

export class AggregateRoot { id: string; version: number; constructor(id?: string); record(event: Event | unknown): this; uncommittedEvents(): unknown[]; markCommitted(): void; }
export class MemoryEventStore { constructor(options?: Record<string, unknown>); append(streamId: string, events: unknown[], options?: Record<string, unknown>): Promise<unknown>; read(streamId: string, options?: Record<string, unknown>): Awaitable<unknown[]>; readAll(options?: Record<string, unknown>): Awaitable<unknown[]>; iterate(options?: Record<string, unknown>): AsyncIterable<unknown>; commit(aggregate: AggregateRoot, options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; close(): unknown; }
export class MemoryProjectionCheckpointStore { get(name: string, options?: Record<string, unknown>): Promise<number>; set(name: string, position: number, options?: Record<string, unknown>): Promise<number>; clear(name?: string | null, options?: Record<string, unknown>): Promise<void>; }
export class ProjectionManager { constructor(eventStore: unknown, options?: Record<string, unknown>); register(name: string, handlers: EventListener | Record<string, EventListener>, options?: Record<string, unknown>): this; project(name: string, options?: Record<string, unknown>): Promise<unknown>; rebuild(name: string, options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }

export interface EventDefinitionInput<T = unknown> {
  name: string;
  version?: number;
  owner?: string;
  validate?: (payload: T, context?: unknown) => unknown;
  schema?: unknown;
  visibility?: string;
  classification?: string;
  description?: string;
  payload?: unknown;
  context?: unknown;
  transports?: string[];
  channels?: string[];
  durable?: boolean;
  replayable?: boolean;
  delivery?: 'best-effort' | 'at-most-once' | 'at-least-once' | 'effectively-once';
  ordering?: 'none' | 'global' | 'partition';
  partitionBy?: string | ((payload: T, context?: unknown) => unknown);
  idempotency?: boolean;
  retention?: string | number;
  redact?: string[];
  deprecated?: boolean | string;
  sunsetAt?: unknown;
  security?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  upcasters?: unknown[];
  downcasters?: unknown[];
  [key: string]: unknown;
}
export class EventDefinition<T = unknown> {
  readonly kind: 'event-definition';
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly owner: string | null;
  readonly description: string | null;
  readonly payload: unknown;
  readonly context: unknown;
  readonly visibility: 'local' | 'public' | 'private' | 'presence' | 'internal' | 'system';
  readonly classification: 'public' | 'internal' | 'confidential' | 'restricted';
  readonly transports: readonly string[];
  readonly channels: readonly string[];
  readonly durable: boolean;
  readonly replayable: boolean;
  readonly delivery: 'best-effort' | 'at-most-once' | 'at-least-once' | 'effectively-once';
  readonly ordering: 'none' | 'global' | 'partition';
  readonly partitionBy: string | ((payload: T, context?: unknown) => unknown) | null;
  readonly idempotency: boolean;
  readonly retention: string | number | null;
  readonly redact: readonly string[];
  readonly deprecated: boolean | string;
  readonly sunsetAt: unknown;
  readonly security: Readonly<Record<string, unknown>>;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly validator: ((payload: T, context?: unknown) => Awaitable<unknown>) | null;
  readonly upcasters: readonly unknown[];
  readonly downcasters: readonly unknown[];
  constructor(input: EventDefinitionInput<T>);
  partition(payload: T, context?: unknown): unknown;
  toJSON(): unknown;
}
export function defineEvent<T = unknown>(input: EventDefinition<T> | EventDefinitionInput<T>): EventDefinition<T>;
export class EventDefinitionRegistry { readonly size: number; constructor(options?: Record<string, unknown>); register<T>(input: EventDefinition<T> | EventDefinitionInput<T>, options?: Record<string, unknown>): EventDefinition<T>; get(name: string, version?: number): EventDefinition | null; require(name: string, version?: number): EventDefinition; versions(name: string): EventDefinition[]; assert(name: string, version: number, payload: unknown, context?: unknown): Promise<EventDefinition>; freeze(): this; snapshot(): unknown; }

export interface EventTransportCapabilities { local?: boolean; remote?: boolean; ordered?: boolean; orderedByPartition?: boolean; acknowledged?: boolean; durable?: boolean; fanout?: boolean; binary?: boolean; requestReply?: boolean; browser?: boolean; server?: boolean; maxPacketBytes?: number; }
export class EventTransport { readonly id: string; state: string; constructor(id: string, options?: Record<string, unknown>); capabilities(): Readonly<EventTransportCapabilities>; start(context?: unknown): Promise<this>; subscribe(receiver: (envelope: UniversalEventEnvelope | unknown, context?: unknown) => Awaitable<unknown>, options?: Record<string, unknown>): (() => void) | DisposableSubscription; publish(envelope: UniversalEventEnvelope | unknown, options?: PublishOptions): Promise<EventDeliveryResult | unknown>; flush(options?: Record<string, unknown>): Promise<unknown>; health(): unknown; close(options?: Record<string, unknown>): Promise<unknown>; }
export class LocalEventTransport extends EventTransport { constructor(dispatcher: AdvancedEventDispatcher | BrowserEventDispatcher, options?: Record<string, unknown>); }
export class OutboxFabricTransport extends EventTransport { constructor(outbox: unknown, options?: Record<string, unknown>); }
export class EventTransportRegistry { register(transport: EventTransport, options?: Record<string, unknown>): EventTransport; get(id: string): EventTransport | null; require(id: string): EventTransport; names(): string[]; all(): EventTransport[]; startAll(context?: unknown): Promise<unknown[]>; close(options?: Record<string, unknown>): Promise<unknown[]>; freeze(): this; snapshot(): unknown; }
export class EventTransportRouter { constructor(registry: EventTransportRegistry, options?: Record<string, unknown>); policy(pattern: string, policy: Record<string, unknown>): () => void; resolve(eventOrEnvelope: string | UniversalEventEnvelope | EventOperation, options?: PublishOptions): unknown; explain(eventOrEnvelope: string | UniversalEventEnvelope | EventOperation, options?: PublishOptions): unknown; publish(envelope: UniversalEventEnvelope, options?: PublishOptions): Promise<EventDeliveryResult>; snapshot(): unknown; }
export class EventResourceGovernor { constructor(options?: Record<string, unknown>); reserve(input?: Record<string, unknown>): { accepted: boolean; reason?: string; code?: string; retryable?: boolean; release(): boolean }; snapshot(): unknown; close(): void; }
export class EventMiddlewarePipeline { constructor(options?: Record<string, unknown>); use(phase: string, middleware: EventListener, options?: Record<string, unknown>): DisposableSubscription | (() => void); run<T>(phase: string, context: unknown, destination?: (context: unknown) => Awaitable<T>): Promise<T>; freeze(): this; snapshot(): unknown; }
export class EventFlightRecorder { constructor(options?: Record<string, unknown>); record(type: string, value?: unknown): unknown; query(options?: Record<string, unknown>): unknown[]; snapshot(): unknown; clear(): void; }

export interface EventOperation<T = unknown> { name: string; payload?: T; version?: number; context?: EventContext | null; routing?: Record<string, unknown>; delivery?: Record<string, unknown>; security?: Record<string, unknown>; metadata?: Record<string, unknown>; streamId?: string; }
export interface PublishOptions { via?: string | string[]; fallback?: string | string[]; fanout?: boolean; localEcho?: boolean; durable?: boolean; timeoutMs?: number; failurePolicy?: 'throw' | 'report' | string; channel?: string; signal?: AbortSignal; [key: string]: unknown; }
export interface RequestOptions extends PublishOptions { timeoutMs?: number; correlationId?: string; }
export enum EventDeliveryState { NOT_ADMITTED = 'notAdmitted', QUEUED = 'queued', PERSISTED = 'persisted', WRITTEN = 'written', SENT = 'sent', ACKNOWLEDGED = 'acknowledged', REJECTED = 'rejected', FAILED = 'failed', OUTCOME_UNKNOWN = 'outcomeUnknown' }
export class EventDeliveryResult { readonly accepted: boolean; readonly state: EventDeliveryState | string; readonly eventId: string | null; readonly transport: string | null; readonly persisted: boolean; readonly acknowledged: boolean; readonly retryable: boolean; readonly code: string | null; readonly reason: string | null; readonly value?: unknown; readonly results: unknown[] | null; readonly error: unknown; readonly startedAt: number; readonly finishedAt: number; readonly durationMs: number; readonly attempts: number; static accepted(input?: Record<string, unknown>): EventDeliveryResult; static rejected(input?: Record<string, unknown>): EventDeliveryResult; toJSON(): Record<string, unknown>; }

export class UniversalEventEnvelope<T = unknown> {
  readonly protocol: 'rawnode.events';
  readonly protocolVersion: number;
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly context: EventContext;
  readonly content: { payload: T; codec?: string; contentType?: string; schema?: string };
  readonly routing: Record<string, unknown>;
  readonly delivery: Record<string, unknown>;
  readonly security: Record<string, unknown>;
  static create<T>(operation: EventOperation<T>, options?: Record<string, unknown>): Promise<UniversalEventEnvelope<T>>;
  static decode<T>(input: unknown, options?: Record<string, unknown>): Promise<UniversalEventEnvelope<T>>;
  byteLength(): number;
  toJSON(): unknown;
}

export class EventOperationBuilder<T = unknown> {
  constructor(fabric: UniversalEventFabric, name: string, payload?: T);
  payload(value: T): this;
  version(value: number): this;
  context(value: EventContext): this;
  correlation(id: string): this;
  causation(id: string): this;
  tenant(id: string): this;
  actor(id: string): this;
  to(channel: string): this;
  via(...transports: string[]): this;
  fallback(...transports: string[]): this;
  partitionBy(value: string | ((payload: T) => string)): this;
  durable(enabled?: boolean): this;
  idempotent(key: string): this;
  timeout(ms: number): this;
  dispatch(options?: Record<string, unknown>): unknown;
  dispatchAsync(options?: Record<string, unknown>): Promise<unknown>;
  publish(options?: PublishOptions): Promise<EventDeliveryResult>;
  broadcast(options?: PublishOptions): Promise<EventDeliveryResult>;
  enqueue(options?: Record<string, unknown>): Promise<unknown>;
  record(options?: Record<string, unknown>): Promise<unknown>;
  request(options?: RequestOptions): Promise<unknown>;
  operation(): EventOperation<T>;
}
export class EventSubscriptionBuilder { handle(listener: EventListener): this; priority(value: number): this; once(enabled?: boolean): this; owner(value: unknown): this; tag(...values: string[]): this; signal(value: AbortSignal): this; timeout(value: number): this; register(): DisposableSubscription; }

export class UniversalEventMetrics { constructor(options?: Record<string, unknown>); increment(name: string, value?: number, labels?: Record<string, unknown> | null): void; observe(name: string, value: number, labels?: Record<string, unknown> | null): void; snapshot(): unknown; prometheus(prefix?: string): string; reset(): void; }
export class EventRequestManager { constructor(fabric: UniversalEventFabric, options?: Record<string, unknown>); request(operation: EventOperation, options?: RequestOptions): Promise<unknown>; handle(eventName: string, handler: EventListener, options?: Record<string, unknown>): DisposableSubscription; snapshot(): unknown; close(): void; }
export class ChannelAuthorizationRegistry { constructor(options?: Record<string, unknown>); define(pattern: string, authorize: EventListener, options?: Record<string, unknown>): () => void; authorize(channel: string, context?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class SeenEventWindow { constructor(options?: Record<string, unknown>); has(id: string): boolean; add(id: string, options?: Record<string, unknown>): boolean; snapshot(): unknown; clear(): void; }
export class EventAdmissionGateway { constructor(options?: Record<string, unknown>); admit(input: unknown, context?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }

export class UniversalEventFabric<M extends EventPayloadMap = EventPayloadMap> {
  readonly dispatcher: AdvancedEventDispatcher<M>;
  readonly definitions: EventDefinitionRegistry;
  readonly transports: EventTransportRegistry;
  readonly router: EventTransportRouter;
  readonly resources: EventResourceGovernor;
  readonly middleware: EventMiddlewarePipeline;
  readonly flightRecorder: EventFlightRecorder;
  readonly profile: Readonly<Record<string, unknown>>;
  state: string;
  constructor(options: Record<string, unknown> & { dispatcher: AdvancedEventDispatcher<M> });
  attach(enabled?: boolean): this;
  start(context?: Record<string, unknown>): Promise<this>;
  event<T = unknown>(name: string, payload?: T): EventOperationBuilder<T>;
  subscription(name: string, options?: ListenerOptions): EventSubscriptionBuilder;
  define<T>(definition: EventDefinition<T> | EventDefinitionInput<T>, options?: Record<string, unknown>): EventDefinition<T>;
  transport(transport: EventTransport, options?: Record<string, unknown>): EventTransport;
  transportPolicy(pattern: string, policy?: Record<string, unknown>): this;
  channel(pattern: string, authorize: EventListener, options?: Record<string, unknown>): unknown;
  use(phase: string, middleware: EventListener, options?: Record<string, unknown>): unknown;
  dispatch(eventName: string, payload?: unknown, options?: Record<string, unknown>): void;
  dispatchAsync(eventName: string, payload?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  publish(eventOrOperation: string | EventOperation, payload?: unknown, options?: PublishOptions): Promise<EventDeliveryResult>;
  broadcast(eventOrOperation: string | EventOperation, payload?: unknown, options?: PublishOptions): Promise<EventDeliveryResult>;
  enqueue(eventOrOperation: string | EventOperation, payload?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  record(eventOrOperation: string | EventOperation, payload?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  request(eventOrOperation: string | EventOperation, payload?: unknown, options?: RequestOptions): Promise<unknown>;
  handleRequest(eventName: string, handler: EventListener, options?: Record<string, unknown>): DisposableSubscription | (() => void);
  inbound(envelope: unknown, context?: Record<string, unknown>): Promise<unknown>;
  health(): unknown;
  snapshot(): unknown;
  prometheus(prefix?: string): string;
  close(options?: Record<string, unknown>): Promise<unknown>;
}
export function createUniversalEventFabric(options: Record<string, unknown> & { dispatcher: AdvancedEventDispatcher }): UniversalEventFabric;

export class NodeEventFabric<M extends EventPayloadMap = EventPayloadMap> extends UniversalEventFabric<M> { constructor(options?: Record<string, unknown> & { dispatcher?: AdvancedEventDispatcher<M> }); exposeGlobal(): this; }
export function createNodeEventFabric(options?: Record<string, unknown>): NodeEventFabric;
export class BrowserEventDispatcher<M extends EventPayloadMap = EventPayloadMap> {
  constructor(options?: Record<string, unknown>);
  on<K extends EventNameOf<M>>(eventName: K, listener: EventListener<M[K]>, options?: ListenerOptions): this;
  on(eventName: string, listener: EventListener, options?: ListenerOptions): this;
  once(eventName: string, listener: EventListener, options?: ListenerOptions): this;
  subscribe(eventName: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onPattern(pattern: string, listener: EventListener, options?: ListenerOptions): this;
  subscribePattern(pattern: string, listener: EventListener, options?: ListenerOptions): ListenerHandle;
  onAny(listener: EventListener, options?: ListenerOptions): this;
  subscribeAny(listener: EventListener, options?: ListenerOptions): ListenerHandle;
  off(eventName: string, listener?: EventListener): boolean;
  offPattern(pattern: string, listener?: EventListener): boolean;
  offAny(listener?: EventListener): boolean;
  dispatch<K extends EventNameOf<M>>(eventName: K, payload: M[K], ...args: unknown[]): void;
  dispatch(eventName: string, ...args: unknown[]): void;
  dispatchAsync<K extends EventNameOf<M>>(eventName: K, payload: M[K], ...args: unknown[]): Promise<void>;
  dispatchAsync(eventName: string, ...args: unknown[]): Promise<void>;
  dispatchParallel(eventName: string, ...args: unknown[]): Promise<PromiseSettledResult<unknown>[]>;
  dispatchDeferred(eventName: string, ...args: unknown[]): boolean;
  waitFor(eventName: string, options?: Record<string, unknown>): Promise<unknown>;
  iterate(eventName: string, options?: Record<string, unknown>): AsyncIterable<unknown>;
  scope(owner?: unknown): ListenerScope;
  createContext(meta?: EventContext): EventContext;
  getContext(): EventContext | null;
  run<T>(context: EventContext | null, operation: () => T): T;
  inspect(eventName: string): unknown;
  listenerManifest(): unknown;
  freezeRegistrations(): this;
  unfreezeRegistrations(): this;
  registrationsFrozen(): boolean;
  health(): unknown;
  metrics(): unknown;
  snapshot(): unknown;
  flush(): Promise<unknown>;
  drain(): Promise<unknown>;
  close(): Promise<unknown>;
}
export class BrowserEventFabric<M extends EventPayloadMap = EventPayloadMap> extends UniversalEventFabric<M> { constructor(options?: Record<string, unknown> & { dispatcher?: BrowserEventDispatcher<M> }); start(context?: Record<string, unknown>): Promise<this>; exposeGlobal(options?: Record<string, unknown>): this; target(target?: EventTarget): DomEventTargetAdapter; listen(type: string, options: Record<string, unknown>, listener: EventListener): DisposableSubscription | (() => void); installIntegrations(options?: Record<string, unknown>): Promise<this>; close(options?: Record<string, unknown>): Promise<unknown>; }
export function createBrowserEventFabric(options?: Record<string, unknown>): BrowserEventFabric;

export class ExplicitEventContextManager { constructor(options?: Record<string, unknown>); create(meta?: EventContext): EventContext; get(): EventContext | null; id(): string | null; run<T>(context: EventContext | null, operation: () => T): T; runIfMissing<T>(meta: EventContext, operation: () => T): T; enter(context: EventContext | null): EventContext | null; bind<T extends (...args: any[]) => any>(operation: T): T; child(meta?: EventContext): EventContext; snapshot(): unknown; }
export class UniversalRuntimeAdapter { readonly name: string; readonly id: string; constructor(options?: Record<string, unknown>); now(): number; monotonicNow(): number; randomId(prefix?: string): string; byteLength(value: unknown): number; encode(value: unknown): Uint8Array; decode(bytes: ArrayBuffer | Uint8Array): string; microtask(callback: () => void): void; schedule(callback: () => void, options?: Record<string, unknown>): unknown; capabilities(): Readonly<Record<string, unknown>>; snapshot(): unknown; }
export class NodeRuntimeAdapter extends UniversalRuntimeAdapter { constructor(options?: Record<string, unknown>); }
export class BrowserRuntimeAdapter extends UniversalRuntimeAdapter { constructor(options?: Record<string, unknown>); }
export class NodeEventCrypto { constructor(options?: Record<string, unknown>); sign(bytes: string | Uint8Array, options?: Record<string, unknown>): unknown; verify(bytes: string | Uint8Array, signature: string, options?: Record<string, unknown>): boolean; rotate(input: Record<string, unknown>): this; snapshot(): unknown; close(): void; }
export class WebEventCrypto { constructor(options?: Record<string, unknown>); sign(bytes: string | Uint8Array, options?: Record<string, unknown>): Promise<unknown>; verify(bytes: string | Uint8Array, signature: string, options?: Record<string, unknown>): Promise<boolean>; }

export class RedisPubSubEventTransport extends EventTransport { constructor(client: unknown, options?: Record<string, unknown>); }
export class RedisStreamsEventTransport extends EventTransport { constructor(client: unknown, options?: Record<string, unknown>); }
export class RawNodeWebSocketEventTransport extends EventTransport { constructor(server: unknown, options?: Record<string, unknown>); }
export class RawNodeTcpEventTransport extends EventTransport { constructor(server: unknown, options?: Record<string, unknown>); }
export class RawNodeUdpEventTransport extends EventTransport { constructor(server: unknown, options?: Record<string, unknown>); }
export class IpcEventTransport extends EventTransport { constructor(endpoint?: unknown, options?: Record<string, unknown>); }
export class BroadcastChannelEventTransport extends EventTransport { constructor(options?: Record<string, unknown>); }
export class MessagePortEventTransport extends EventTransport { constructor(port: MessagePort, options?: Record<string, unknown>); }
export class DomCustomEventTransport extends EventTransport { constructor(options?: Record<string, unknown> & { target?: EventTarget }); }
export class BrowserWebSocketEventTransport extends EventTransport { constructor(socket?: WebSocket | string, options?: Record<string, unknown>); }
export class ServiceWorkerEventTransport extends EventTransport { constructor(options?: Record<string, unknown>); }
export class LiveEventTransport extends EventTransport { constructor(live?: unknown, options?: Record<string, unknown>); }

export class DomEventTargetAdapter { constructor(fabric: BrowserEventFabric, target: EventTarget, options?: Record<string, unknown>); listen(type: string, options: Record<string, unknown>, listener: EventListener): DisposableSubscription | (() => void); on(type: string, listener: EventListener, options?: Record<string, unknown>): DisposableSubscription | (() => void); emit(type: string, detail?: unknown, options?: CustomEventInit): boolean; close(): void; }
export class BrowserLifecycleAdapter { constructor(fabric: BrowserEventFabric, options?: Record<string, unknown>); start(): this; close(): void; }
export class BrowserIntegrationManager { constructor(fabric: BrowserEventFabric, options?: Record<string, unknown>); register(id: string, integration: unknown, options?: Record<string, unknown>): this; install(options?: Record<string, unknown>): Promise<this>; start(): Promise<this>; close(): Promise<unknown>; snapshot(): unknown; }
export class LiveEventsBridge { constructor(fabric: BrowserEventFabric, options?: Record<string, unknown>); start(): this; close(): void; }
export class SdspaEventsBridge extends LiveEventsBridge {}
export class ReactiveEventsBridge extends LiveEventsBridge {}
export class ViewEventsBridge extends LiveEventsBridge {}

export class RawMongoOutboxStore extends MemoryOutboxStore { constructor(source: unknown, options?: Record<string, unknown>); }
export class RawMongoEventInbox { constructor(source: unknown, options?: Record<string, unknown>); run<T>(id: string, handler: () => Awaitable<T>, options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class RawMongoJobStore { constructor(source: unknown, options?: Record<string, unknown>); enqueue(name: string, payload?: unknown, options?: Record<string, unknown>): Promise<unknown>; claim(options?: Record<string, unknown>): Promise<unknown>; complete(id: string, result?: unknown, options?: Record<string, unknown>): Promise<unknown>; fail(id: string, error: unknown, options?: Record<string, unknown>): Promise<unknown>; snapshot(): unknown; }
export class RawMongoWorkflowStore { constructor(source: unknown, options?: Record<string, unknown>); snapshot(): unknown; }
export class RawMongoEventStore extends MemoryEventStore { constructor(source: unknown, options?: Record<string, unknown>); }
export class RawMongoProjectionCheckpointStore extends MemoryProjectionCheckpointStore { constructor(source: unknown, options?: Record<string, unknown>); snapshot(): unknown; }
export class DurableEventWorker { constructor(store: RawMongoJobStore | unknown, options?: Record<string, unknown>); register(name: string, handler: EventListener, options?: Record<string, unknown>): this; start(): Promise<this>; close(): Promise<unknown>; snapshot(): unknown; }

export class EventStudioAnalyzer { analyze(input?: Record<string, unknown>): unknown; correlationGraph(records?: unknown[]): unknown; }
export class EventStudioManager { constructor(options?: Record<string, unknown>); snapshot(options?: Record<string, unknown>): unknown; timeline(options?: Record<string, unknown>): unknown; inspectEvent(name: string, options?: Record<string, unknown>): unknown; operate(action: string, input?: Record<string, unknown>, context?: Record<string, unknown>): Promise<unknown>; }
export class EventStudioServer { constructor(options: Record<string, unknown> & { studio: EventStudioManager }); start(options?: Record<string, unknown>): Promise<unknown>; address(): unknown; close(): Promise<void>; }
export class EventStudioRuntime { constructor(options?: Record<string, unknown>); start(): this; snapshot(): unknown; stop(): this; }

export class RawNodeEventsManager { constructor(app: unknown, logger: unknown, settings: Record<string, unknown>); dispatcher(): AdvancedEventDispatcher; fabric(): NodeEventFabric; studio(): EventStudioManager; boot(context?: Record<string, unknown>): Promise<unknown>; health(): unknown; doctor(): Promise<unknown>; snapshot(): unknown; close(options?: Record<string, unknown>): Promise<unknown>; }
export class EventsServiceProvider { static priority: number; static dependencies: string[]; constructor(app: unknown); register(): this; boot(context?: Record<string, unknown>): Promise<unknown>; teardown(): Promise<unknown>; tearDown(): Promise<unknown>; }
export { EventsServiceProvider as EventServiceProvider };
export class EventsProviderStatusCommand { constructor(app: unknown); handle(options?: Record<string, unknown>): Promise<unknown>; }
export function normalizeEventsProviderSettings(config: unknown): Readonly<Record<string, unknown>>;

export class FakeEventBus extends AdvancedEventDispatcher { fake(patterns?: string[]): this; assertDispatched(name: string, predicate?: EventListener): void; }
export class EventRecorder { constructor(dispatcher?: AdvancedEventDispatcher, options?: Record<string, unknown>); records(): unknown[]; stop(): void; }
export class ManualClock { now(): number; advance(ms: number): number; }
export class MemoryEventTransport extends EventTransport { messages: unknown[]; }
export class EventAssertions {}

export const EVENT_COMPATIBILITY_PROFILES: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
export function resolveEventCompatibilityProfile(profile?: string | Record<string, unknown>, overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;

export const EVENT_NAMES: unknown;
export function normalizeEventName(name: string, options?: Record<string, unknown>): string;

export class EventError extends Error { code?: string; details?: unknown; retryable?: boolean; }
export class EventAdmissionError extends EventError {}
export class EventTransportError extends EventError {}

export interface RawNodeEventsNamespace {
  AdvancedEventDispatcher: typeof AdvancedEventDispatcher;
  EventDispatcher: typeof EventDispatcher;
  Event: typeof Event;
  UniversalEventFabric: typeof UniversalEventFabric;
  NodeEventFabric: typeof NodeEventFabric;
  BrowserEventFabric: typeof BrowserEventFabric;
  EventDefinition: typeof EventDefinition;
  EventTransport: typeof EventTransport;
  [key: string]: unknown;
}
declare const Events: RawNodeEventsNamespace;
export default Events;
