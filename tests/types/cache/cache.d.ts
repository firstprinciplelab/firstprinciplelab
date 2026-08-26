import type { CacheDuration, CacheOptions, CacheRedisLike, CacheCodec, CacheFrameworkConfiguration, CacheEncryptionOptions, CacheClock } from './config.js';
import type { CacheReadOptions, CacheWriteOptions, CacheRememberOptions, CacheResult, CacheRepository, CacheLeaseLike } from './repository.js';

export type CacheKey = string | Uint8Array;

export interface CacheErrorOptions {
  code?: string;
  name?: string;
  store?: string;
  operation?: string;
  retryable?: boolean;
  stage?: string;
  committed?: boolean;
  details?: unknown;
  cause?: unknown;
}

export declare class CacheError extends Error {
  readonly code: string;
  readonly store?: string;
  readonly operation?: string;
  readonly retryable: boolean;
  readonly stage?: string;
  readonly committed?: boolean;
  readonly details?: unknown;
  readonly cause?: unknown;
  constructor(message?: string, options?: CacheErrorOptions);
  toJSON(): Record<string, unknown>;
}
export declare class CacheConfigurationError extends CacheError {}
export declare class CacheClosedError extends CacheError {}
export declare class CacheKeyError extends CacheError {}
export declare class CacheValueTooLargeError extends CacheError {}
export declare class CacheSerializationError extends CacheError {}
export declare class CacheCorruptionError extends CacheError {}
export declare class CacheL2UnavailableError extends CacheError {}
export declare class CacheConsistencyError extends CacheError {}
export declare class CacheQueueOverflowError extends CacheError {}
export declare class CacheOperationAbortedError extends CacheError {}
export declare class CacheOperationTimeoutError extends CacheError {}
export declare class CacheCodecError extends CacheError {}
export declare class CacheExtensionError extends CacheError {}

export interface CachePlugin {
  onSet?(key: CacheKey, value: unknown): unknown;
  onDel?(key: CacheKey): unknown;
  onEvict?(key: CacheKey): unknown;
  onExpire?(key: CacheKey): unknown;
  onL2Error?(error: unknown): unknown;
  onError?(error: unknown, stage?: string | null): unknown;
  [hook: string]: unknown;
}

