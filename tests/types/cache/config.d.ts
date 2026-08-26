export type CacheProfile = 'compat' | 'enterprise' | 'production' | 'strict';
export type CachePolicy = 'lru' | 'lfu';
export type CacheTtlEngine = 'heap' | 'wheel';
export type CacheConsistency = 'local' | 'eventual' | 'read-your-writes' | 'write-through' | 'l2-required' | 'atomic-per-key';
export type CacheL2WriteMode = 'async' | 'write-through' | 'disabled';
export type CacheOverflowPolicy = 'drop-oldest' | 'drop-new' | 'memory-only' | 'reject';
export type CacheSerializationFailurePolicy = 'throw' | 'skip' | 'l1-only' | 'legacy';
export type CacheDuration = string | number;

export interface CacheClock { now(): number; }
export interface CacheRedisLike {
  sendCommand(args: readonly unknown[]): Promise<unknown>;
  pipeline?(): unknown;
  publish?(channel: string, message: string | Uint8Array): Promise<unknown> | unknown;
  subscribe?(channel: string, handler?: (...args: unknown[]) => unknown, options?: object): Promise<unknown> | unknown;
  unsubscribe?(channel?: string, handler?: (...args: unknown[]) => unknown): Promise<unknown> | unknown;
  connect?(): Promise<unknown> | unknown;
  quit?(): Promise<unknown> | unknown;
  close?(): Promise<unknown> | unknown;
  on?(event: string, listener: (...args: unknown[]) => unknown): unknown;
  isClosed?(): boolean;
  isReady?(): boolean;
  readonly ready?: boolean;
}

export interface CacheTtlWheelOptions {
  tickMs?: number;
  wheelSize?: number;
  overflowSize?: number;
  poolMax?: number;
  poolPrealloc?: number;
  cascadeBurst?: number;
  expireBurst?: number;
  catchUpMaxTicks?: number;
}

export interface CacheSwrOptions {
  staleFor?: CacheDuration;
  staleIfError?: CacheDuration | boolean;
  refreshAhead?: CacheDuration;
}

export interface CacheSerializationOptions {
  envelopeVersion?: number;
  writeVersion?: number;
  readLegacy?: boolean;
  readRepair?: boolean;
  onUnsupported?: CacheSerializationFailurePolicy;
  checksum?: boolean;
  maxPayloadBytes?: number;
}

export interface CacheInflightOptions {
  maxPending?: number;
  maxWaitersPerKey?: number;
  timeoutMs?: number;
  cancelOnClose?: boolean;
}

export interface CacheL2Options {
  writeMode?: CacheL2WriteMode;
  maxPendingWrites?: number;
  maxPendingBytes?: number;
  overflow?: CacheOverflowPolicy;
  batchSize?: number;
  circuitBreaker?: boolean;
  circuitFailureThreshold?: number;
  circuitOpenMs?: number;
  circuitHalfOpenMax?: number;
  retryMax?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  coalesce?: boolean;
  shutdownTimeoutMs?: number;
  priorityDeletes?: boolean;
}


export interface CacheInvalidationOptions {
  enabled?: boolean;
  channel?: string;
  namespace?: string;
  nodeId?: string;
  maxBytes?: number;
  messageTtlMs?: CacheDuration;
  maxHandlers?: number;
  maxPendingMessages?: number;
  seenMax?: number;
  startTimeoutMs?: CacheDuration;
  publisher?: CacheRedisLike;
  subscriber?: CacheRedisLike;
  redis?: CacheRedisLike | Record<string, unknown>;
  journal?: { enabled?: boolean; stream?: string; maxLength?: number; maxBytes?: number; redis?: CacheRedisLike; replayOnStart?: boolean; replayLatest?: boolean; replayCount?: number; failFast?: boolean };
}

export interface CacheLifecycleOptions {
  autoUnref?: boolean;
  closeTimeoutMs?: number;
  failWhenClosed?: boolean;
}

export interface CacheMetricsOptions {
  enabled?: boolean;
  prefix?: string;
  historyLimit?: number;
}

export interface CacheFlightRecorderOptions {
  enabled?: boolean;
  limit?: number;
  maxKeyBytes?: number;
}



export interface CacheCodecWorkerOptions {
  enabled?: boolean;
  size?: number;
  thresholdBytes?: number;
  maxQueued?: number;
  maxQueuedBytes?: number;
  timeoutMs?: CacheDuration;
  closeTimeoutMs?: CacheDuration;
  overflow?: 'sync' | 'reject';
  respawn?: boolean;
}