export declare class RawNodeCache<T = unknown> {
  constructor(options?: CacheOptions);
  readonly options: Readonly<CacheOptions>;
  readonly configuration: unknown;
  readonly store: unknown;
  readonly redis: CacheRedisLike | null;
  readonly useRedis: boolean;
  readonly ownsRedis: boolean;
  readonly encryption: CacheEncryption;
  readonly ownsEncryption: boolean;
  readonly pending: Map<unknown, Promise<unknown>>;
  readonly state: string;
  readonly context: CacheContext;
  on(event: string | symbol, listener: (...args: any[]) => unknown): this;
  once(event: string | symbol, listener: (...args: any[]) => unknown): this;
  off(event: string | symbol, listener: (...args: any[]) => unknown): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  removeListener(event: string | symbol, listener: (...args: any[]) => unknown): this;
  start(): Promise<this>;
  ready(): boolean;
  isReady(): boolean;
  isClosed(): boolean;
  use(plugin: CachePlugin): this;
  freezeExtensions(): this;
  ref(): this;
  unref(): this;
  drainBackground(options?: { timeoutMs?: CacheDuration }): Promise<{ completed: number; pending: number; timedOut: boolean }>;
  set<V = T>(key: CacheKey, value: V, ttl?: CacheDuration, options?: CacheWriteOptions | null): true;
  setAsync<V = T>(key: CacheKey, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<true>;
  get<V = T>(key: CacheKey, options?: CacheReadOptions | null): V | undefined;
  getWithMeta<V = T>(key: CacheKey, options?: CacheReadOptions): CacheResult<V>;
  getEntry<V = T>(key: CacheKey, options?: CacheReadOptions): CacheResult<V>;
  getAsync<V = T>(key: CacheKey, options?: CacheReadOptions): Promise<V | undefined>;
  getAsyncWithMeta<V = T>(key: CacheKey, options?: CacheReadOptions): Promise<CacheResult<V>>;
  has(key: CacheKey): boolean;
  forever<V = T>(key: CacheKey, value: V, options?: CacheWriteOptions): true;
  add<V = T>(key: CacheKey, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): boolean;
  pull<V = T>(key: CacheKey, fallback?: V): V | undefined;
  del(key: CacheKey, options?: CacheWriteOptions | null): boolean;
  clear(options?: CacheWriteOptions): boolean;
  flush(options?: CacheWriteOptions): boolean;
  touch(key: CacheKey, ttl?: CacheDuration): boolean;
  persist(key: CacheKey): boolean;
  ttlOf(key: CacheKey): number;
  ttlMs(key: CacheKey): number;
  many<V = T>(keys: Iterable<CacheKey>, options?: CacheReadOptions | null): Promise<Record<string, V | undefined>>;
  putMany<V = T>(entries: Record<string, V> | Map<CacheKey, V> | readonly (readonly [CacheKey, V])[], ttl?: CacheDuration, options?: CacheWriteOptions | null): number;
  putManyAsync<V = T>(entries: Record<string, V> | Map<CacheKey, V> | readonly (readonly [CacheKey, V])[], ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  delMany(keys: Iterable<CacheKey>, options?: CacheWriteOptions | null): number;
  increment(key: CacheKey, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions | null): number;
  incrementAsync(key: CacheKey, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  decrement(key: CacheKey, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions | null): number;
  decrementAsync(key: CacheKey, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  compareAndSet<V = T>(key: CacheKey, expected: V, next: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  setIfAbsent<V = T>(key: CacheKey, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  swap<V = T>(key: CacheKey, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<V | undefined>;
  getOrFetch<V = T>(key: CacheKey, ttl: CacheDuration, fetcher: (context?: unknown) => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  info(options?: Record<string, unknown> | null): Record<string, unknown>;
  getStats(): Record<string, unknown>;
  metrics(): Record<string, unknown>;
  prometheus(prefix?: string, labels?: Record<string, string | number>, options?: Record<string, unknown>): string;
  health(extra?: unknown): Record<string, unknown>;
  diagnostics(): Record<string, unknown>;
  trimMemory(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  prune(options?: { targetRatio?: number; ratio?: number; targetItems?: number; targetBytes?: number; budgetMs?: number; maxPerSlice?: number }): Promise<Record<string, unknown>>;
  close(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  [Symbol.asyncDispose](): Promise<void>;
}


export interface CacheContextValue {
  tenant: unknown | null;
  requestId: string | null;
  namespace: string | null;
  tags: readonly string[];
  signal: AbortSignal | null;
  deadlineAt: number | null;
  metadata: Readonly<Record<string, unknown>>;
}

export declare class CacheContext {
  constructor(options?: Record<string, unknown>);
  current(): CacheContextValue;
  tenant(): unknown | null;
  requestId(): string | null;
  signal(): AbortSignal | null;
  run<T>(value: Partial<CacheContextValue>, callback: (...args: any[]) => T, ...args: any[]): T;
  enter(value: Partial<CacheContextValue>): CacheContextValue;
  bind<T extends (...args: any[]) => any>(callback: T, value?: Partial<CacheContextValue> | null): T;
  snapshot(): CacheContextValue;
  disable(): void;
}

export declare class CacheManager {
  constructor(app?: unknown, options?: { logger?: unknown; config?: CacheFrameworkConfiguration });
  readonly app: unknown;
  readonly defaultStore: string;
  readonly keyPrefix: string;
  readonly state: string;
  on(event: string | symbol, listener: (...args: any[]) => unknown): this;
  once(event: string | symbol, listener: (...args: any[]) => unknown): this;
  off(event: string | symbol, listener: (...args: any[]) => unknown): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  removeListener(event: string | symbol, listener: (...args: any[]) => unknown): this;
  readonly configSnapshot: Readonly<Record<string, any>>;
  safeConfiguration(): Record<string, unknown>;
  trackBackground<T = unknown>(promise: PromiseLike<T>, stage?: string): Promise<T | undefined> | null;
  drainBackground(options?: { timeoutMs?: CacheDuration }): Promise<{ completed: number; pending: number; timedOut: boolean }>;
  store(name?: string | null): RawNodeCache;
  repository<T = unknown>(name?: string | null): CacheRepository<T>;
  repo<T = unknown>(name?: string | null): CacheRepository<T>;
  forCurrentContext<T = unknown>(name?: string | null, options?: { namespace?: boolean; tags?: boolean; signal?: boolean }): CacheRepository<T>;
  runWithContext<T>(value: Partial<CacheContextValue>, callback: (...args: any[]) => T, ...args: any[]): T;
  tags(tags: string | string[], store?: string | null): CacheRepository;
  tenant(tenant: unknown, store?: string | null): CacheRepository;
  namespace(namespace: unknown, store?: string | null): CacheRepository;
  ttl(ttl: CacheDuration, store?: string | null): CacheRepository;
  swr(staleFor: CacheDuration, store?: string | null): CacheRepository;
  jitter(jitter: CacheDuration | string, store?: string | null): CacheRepository;
  tagSet(store?: string | null): CacheTagSet;
  epochSet(store?: string | null): CacheEpochSet;
  configuredStores(): string[];
  instantiatedStores(): string[];
  stores(): Array<Record<string, unknown>>;
  registerWarmer(name: string, warmer: (...args: any[]) => unknown, options?: { replace?: boolean }): this;
  unregisterWarmer(name: string): boolean;
  warmer(name: string): ((...args: any[]) => unknown) | null;
  warmers(): IterableIterator<[string, (...args: any[]) => unknown]>;
  startInvalidationBus(): Promise<unknown>;
  publishInvalidation(type: string, payload?: object): Promise<unknown>;
  applyRemoteInvalidation(message: unknown): Promise<unknown>;
  flushStore(store?: string | null): Promise<Record<string, unknown>>;
  flushNamespace(store: string | null, namespace: string): Promise<Record<string, unknown>>;
  stats(): Record<string, unknown>;
  health(): Record<string, unknown>;
  prometheus(prefix?: string): string;
  close(): Promise<void>;
  doctorCommand(): CacheDoctorCommand;
  statsCommand(): CacheStatsCommand;
  clearCommand(): CacheClearCommand;
  forgetCommand(): CacheForgetCommand;
  tagsFlushCommand(): CacheTagsFlushCommand;
  storesCommand(): CacheStoresCommand;
  inspectCommand(): CacheInspectCommand;
  warmCommand(): CacheWarmCommand;
  invalidationStatusCommand(): CacheInvalidationStatusCommand;
  invalidationReconcileCommand(): CacheInvalidationReconcileCommand;
  configCommand(): CacheConfigCommand;
  metricsCommand(): CacheMetricsCommand;
  locksCommand(): CacheLocksCommand;
  pruneCommand(): CachePruneCommand;
  refreshCommand(): CacheRefreshCommand;
  benchmarkCommand(): CacheBenchmarkCommand;
}

export declare class CacheTagSet {
  constructor(options?: Record<string, unknown>);
  tagKey(tag: string): string;
  redisKey(tag: string): string;
  version(tag: string): Promise<number>;
  versions(tags: Iterable<string>): Promise<number[]>;
  flush(tags: Iterable<string>): Promise<Record<string, number>>;
  applyVersions(versions: Record<string, number>): number;
  clearLocal(tags?: Iterable<string> | null): number;
  snapshot(): Record<string, unknown>;
}

export declare class CacheEpochSet {
  constructor(cache: RawNodeCache, options?: Record<string, unknown>);
  storeName(store: string): string;
  namespaceName(namespace: string): string;
  storeVersion(store: string): Promise<number>;
  namespaceVersion(namespace: string): Promise<number>;
  versions(store: string, namespace?: string | null): Promise<{ store: number; namespace: number | null }>;
  bumpStore(store: string): Promise<number>;
  bumpNamespace(namespace: string): Promise<number>;
  apply(payload?: { store?: string; storeVersion?: number; namespace?: string; namespaceVersion?: number }): number;
  clearLocal(): number;
  snapshot(): Record<string, unknown>;
}

export declare class RedisCacheLock implements CacheLeaseLike {
  constructor(redis: CacheRedisLike, key: string, ttl?: CacheDuration, options?: Record<string, unknown>);
  readonly key: string; readonly owner: string; readonly acquired: boolean; readonly lost: boolean; readonly fencingToken: number | null;
  acquire(ttl?: CacheDuration | null): Promise<boolean>; release(): Promise<boolean>; extend(ttl?: CacheDuration | null): Promise<boolean>;
  block<T = unknown>(wait?: CacheDuration, fn?: ((lease: CacheLeaseLike) => T | Promise<T>) | null, options?: Record<string, unknown>): Promise<T | boolean>;
  run<T = unknown>(fn: (lease: CacheLeaseLike) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  remainingMs(): Promise<number>;
}
export declare class LocalCacheLock implements CacheLeaseLike {
  constructor(key: string, ttl?: CacheDuration, options?: Record<string, unknown>);
  readonly key: string; readonly owner: string; readonly acquired: boolean; readonly lost: boolean; readonly fencingToken: number | null;
  acquire(ttl?: CacheDuration | null): Promise<boolean>; release(): Promise<boolean>; extend(ttl?: CacheDuration | null): Promise<boolean>;
  block<T = unknown>(wait?: CacheDuration, fn?: ((lease: CacheLeaseLike) => T | Promise<T>) | null, options?: Record<string, unknown>): Promise<T | boolean>;
  run<T = unknown>(fn: (lease: CacheLeaseLike) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  remainingMs(): Promise<number>;
}
export declare const CacheLease: typeof RedisCacheLock;

export declare class CacheLockTimeoutError extends Error { readonly code: string; }
export declare class CacheLockLostError extends Error { readonly code: string; }

export interface RedisCacheInvalidationBusOptions {
  channel?: string;
  nodeId?: string;
  namespace?: string;
  redis?: CacheRedisLike | Record<string, unknown>;
  redisOptions?: CacheRedisLike | Record<string, unknown>;
  publisher?: CacheRedisLike;
  subscriber?: CacheRedisLike;
  maxBytes?: number;
  messageTtlMs?: number;
  maxHandlers?: number;
  maxPendingMessages?: number;
  seenMax?: number;
  clock?: CacheClock;
  logger?: unknown;
  journal?: RedisCacheInvalidationJournal | ({ enabled?: boolean; redis?: CacheRedisLike } & Record<string, unknown>);
}

export interface CacheInvalidationEnvelope extends Record<string, unknown> {
  schemaVersion: 1;
  id: string;
  sequence: number;
  namespace: string;
  type: string;
  nodeId: string;
  createdAt: number;
  expiresAt: number;
}

export declare class RedisCacheInvalidationBus {
  constructor(options?: RedisCacheInvalidationBusOptions);
  readonly state: string;
  readonly started: boolean;
  start(): Promise<this>;
  stop(): Promise<this>;
  publish(type: string, payload?: object, options?: { id?: string; expiresAt?: number }): Promise<unknown>;
  onMessage(handler: (message: CacheInvalidationEnvelope) => unknown | Promise<unknown>): () => boolean;
  replay(options?: { afterId?: string; start?: string; end?: string; count?: number; latest?: boolean; reverse?: boolean }): Promise<unknown[]>;
  snapshot(): Record<string, unknown>;
  [Symbol.asyncDispose](): Promise<void>;
}

export declare class RedisCacheInvalidationJournal {
  constructor(redis: CacheRedisLike, options?: { stream?: string; maxLength?: number; maxBytes?: number });
  append(envelope: object): Promise<unknown>;
  replay(options?: { afterId?: string; start?: string; end?: string; count?: number; latest?: boolean; reverse?: boolean }): Promise<Array<{ id: string; envelope: CacheInvalidationEnvelope; fields: Record<string, unknown> }>>;
  snapshot(): Record<string, unknown>;
}


export declare class CodecWorkerPool {
  constructor(options?: Record<string, unknown>);
  readonly enabled: boolean;
  readonly state: string;
  shouldEncode(value: unknown, codec?: string | null): boolean;
  shouldDecode(codecId: number, bytes: number): boolean;
  start(): Promise<this>;
  encode(value: unknown, codec?: 'json' | 'structured', options?: Record<string, unknown>): Promise<{ payload: Uint8Array; codecId: number; codecName: string; codecVersion: number }>;
  decode(codecId: number, payload: Uint8Array, options?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
  close(): Promise<Record<string, unknown>>;
}

export declare class CacheCodecRegistry {
  constructor(options?: Record<string, unknown>);
  readonly frozen: boolean;
  register(codec: CacheCodec, options?: { replace?: boolean }): this;
  unregister(name: string): boolean;
  get(nameOrId: string | number): CacheCodec | null;
  names(): string[];
  encode(value: unknown, options?: { codec?: string | number }): { payload: Uint8Array; codecId: number; codecVersion: number; codec: string };
  decode(payload: Uint8Array, options: { codecId: number; codecVersion?: number }): unknown;
  freeze(): this;
}
export declare const CACHE_CODEC: Readonly<Record<string, number>>;

export declare class CacheEnvelope {
  static encode(input: Record<string, unknown>): Uint8Array;
  static decode(input: Uint8Array): Record<string, unknown>;
  static encodeLegacy(payload: Uint8Array, expiryMs?: number): Uint8Array;
}
export declare const CACHE_ENVELOPE_MAGIC: Uint8Array;
export declare const CACHE_ENVELOPE_VERSION: number;

export declare class CacheEncryption {
  constructor(options?: CacheEncryptionOptions | boolean | object);
  readonly enabled: boolean;
  readonly primaryId: string | null;
  readonly allowPlaintextRead: boolean;
  readonly readRepair: boolean;
  readonly deleteCorrupt: boolean;
  readonly deleteUnreadable: boolean;
  isEncrypted(input: Uint8Array): boolean;
  seal(input: Uint8Array, options?: { aad?: string }): Promise<Uint8Array>;
  open(input: Uint8Array, options?: { aad?: string }): Promise<{
    payload: Uint8Array;
    encrypted: boolean;
    keyId: string | null;
    rotationNeeded: boolean;
  }>;
  snapshot(): Record<string, unknown>;
  close(): void;
}
export declare const CACHE_ENCRYPTION_MAGIC: Uint8Array;
export declare const CACHE_ENCRYPTION_VERSION: number;

export declare class InFlightRegistry {
  constructor(options?: Record<string, unknown>);
  readonly size: number;
  generation(key: unknown): number;
  invalidate(key: unknown, reason?: unknown): number;
  run<T>(key: unknown, producer: (context: unknown) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  close(reason?: unknown): void;
  snapshot(): Record<string, unknown>;
}

export declare class CacheOperationContext {
  constructor(input?: Record<string, unknown>, defaults?: Record<string, unknown>);
  readonly signal: AbortSignal | null;
  readonly timeoutMs: number | null;
  readonly deadlineAt: number | null;
  remainingMs(): number;
  throwIfAborted(): void;
  child(overrides?: Record<string, unknown>): CacheOperationContext;
}

export declare class L2WriteBuffer {
  constructor(redis: CacheRedisLike, options?: Record<string, unknown>);
  readonly length: number;
  enqueue(args: unknown[], options?: Record<string, unknown>): boolean | Promise<unknown>;
  schedule(): void;
  flush(options?: Record<string, unknown>): Promise<void>;
  barrier(sequence?: number): Promise<void>;
  invalidateBefore(sequence: number): number;
  snapshot(): Record<string, unknown>;
  close(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}


export declare class MemoryPressureController {
  constructor(options?: Record<string, unknown>);
  readonly enabled: boolean;
  thresholds(): { rss: number; heapUsed: number };
  sample(store: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export declare class CacheFlightRecorder {
  constructor(options?: Record<string, unknown>);
  record(type: string, payload?: Record<string, unknown>): void;
  snapshot(options?: Record<string, unknown>): unknown[];
  clear(): void;
}

export declare function parseDurationMs(value: CacheDuration, fallback?: number, options?: Record<string, unknown>): number;
export declare function parseDurationSeconds(value: CacheDuration, fallback?: number): number;

export declare class CacheDoctorCommand { constructor(manager: CacheManager); signature: string; description: string; handle(args?: object, output?: unknown): Promise<number>; }
export declare class CacheStatsCommand extends CacheDoctorCommand {}
export declare class CacheClearCommand extends CacheDoctorCommand {}
export declare class CacheForgetCommand extends CacheDoctorCommand {}
export declare class CacheTagsFlushCommand extends CacheDoctorCommand {}
export declare class CacheStoresCommand extends CacheDoctorCommand {}
export declare class CacheInspectCommand extends CacheDoctorCommand {}
export declare class CacheWarmCommand extends CacheDoctorCommand {}
export declare class CacheInvalidationStatusCommand extends CacheDoctorCommand {}
export declare class CacheInvalidationReconcileCommand extends CacheDoctorCommand {}
export declare class CacheConfigCommand extends CacheDoctorCommand {}
export declare class CacheMetricsCommand extends CacheDoctorCommand {}
export declare class CacheLocksCommand extends CacheDoctorCommand {}
export declare class CachePruneCommand extends CacheDoctorCommand {}
export declare class CacheRefreshCommand extends CacheDoctorCommand {}
export declare class CacheBenchmarkCommand extends CacheDoctorCommand {}

export declare class FakeClock implements CacheClock {
  constructor(value?: number | Date);
  value: number;
  now(): number;
  date(): Date;
  set(value: number | Date): number;
  advance(milliseconds?: number): number;
  rewind(milliseconds?: number): number;
  clone(): FakeClock;
  snapshot(): Readonly<{ now: number; iso: string }>;
}

export declare class MemoryRedis implements CacheRedisLike {
  constructor(options?: { clock?: CacheClock; state?: object });
  readonly status: string;
  readonly closed: boolean;
  readonly commands: unknown[][];
  share(): MemoryRedis;
  isReady(): boolean;
  isClosed(): boolean;
  connect(): Promise<this>;
  sendCommand(args: readonly unknown[]): Promise<unknown>;
  pipeline(): { sendCommand(args: readonly unknown[]): unknown; add(args: readonly unknown[]): unknown; exec(): Promise<unknown[]> };
  publish(channel: string, payload: string | Uint8Array): Promise<number>;
  subscribe(channel: string, handler: (...args: any[]) => unknown): Promise<{ ready(): Promise<boolean>; unsubscribe(): Promise<boolean> }>;
  unsubscribe(channel: string, handler: (...args: any[]) => unknown): Promise<boolean>;
  quit(): Promise<string>;
  close(): Promise<string>;
  snapshot(): Record<string, unknown>;
}

export declare class FaultInjector {
  constructor(options?: { maxRules?: number });
  when(operation: string, options?: { times?: number; delayMs?: number; error?: unknown; result?: unknown; predicate?: (args: unknown[], operation: string) => boolean; label?: string }): this;
  failNext(operation?: string, error?: unknown, times?: number): this;
  delayNext(operation?: string, delayMs?: number, times?: number): this;
  returnNext(operation?: string, result?: unknown, times?: number): this;
  clear(): number;
  wrap<T extends object>(target: T): T;
  snapshot(): Readonly<Record<string, unknown>>;
}

export interface CacheRecordedEvent {
  event: string;
  at: number;
  args: unknown[];
}

export declare class CacheRecorder {
  constructor(cache?: RawNodeCache | null, options?: { limit?: number; redactKeys?: boolean; events?: string[] });
  attach(cache: RawNodeCache): this;
  detach(): this;
  record(event: string, args?: unknown[]): CacheRecordedEvent | null;
  all(): CacheRecordedEvent[];
  ofType(event: string): CacheRecordedEvent[];
  last(event?: string | null): CacheRecordedEvent | null;
  count(event?: string | null): number;
  clear(): number;
  waitFor(event: string, options?: { timeoutMs?: number; futureOnly?: boolean }): Promise<CacheRecordedEvent>;
  snapshot(): Readonly<Record<string, unknown>>;
  close(): void;
}

export declare class CacheHarness {
  constructor(options?: { clock?: FakeClock; now?: number | Date; redis?: MemoryRedis | CacheRedisLike });
  readonly clock: FakeClock;
  readonly redis: MemoryRedis | CacheRedisLike;
  createCache<T = unknown>(options?: CacheOptions & { redis?: CacheRedisLike | false }): RawNodeCache<T>;
  createManager(config?: CacheFrameworkConfiguration, app?: unknown): CacheManager;
  recorder(cache: RawNodeCache, options?: { limit?: number; redactKeys?: boolean; events?: string[] }): CacheRecorder;
  faultInjector(options?: { maxRules?: number }): FaultInjector;
  advance(milliseconds: number, options?: { maxPasses?: number; settle?: boolean; passes?: number; timeoutMs?: number }): Promise<number>;
  settle(options?: { passes?: number; timeoutMs?: number }): Promise<void>;
  close(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}