export interface CacheMemoryPressureOptions {
  enabled?: boolean;
  rssHighBytes?: number;
  heapUsedHighBytes?: number;
  heapUsedRatio?: number;
  targetRatio?: number;
  budgetMs?: number;
  maxPerSlice?: number;
  cooldownMs?: CacheDuration;
  minEntries?: number;
  sampleEveryWrites?: number;
  memoryUsage?: () => Record<string, number>;
  heapLimit?: number;
}

export interface CacheEncryptionKey {
  id?: string;
  key?: string | Uint8Array;
  secret?: string | Uint8Array;
  value?: string | Uint8Array;
  primary?: boolean;
  derive?: boolean;
}

export interface CacheEncryptionOptions {
  enabled?: boolean;
  key?: string | Uint8Array | null;
  keys?: Array<CacheEncryptionKey | string | Uint8Array>;
  primaryId?: string;
  deriveKey?: boolean;
  allowPlaintextRead?: boolean;
  readRepair?: boolean;
  deleteCorrupt?: boolean;
  deleteUnreadable?: boolean;
  aad?: string;
}

export interface CacheOptions {
  profile?: CacheProfile;
  compatibility?: CacheProfile | object;
  storeName?: string;
  stdTTL?: CacheDuration;
  ttl?: CacheDuration;
  checkperiod?: CacheDuration;
  useBuffer?: boolean;
  policy?: CachePolicy;
  maxItems?: number;
  maxSize?: number;
  sizeCalculation?: 'none' | 'estimate' | 'precise' | boolean;
  maxKeyBytes?: number;
  maxValueBytes?: number;
  cloneOnSet?: boolean;
  cloneOnGet?: boolean;
  freezeOnGet?: boolean;
  ttlEngine?: CacheTtlEngine;
  ttlBudgetMs?: number;
  ttlMaxPerTick?: number;
  ttlCompactFactor?: number;
  ttlJitter?: CacheDuration | string;
  jitter?: CacheDuration | string;
  ttlWheel?: CacheTtlWheelOptions;
  swr?: CacheSwrOptions | null;
  consistency?: CacheConsistency;
  serialization?: CacheSerializationOptions;
  inflight?: CacheInflightOptions;
  l2?: CacheL2Options;
  lifecycle?: CacheLifecycleOptions;
  metrics?: CacheMetricsOptions | boolean;
  flightRecorder?: CacheFlightRecorderOptions;
  codecWorkers?: CacheCodecWorkerOptions | boolean | object;
  encryption?: CacheEncryptionOptions | boolean | object;
  memoryPressure?: CacheMemoryPressureOptions | boolean;
  redis?: CacheRedisLike | Record<string, unknown> | boolean | null;
  l2Prefix?: string;
  keyPrefix?: string;
  clock?: CacheClock;
  random?: () => number;
  sizeOf?: (value: unknown) => number;
  logger?: unknown;
  events?: unknown;
  plugins?: { max?: number };
  codecs?: object;
  customCodecs?: CacheCodec[];
  lru?: Record<string, unknown>;
  lfu?: Record<string, unknown>;
}

export interface CacheCodec<T = unknown> {
  name: string;
  id?: number;
  version?: number;
  test?(value: unknown): value is T;
  encode(value: T): Uint8Array;
  decode(payload: Uint8Array, metadata?: object): T;
}

export interface CacheStoreDefinition extends Omit<CacheOptions, 'redis'> {
  redis?: CacheRedisLike | boolean | Record<string, unknown>;
  prefix?: string;
  options?: CacheOptions;
}

export interface CacheFrameworkConfiguration extends Omit<CacheOptions, 'redis'> {
  default?: string;
  keyPrefix?: string;
  prefix?: string;
  redis?: boolean | Record<string, unknown>;
  invalidation?: CacheInvalidationOptions;
  instrumentation?: Record<string, unknown>;
  keyVersioning?: { enabled?: boolean; legacyFallback?: boolean; readRepair?: boolean };
  stores?: Record<string, CacheStoreDefinition>;
  warmers?: Record<string, ((...args: unknown[]) => unknown) | Record<string, unknown>>;
  boot?: Record<string, unknown>;
  route?: Record<string, unknown>;
  view?: Record<string, unknown>;
  model?: Record<string, unknown>;
}

export declare const CACHE_DEFAULTS: Readonly<CacheOptions>;
export declare const CACHE_PROFILE_OVERRIDES: Readonly<Record<CacheProfile, Partial<CacheOptions>>>;
export declare function mergeCacheConfiguration(base?: CacheOptions, overlay?: CacheOptions): CacheOptions;

export declare class CacheConfiguration {
  constructor(options?: CacheOptions);
  readonly value: Readonly<CacheOptions>;
  get<T = unknown>(path?: string, fallback?: T): T;
  toJSON(): Readonly<CacheOptions>;
  explain(): Readonly<Record<string, unknown>>;
  static normalize(options?: CacheOptions): Readonly<CacheOptions>;
}
