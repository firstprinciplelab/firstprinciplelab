export type RedisPrimitive = string | number | bigint | boolean | Uint8Array;
export type RedisArgument = RedisPrimitive | null | undefined;
export type RedisReply = RedisPrimitive | null | RedisReply[] | Map<RedisReply, RedisReply> | Set<RedisReply> | Record<string, unknown>;
export type RedisDriver = 'standalone' | 'cluster' | 'sentinel';
export type RedisProfile = 'compat' | 'enterprise';
export type RedisProtocol = 2 | 3 | 'RESP2' | 'RESP3' | 'resp2' | 'resp3';
export type RedisReadPolicy = 'master' | 'replica' | 'prefer-replica' | 'nearest-replica' | 'latency-aware';
export type RedisDelivery = 'not_admitted' | 'queued_offline' | 'not_written' | 'possibly_written' | 'written_reply_missing' | 'reply_received';

export interface RedisEndpoint { host: string; port: number; }
export interface RedisTlsOptions {
  enabled?: boolean;
  servername?: string;
  rejectUnauthorized?: boolean;
  ca?: string | Uint8Array | Array<string | Uint8Array>;
  cert?: string | Uint8Array;
  key?: string | Uint8Array;
  pfx?: string | Uint8Array;
  passphrase?: string;
  minVersion?: string;
  maxVersion?: string;
  [key: string]: unknown;
}

export interface RedisCommandOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  commandName?: string;
  routeBy?: RedisArgument;
  routeKey?: RedisArgument;
  readPolicy?: RedisReadPolicy;
  dedicated?: boolean;
  role?: string;
  decode?: boolean;
  [key: string]: unknown;
}

export interface RedisOptions {
  profile?: RedisProfile;
  driver?: RedisDriver | string;
  url?: string | URL;
  host?: string;
  port?: number;
  path?: string;
  family?: number;
  username?: string;
  password?: string;
  database?: number;
  db?: number;
  name?: string;
  clientName?: string;
  protocol?: RedisProtocol;
  tls?: boolean | RedisTlsOptions;
  autoConnect?: boolean;
  lazyConnect?: boolean;
  autoReconnect?: boolean;
  connectTimeout?: number;
  socketTimeout?: number;
  maxReconnectAttempts?: number;
  maxOfflineQueue?: number;
  maxOfflineQueueBytes?: number;
  offlineQueueStrategy?: 'error' | 'drop-oldest' | 'drop-newest';
  maxPendingCommands?: number;
  failFastWhenOffline?: boolean;
  failFastWhenClosed?: boolean;
  unrefTimers?: boolean;
  nodes?: Array<string | RedisEndpoint>;
  startupNodes?: Array<string | RedisEndpoint>;
  sentinels?: Array<string | RedisEndpoint>;
  masterName?: string;
  master?: string;
  readPolicy?: RedisReadPolicy;
  mapEndpoint?: (endpoint: RedisEndpoint & Record<string, unknown>) => RedisEndpoint | void;
  commandPolicy?: {
    mode?: 'compat' | 'strict';
    dangerous?: 'allow' | 'deny';
    unknownClusterKeys?: 'fallback' | 'reject' | 'none';
  };
  timeouts?: {
    defaultMs?: number;
    maxTombstones?: number;
    maxTombstoneAgeMs?: number;
    disconnectOnTombstonePressure?: boolean;
  };
  bootstrap?: {
    hello?: boolean;
    setInfo?: boolean;
    ignoreUnsupported?: boolean;
  };
  security?: {
    redact?: boolean;
    requireTlsForPassword?: boolean;
  };
  gracefulShutdown?: { enabled?: boolean; timeoutMs?: number };
  observability?: {
    enabled?: boolean;
    metrics?: boolean;
    prefix?: string;
    prometheusPrefix?: string;
    maxSeries?: number;
    historyLimit?: number;
    slowCommandMs?: number;
    logger?: unknown;
    events?: unknown;
  };
  roles?: {
    enabled?: boolean;
    transaction?: ConnectionPoolOptions;
    blocking?: ConnectionPoolOptions;
    monitor?: ConnectionPoolOptions;
    topology?: ConnectionPoolOptions;
    [role: string]: boolean | ConnectionPoolOptions | undefined;
  };
  publisher?: boolean | {
    enabled?: boolean;
    replyOff?: boolean;
    writeOnly?: boolean;
    fallbackToMain?: boolean;
    useForPublish?: boolean;
    name?: string;
    maxOfflineQueue?: number;
  };
  pubsub?: Record<string, unknown> | false;
  scripts?: Record<string, unknown> | false;
  streams?: Record<string, unknown> | false;
  functions?: Record<string, unknown> | false;
  primitives?: Record<string, unknown>;
  tracking?: {
    enabled?: boolean;
    mode?: 'optin' | 'optout' | 'broadcast';
    noloop?: boolean;
    cache?: false | ClientTrackingCacheOptions;
  };
  cluster?: Record<string, unknown> & { nodes?: Array<string | RedisEndpoint> };
  sentinel?: Record<string, unknown> & { sentinels?: Array<string | RedisEndpoint>; masterName?: string };
  json?: { stringify?: Record<string, unknown> };
  [key: string]: unknown;
}

export interface RedisCapabilities {
  standalone: boolean;
  cluster: boolean;
  sentinel: boolean;
  protocol: number;
  resp3: boolean;
  tls: boolean;
  acl: boolean;
  clientTracking: boolean;
  functions: boolean;
  streams: boolean;
  scripting: boolean;
  pubsub: boolean;
  shardedPubSub: boolean;
  rolePools: boolean;
  [key: string]: unknown;
}

export interface RedisErrorShape {
  name: string;
  code: string;
  message: string;
  command?: string;
  fatal?: boolean;
  delivery?: RedisDelivery;
  ambiguous?: boolean;
  retryable?: boolean;
  details?: unknown;
  status?: number | string;
  node?: unknown;
  slot?: number;
  routeHistory?: unknown[];
}

export class RawNodeRedisError extends Error {
  code: string;
  command?: string;
  pending?: number;
  fatal: boolean;
  delivery?: RedisDelivery;
  ambiguous: boolean;
  retryable: boolean;
  details: unknown;
  status?: number | string;
  node?: unknown;
  slot?: number;
  routeHistory?: unknown[];
  constructor(message: string, options?: Partial<RedisErrorShape> & { cause?: unknown });
  toJSON(): RedisErrorShape;
}
export class RedisConfigurationError extends RawNodeRedisError {}
export class RedisCommandError extends RawNodeRedisError {}
export class RedisCommandPolicyError extends RedisCommandError {}
export class RedisTimeoutError extends RedisCommandError {}
export class RedisAbortError extends RedisCommandError {}
export class RedisDeliveryError extends RedisCommandError {}
export class RedisTopologyError extends RawNodeRedisError {}
export class RedisPoolError extends RawNodeRedisError {}
export class RedisDoctorError extends RawNodeRedisError {}

export interface Evented {
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
}

export interface RedisPipeline {
  add(command: RedisArgument[]): this;
  command(name: string, ...args: RedisArgument[]): this;
  clear(): this;
  exec(options?: RedisCommandOptions): Promise<RedisReply[]>;
  set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): this;
  get(key: RedisArgument): this;
  del(...keys: RedisArgument[]): this;
  hset(key: RedisArgument, ...args: RedisArgument[]): this;
  [command: string]: unknown;
}

export interface RedisTransactionOptions extends RedisCommandOptions {
  retries?: number;
  watch?: RedisArgument[];
  isolate?: boolean;
  acquireTimeoutMs?: number;
  destroyLeaseOnError?: boolean;
}

export class TransactionChain implements Evented {
  constructor(client: RedisClient, options?: RedisTransactionOptions);
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  command(name: string, ...args: RedisArgument[]): this;
  set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): this;
  get(key: RedisArgument): this;
  del(...keys: RedisArgument[]): this;
  hset(key: RedisArgument, fieldOrObject: RedisArgument | Record<string, RedisArgument>, value?: RedisArgument): this;
  xadd(stream: RedisArgument, data: Record<string, RedisArgument>, id?: RedisArgument): this;
  watch(...keys: RedisArgument[]): this;
  watchNow(...keys: RedisArgument[]): Promise<unknown>;
  unwatch(): Promise<unknown>;
  keys(...keys: RedisArgument[]): this;
  exec(options?: RedisCommandOptions): Promise<RedisReply[] | null>;
  discard(): Promise<unknown>;
  isExecuted(): boolean;
  isDiscarded(): boolean;
  isEmpty(): boolean;
  dispose(): Promise<void>;
}

export interface KeyMutationOptions extends RedisCommandOptions { [key: string]: unknown }
export class KeyMutationChain {
  constructor(client: RedisClient, key: RedisArgument, options?: KeyMutationOptions);
  set(value: RedisArgument): this;
  get(): Promise<RedisReply>;
  del(): Promise<RedisReply>;
  expire(seconds: number): this;
  pexpire(milliseconds: number): this;
  nx(): this;
  xx(): this;
  json(value: unknown): this;
  increment(by?: number): Promise<RedisReply>;
  decrement(by?: number): Promise<RedisReply>;
  hset(values: Record<string, RedisArgument>): Promise<RedisReply>;
  hget(field: RedisArgument): Promise<RedisReply>;
  save(options?: RedisCommandOptions): Promise<RedisReply>;
  execute(options?: RedisCommandOptions): Promise<RedisReply>;
  clone(): KeyMutationChain;
}

export interface SubscriptionHandle extends Evented {
  (): Promise<boolean>;
  ready(): Promise<this>;
  pause(): this;
  resume(): this;
  unsubscribe(): Promise<boolean>;
  close(): Promise<boolean>;
  readonly paused: boolean;
}

export type PubSubHandler<T = RedisReply> = (...args: T[]) => void | Promise<void>;
export class PubSubManager {
  subscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  subscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribe<T = RedisReply>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribeJSON<T = unknown>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  unsubscribe(channels?: RedisArgument | RedisArgument[]): Promise<unknown>;
  punsubscribe(patterns?: RedisArgument | RedisArgument[]): Promise<unknown>;
  sunsubscribe(channels?: RedisArgument | RedisArgument[]): Promise<unknown>;
  pause(): this;
  resume(): this;
  close(options?: Record<string, unknown>): Promise<void>;
  snapshot(): Record<string, unknown>;
  pressure(): Record<string, unknown>;
  health(): Record<string, unknown>;
}

export interface RedisCodec<T = unknown> {
  name?: string;
  encode(value: T): RedisArgument | Promise<RedisArgument>;
  decode(value: RedisReply): T | Promise<T>;
}
export const codecs: {
  readonly string: RedisCodec<string>;
  readonly buffer: RedisCodec<Uint8Array>;
  readonly number: RedisCodec<number>;
  json<T = unknown>(options?: Record<string, unknown>): RedisCodec<T>;
};

export class RedisCodecClient<T = unknown> {
  constructor(client: RedisClient, codec?: RedisCodec<T>);
  readonly client: RedisClient;
  readonly codec: RedisCodec<T>;
  raw(): RedisClient;
  set(key: RedisArgument, value: T, ...args: RedisArgument[]): Promise<RedisReply>;
  get(key: RedisArgument): Promise<T | null>;
  mget(...keys: RedisArgument[]): Promise<Array<T | null>>;
  hset(key: RedisArgument, field: RedisArgument | Record<string, T>, value?: T): Promise<RedisReply>;
  hget(key: RedisArgument, field: RedisArgument): Promise<T | null>;
  sendCommand<R = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<R>;
}

export class RedisNamespaceClient {
  constructor(client: RedisClient, prefix: string, options?: RedisNamespaceOptions);
  readonly client: RedisClient;
  readonly prefix: string;
  key(value: RedisArgument): string;
  sendCommand<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): Promise<RedisReply>;
  get(key: RedisArgument): Promise<RedisReply>;
  del(...keys: RedisArgument[]): Promise<RedisReply>;
  exists(...keys: RedisArgument[]): Promise<RedisReply>;
  expire(key: RedisArgument, seconds: number): Promise<RedisReply>;
  hset(key: RedisArgument, ...args: RedisArgument[]): Promise<RedisReply>;
  hget(key: RedisArgument, field: RedisArgument): Promise<RedisReply>;
  chain(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain;
  namespace(child: string, options?: RedisNamespaceOptions): RedisNamespaceClient;
  withCodec<T>(codec: RedisCodec<T>): RedisCodecClient<T>;
}
export { RedisNamespaceClient as RedisNamespace };
export interface RedisNamespaceOptions {
  separator?: string;
  hashTag?: boolean | string;
  strict?: boolean;
  maxKeyBytes?: number;
  tenant?: string | number;
}

export interface ConnectionPoolOptions {
  name?: string;
  min?: number;
  max?: number;
  maxWaiters?: number;
  acquireTimeoutMs?: number;
  idleTimeoutMs?: number;
  maxLifetimeMs?: number;
  validate?: (resource: unknown) => boolean | Promise<boolean>;
}
export class ConnectionLease<T = RedisClient> {
  readonly client: T;
  readonly resource: T;
  readonly role?: string;
  markDirty(reason?: unknown): this;
  release(options?: { destroy?: boolean }): Promise<boolean>;
}
export class ConnectionPool<T = RedisClient> implements Evented {
  constructor(options: ConnectionPoolOptions & { factory: () => T | Promise<T>; destroy?: (resource: T) => void | Promise<void> });
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  acquire(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<ConnectionLease<T>>;
  withResource<R>(handler: (resource: T, lease: ConnectionLease<T>) => R | Promise<R>, options?: Record<string, unknown>): Promise<R>;
  close(options?: { force?: boolean }): Promise<void>;
  snapshot(): Record<string, unknown>;
  health(): Record<string, unknown>;
}
export class RedisRoleManager {
  constructor(options: RedisOptions['roles'], factory: (role: string, options: ConnectionPoolOptions) => RedisClient | Promise<RedisClient>);
  acquire(role: string, options?: Record<string, unknown>): Promise<ConnectionLease | null>;
  withRole<T>(role: string, handler: (client: RedisClient | null, lease: ConnectionLease | null) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  close(): Promise<void>;
  snapshot(): Record<string, unknown>;
  health(): Record<string, unknown>;
}

export class ScriptManager {
  constructor(client: RedisClient, options?: Record<string, unknown>);
  define(name: string, lua: string | Uint8Array, metadata?: Record<string, unknown>): this;
  register(name: string, lua: string | Uint8Array, metadata?: Record<string, unknown>): this;
  has(name: string): boolean;
  load(name: string, options?: Record<string, unknown>): Promise<string>;
  loadAll(): Promise<string[]>;
  preload(): Promise<string[]>;
  run<T = RedisReply>(name: string, options: Record<string, unknown>): Promise<T>;
  call<T = RedisReply>(name: string, keys?: RedisArgument[], args?: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  runReadonly<T = RedisReply>(name: string, keys?: RedisArgument[], args?: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  eval<T = RedisReply>(lua: string, keys?: RedisArgument[], args?: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  markUnloaded(name?: string): this;
  metrics(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export interface RedisFunctionRecord {
  name: string;
  version: string;
  checksum: string;
  sourceBytes: number;
  minimumVersion: string;
  functions: string[];
  metadata: Record<string, unknown>;
  loadedScopes: Array<Record<string, unknown>>;
}
export class FunctionManager {
  constructor(client: RedisClient, options?: Record<string, unknown>);
  register(name: string, source: string | Uint8Array, options?: Record<string, unknown>): this;
  unregister(name: string): boolean;
  has(name: string): boolean;
  load(name: string, options?: RedisCommandOptions & Record<string, unknown>): Promise<RedisReply>;
  loadAllNodes(name: string, options?: Record<string, unknown>): Promise<RedisReply[]>;
  preload(options?: Record<string, unknown>): Promise<Array<{ name: string; ok: boolean; result?: unknown; error?: unknown }>>;
  deploy(options?: Record<string, unknown>): ReturnType<FunctionManager['preload']>;
  call<T = RedisReply>(name: string, keys?: RedisArgument[], args?: RedisArgument[], options?: RedisCommandOptions & { readOnly?: boolean }): Promise<T>;
  callReadonly<T = RedisReply>(name: string, keys?: RedisArgument[], args?: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  list(options?: RedisCommandOptions & { withCode?: boolean }): Promise<RedisReply>;
  delete(name: string, options?: RedisCommandOptions): Promise<RedisReply>;
  flush(mode?: 'ASYNC' | 'SYNC', options?: RedisCommandOptions): Promise<RedisReply>;
  dump(options?: RedisCommandOptions): Promise<RedisReply>;
  restore(payload: RedisArgument, policy?: 'APPEND' | 'FLUSH' | 'REPLACE', options?: RedisCommandOptions): Promise<RedisReply>;
  invalidate(name?: string, scope?: string): this;
  isLoaded(name: string, scope?: string): boolean;
  manifest(): RedisFunctionRecord[];
  snapshot(): Record<string, unknown>;
  close(): void;
}
export { FunctionManager as RedisFunctionManager };

export class StreamManager {
  constructor(client: RedisClient, options?: Record<string, unknown>);
  add(stream: RedisArgument, fields: Record<string, RedisArgument>, options?: Record<string, unknown>): Promise<RedisReply>;
  read(streams: Record<string, RedisArgument>, options?: Record<string, unknown>): Promise<RedisReply>;
  readGroup(group: string, consumer: string, streams: Record<string, RedisArgument>, options?: Record<string, unknown>): Promise<RedisReply>;
  ack(stream: RedisArgument, group: string, ...ids: RedisArgument[]): Promise<RedisReply>;
  process(options: Record<string, unknown>, handler: (message: unknown, context: unknown) => unknown | Promise<unknown>): unknown;
  stopAll(options?: Record<string, unknown>): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class EnterpriseStreams {
  constructor(client: RedisClient, streams?: StreamManager);
  deadLetters(stream: RedisArgument, options?: Record<string, unknown>): DeadLetterManager;
  delayed(stream: RedisArgument, options?: Record<string, unknown>): DelayedStreamQueue;
  lag(stream: RedisArgument, group: string): Promise<Record<string, unknown>>;
}
export class DeadLetterManager {
  replay(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class DelayedStreamQueue {
  schedule(payload: unknown, runAt: Date | number, options?: Record<string, unknown>): Promise<RedisReply>;
  promote(options?: Record<string, unknown>): Promise<RedisReply>;
  consume(options: Record<string, unknown>, handler: (payload: unknown, context: unknown) => unknown | Promise<unknown>): unknown;
}

export interface ClientTrackingCacheOptions {
  maxEntries?: number;
  maxBytes?: number;
  ttlMs?: number;
  mode?: 'optin' | 'optout' | 'broadcast';
}
export class ClientTrackingCache {
  constructor(client: RedisClient, options?: ClientTrackingCacheOptions);
  get(key: RedisArgument): unknown;
  set(key: RedisArgument, value: unknown, options?: { ttlMs?: number }): unknown;
  getRedis<T = RedisReply>(key: RedisArgument, options?: RedisCommandOptions): Promise<T>;
  remember<T>(key: RedisArgument, loader: () => T | Promise<T>, options?: { ttlMs?: number }): Promise<T>;
  invalidate(keys: RedisArgument | RedisArgument[]): number;
  clear(): number;
  close(): void;
  snapshot(): Record<string, unknown>;
}

export class FencedLockLease {
  readonly name: string;
  readonly token: string;
  readonly fence: number;
  readonly ttlMs: number;
  extend(ttlMs?: number): Promise<boolean>;
  release(): Promise<boolean>;
}
export class RedisPrimitives {
  constructor(client: RedisClient, options?: Record<string, unknown>);
  lock(name: string): { acquire(options?: Record<string, unknown>): Promise<FencedLockLease> };
  rateLimit(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  idempotent<T>(name: string, ttlMs: number, handler: () => T | Promise<T>): Promise<T>;
}
export class RedisLease extends FencedLockLease {}
export class DistributedPrimitives extends RedisPrimitives {}

export interface RedisClient extends Evented {
  readonly ready: boolean;
  readonly status: string;
  readonly options: RedisOptions;
  readonly scripts: ScriptManager;
  readonly streams: StreamManager;
  readonly functions: FunctionManager;
  readonly primitives: RedisPrimitives;
  readonly enterpriseStreams: EnterpriseStreams;
  readonly pubsub: PubSubManager;
  connect(): this | Promise<this>;
  connectAsync(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<this>;
  isReady(): boolean;
  isConnecting(): boolean;
  isClosed(): boolean;
  sendCommand<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  sendCommandToKey<T = RedisReply>(key: RedisArgument, args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  call<T = RedisReply>(command: string, ...args: RedisArgument[]): Promise<T>;
  command(...args: RedisArgument[]): Promise<RedisReply>;
  commandRaw<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  ping(message?: RedisArgument): Promise<RedisReply>;
  echo(value: RedisArgument): Promise<RedisReply>;
  get(key: RedisArgument): Promise<RedisReply>;
  set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): Promise<RedisReply>;
  del(...keys: RedisArgument[]): Promise<RedisReply>;
  exists(...keys: RedisArgument[]): Promise<RedisReply>;
  mget(...keys: RedisArgument[]): Promise<RedisReply>;
  mset(...entries: RedisArgument[]): Promise<RedisReply>;
  hget(key: RedisArgument, field: RedisArgument): Promise<RedisReply>;
  hset(key: RedisArgument, fieldOrObject: RedisArgument | Record<string, RedisArgument>, value?: RedisArgument): Promise<RedisReply>;
  incr(key: RedisArgument): Promise<RedisReply>;
  expire(key: RedisArgument, seconds: number): Promise<RedisReply>;
  scanIterator(options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  sscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  hscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  zscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  pipeline(commands: RedisArgument[][], options?: RedisCommandOptions): Promise<RedisReply[]>;
  pipeline(): RedisPipeline;
  multi(options?: RedisTransactionOptions): TransactionChain;
  transaction(options?: RedisTransactionOptions): TransactionChain;
  transaction<T>(handler: (tx: TransactionChain) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  withTransaction<T>(options: RedisTransactionOptions, handler: (context: { redis: RedisClient; tx: TransactionChain; attempt: number }) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  chain(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain;
  key(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain;
  subscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  subscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribe<T = RedisReply>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribeJSON<T = unknown>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  publish(channel: RedisArgument, message: RedisArgument): Promise<RedisReply>;
  publishFast(channel: RedisArgument, message: RedisArgument): boolean;
  publishJSON(channel: RedisArgument, value: unknown, options?: Record<string, unknown>): Promise<RedisReply>;
  spublish(channel: RedisArgument, message: RedisArgument, options?: RedisCommandOptions): Promise<RedisReply>;
  namespace(prefix: string, options?: RedisNamespaceOptions): RedisNamespaceClient;
  withCodec<T>(codec?: RedisCodec<T>): RedisCodecClient<T>;
  trackingCache(options?: ClientTrackingCacheOptions): ClientTrackingCache;
  duplicate(options?: RedisOptions): RedisClient;
  acquireRole(role: string, options?: Record<string, unknown>): Promise<ConnectionLease>;
  withRole<T>(role: string, handler: (client: RedisClient, lease: ConnectionLease) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  blockingClient(options?: Record<string, unknown>): Promise<ConnectionLease>;
  transactionClient(options?: Record<string, unknown>): Promise<ConnectionLease>;
  monitorClient(options?: Record<string, unknown>): Promise<ConnectionLease>;
  publisherClient(options?: RedisOptions): RedisClient;
  subscriberClient(options?: RedisOptions): RedisClient;
  capabilities(): RedisCapabilities;
  pressure(): Record<string, unknown>;
  health(): Record<string, unknown>;
  metrics(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  diagnostics(): { recent(limit?: number): unknown[]; snapshot(): Record<string, unknown>; clear(): void };
  prometheus(): string;
  runWithContext<T>(context: Record<string, unknown>, handler: () => T): T;
  drain(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<boolean>;
  close(options?: { timeoutMs?: number; drain?: boolean; signal?: AbortSignal }): Promise<void>;
  quit(): Promise<void>;
  disconnect(): void;
  destroy(): void;
}

export class RawNodeRedis implements RedisClient {
  constructor(options?: RedisOptions | string | URL);
  readonly ready: boolean;
  status: string;
  options: RedisOptions;
  scripts: ScriptManager;
  streams: StreamManager;
  functions: FunctionManager;
  primitives: RedisPrimitives;
  enterpriseStreams: EnterpriseStreams;
  pubsub: PubSubManager;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  connect(): this;
  connectAsync(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<this>;
  isReady(): boolean; isConnecting(): boolean; isClosed(): boolean;
  sendCommand<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  sendCommandToKey<T = RedisReply>(key: RedisArgument, args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  call<T = RedisReply>(command: string, ...args: RedisArgument[]): Promise<T>;
  command(...args: RedisArgument[]): Promise<RedisReply>;
  commandRaw<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  ping(message?: RedisArgument): Promise<RedisReply>; echo(value: RedisArgument): Promise<RedisReply>;
  get(key: RedisArgument): Promise<RedisReply>; set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): Promise<RedisReply>;
  del(...keys: RedisArgument[]): Promise<RedisReply>; exists(...keys: RedisArgument[]): Promise<RedisReply>;
  mget(...keys: RedisArgument[]): Promise<RedisReply>; mset(...entries: RedisArgument[]): Promise<RedisReply>;
  hget(key: RedisArgument, field: RedisArgument): Promise<RedisReply>;
  hset(key: RedisArgument, fieldOrObject: RedisArgument | Record<string, RedisArgument>, value?: RedisArgument): Promise<RedisReply>;
  incr(key: RedisArgument): Promise<RedisReply>; expire(key: RedisArgument, seconds: number): Promise<RedisReply>;
  scanIterator(options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  sscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  hscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  zscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  pipeline(commands: RedisArgument[][], options?: RedisCommandOptions): Promise<RedisReply[]>; pipeline(): RedisPipeline;
  multi(options?: RedisTransactionOptions): TransactionChain;
  transaction(options?: RedisTransactionOptions): TransactionChain;
  transaction<T>(handler: (tx: TransactionChain) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  withTransaction<T>(options: RedisTransactionOptions, handler: (context: { redis: RedisClient; tx: TransactionChain; attempt: number }) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  chain(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain; key(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain;
  subscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  subscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribe<T = RedisReply>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  psubscribeJSON<T = unknown>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  ssubscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  publish(channel: RedisArgument, message: RedisArgument): Promise<RedisReply>; publishFast(channel: RedisArgument, message: RedisArgument): boolean;
  publishJSON(channel: RedisArgument, value: unknown, options?: Record<string, unknown>): Promise<RedisReply>;
  spublish(channel: RedisArgument, message: RedisArgument, options?: RedisCommandOptions): Promise<RedisReply>;
  namespace(prefix: string, options?: RedisNamespaceOptions): RedisNamespaceClient; withCodec<T>(codec?: RedisCodec<T>): RedisCodecClient<T>;
  trackingCache(options?: ClientTrackingCacheOptions): ClientTrackingCache; duplicate(options?: RedisOptions): RawNodeRedis;
  acquireRole(role: string, options?: Record<string, unknown>): Promise<ConnectionLease>;
  withRole<T>(role: string, handler: (client: RedisClient, lease: ConnectionLease) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  blockingClient(options?: Record<string, unknown>): Promise<ConnectionLease>; transactionClient(options?: Record<string, unknown>): Promise<ConnectionLease>; monitorClient(options?: Record<string, unknown>): Promise<ConnectionLease>;
  publisherClient(options?: RedisOptions): RawNodeRedis; subscriberClient(options?: RedisOptions): RawNodeRedis;
  capabilities(): RedisCapabilities; pressure(): Record<string, unknown>; health(): Record<string, unknown>; metrics(): Record<string, unknown>; snapshot(): Record<string, unknown>;
  diagnostics(): { recent(limit?: number): unknown[]; snapshot(): Record<string, unknown>; clear(): void }; prometheus(): string;
  runWithContext<T>(context: Record<string, unknown>, handler: () => T): T;
  drain(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<boolean>;
  close(options?: { timeoutMs?: number; drain?: boolean; signal?: AbortSignal }): Promise<void>; quit(): Promise<void>; disconnect(): void; destroy(): void;
}

export class IoRedisAdapter extends RawNodeRedis {}

export class RedisCluster implements RedisClient {
  constructor(startupNodes: Array<string | RedisEndpoint>, options?: RedisOptions);
  readonly ready: boolean;
  status: string; options: RedisOptions; topology: ClusterTopology | null;
  scripts: ScriptManager; streams: StreamManager; functions: FunctionManager; primitives: RedisPrimitives; enterpriseStreams: EnterpriseStreams; pubsub: PubSubManager;
  on(event: string | symbol, listener: (...args: any[]) => void): this; once(event: string | symbol, listener: (...args: any[]) => void): this; off(event: string | symbol, listener: (...args: any[]) => void): this; emit(event: string | symbol, ...args: any[]): boolean;
  connect(): Promise<this>; connectAsync(): Promise<this>; isReady(): boolean; isConnecting(): boolean; isClosed(): boolean;
  sendCommand<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>; sendCommandToKey<T = RedisReply>(key: RedisArgument, args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  call<T = RedisReply>(command: string, ...args: RedisArgument[]): Promise<T>; command<T = RedisReply>(command: string, ...args: RedisArgument[]): Promise<T>; commandRaw<T = RedisReply>(args: RedisArgument[], options?: RedisCommandOptions): Promise<T>;
  ping(message?: RedisArgument): Promise<RedisReply>; echo(value: RedisArgument): Promise<RedisReply>; get(key: RedisArgument): Promise<RedisReply>; set(key: RedisArgument, value: RedisArgument, ...args: RedisArgument[]): Promise<RedisReply>; del(...keys: RedisArgument[]): Promise<RedisReply>; exists(...keys: RedisArgument[]): Promise<RedisReply>; mget(...keys: RedisArgument[]): Promise<RedisReply>; mset(...entries: RedisArgument[]): Promise<RedisReply>; hget(key: RedisArgument, field: RedisArgument): Promise<RedisReply>; hset(key: RedisArgument, fieldOrObject: RedisArgument | Record<string, RedisArgument>, value?: RedisArgument): Promise<RedisReply>; incr(key: RedisArgument): Promise<RedisReply>; expire(key: RedisArgument, seconds: number): Promise<RedisReply>;
  scanIterator(options?: Record<string, unknown>): AsyncIterable<RedisReply>; sscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>; hscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>; zscanIterator(key: RedisArgument, options?: Record<string, unknown>): AsyncIterable<RedisReply>;
  pipeline(commands: RedisArgument[][], options?: RedisCommandOptions): Promise<RedisReply[]>; pipeline(): RedisPipeline;
  multi(options?: RedisTransactionOptions): TransactionChain; transaction(options?: RedisTransactionOptions): TransactionChain; transaction<T>(handler: (tx: TransactionChain) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  withTransaction<T>(options: RedisTransactionOptions, handler: (context: { redis: RedisClient; tx: TransactionChain; attempt: number }) => T | Promise<T>): Promise<T | RedisReply[] | null>;
  chain(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain; key(key: RedisArgument, options?: KeyMutationOptions): KeyMutationChain;
  subscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle; subscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle; psubscribe<T = RedisReply>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle; psubscribeJSON<T = unknown>(patterns: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle; ssubscribe<T = RedisReply>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle; ssubscribeJSON<T = unknown>(channels: RedisArgument | RedisArgument[], handler: PubSubHandler<T>, options?: Record<string, unknown>): SubscriptionHandle;
  publish(channel: RedisArgument, message: RedisArgument): Promise<RedisReply>; publishFast(channel: RedisArgument, message: RedisArgument): boolean; publishJSON(channel: RedisArgument, value: unknown, options?: Record<string, unknown>): Promise<RedisReply>; spublish(channel: RedisArgument, message: RedisArgument, options?: RedisCommandOptions): Promise<RedisReply>;
  namespace(prefix: string, options?: RedisNamespaceOptions): RedisNamespaceClient; withCodec<T>(codec?: RedisCodec<T>): RedisCodecClient<T>; trackingCache(options?: ClientTrackingCacheOptions): ClientTrackingCache; duplicate(options?: RedisOptions): RedisClient;
  acquireRole(role: string, options?: Record<string, unknown>): Promise<ConnectionLease>; withRole<T>(role: string, handler: (client: RedisClient, lease: ConnectionLease) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>; blockingClient(options?: Record<string, unknown>): Promise<ConnectionLease>; transactionClient(options?: Record<string, unknown>): Promise<ConnectionLease>; monitorClient(options?: Record<string, unknown>): Promise<ConnectionLease>; publisherClient(options?: RedisOptions): RedisClient; subscriberClient(options?: RedisOptions): RedisClient;
  capabilities(): RedisCapabilities; pressure(): Record<string, unknown>; health(): Record<string, unknown>; metrics(): Record<string, unknown>; snapshot(): Record<string, unknown>; diagnostics(): { recent(limit?: number): unknown[]; snapshot(): Record<string, unknown>; clear(): void }; prometheus(): string; runWithContext<T>(context: Record<string, unknown>, handler: () => T): T;
  drain(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<boolean>; close(options?: { timeoutMs?: number; drain?: boolean; signal?: AbortSignal }): Promise<void>; quit(): Promise<void>; disconnect(): void; destroy(): void;
  refreshTopology(options?: Record<string, unknown>): Promise<ClusterTopology>;
  forEachNode<T>(handler: (client: RawNodeRedis, node: unknown) => T | Promise<T>, options?: { roles?: string[] }): Promise<T[]>;
  mgetAcrossSlots(keys: RedisArgument[], options?: RedisCommandOptions): Promise<RedisReply[]>;
  existsAcrossSlots(keys: RedisArgument[], options?: RedisCommandOptions): Promise<number>;
  delAcrossSlots(keys: RedisArgument[], options?: RedisCommandOptions): Promise<number>;
  unlinkAcrossSlots(keys: RedisArgument[], options?: RedisCommandOptions): Promise<number>;
}

export class RedisSentinel extends RawNodeRedis {
  constructor(sentinels: Array<string | RedisEndpoint>, masterName: string, options?: RedisOptions);
  readonly sentinels: Array<string | RedisEndpoint>;
  readonly masterName: string;
  readonly topology: SentinelTopology;
  refreshTopology(options?: Record<string, unknown>): Promise<RedisEndpoint>;
}

export class RedisConnection implements Evented {
  constructor(options?: RedisOptions);
  status: string; options: RedisOptions; writeOnly: boolean;
  on(event: string | symbol, listener: (...args: any[]) => void): this; once(event: string | symbol, listener: (...args: any[]) => void): this; off(event: string | symbol, listener: (...args: any[]) => void): this; emit(event: string | symbol, ...args: any[]): boolean;
  connect(): this; connectAsync(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<this>; reconnect(options?: Record<string, unknown>): this;
  submit(envelope: unknown): Record<string, unknown>; write(parts: Uint8Array | Uint8Array[]): boolean;
  isReady(): boolean; isConnecting(): boolean; isClosed(): boolean; endpoint(): Record<string, unknown>; capabilities(): Record<string, unknown>;
  whenWritable(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<boolean>; drain(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<boolean>;
  close(options?: { timeoutMs?: number; drain?: boolean }): Promise<void>; disconnect(): void; destroy(): void;
  pressure(): Record<string, unknown>; health(): Record<string, unknown>; metrics(): Record<string, unknown>; snapshot(): Record<string, unknown>;
}
export class RedisConnectionError extends RawNodeRedisError {}
export const REDIS_CONNECTION_STATUS: Readonly<Record<string, string>>;

export class ClusterTopology {
  readonly generation: number; readonly complete: boolean; readonly createdAt: number;
  route(slot: number): unknown; node(id: string): unknown; masters(): unknown[]; replicas(): unknown[]; snapshot(): Record<string, unknown>;
}
export class SentinelTopology implements Evented {
  readonly generation: number; readonly current: RedisEndpoint | null;
  on(event: string | symbol, listener: (...args: any[]) => void): this; once(event: string | symbol, listener: (...args: any[]) => void): this; off(event: string | symbol, listener: (...args: any[]) => void): this; emit(event: string | symbol, ...args: any[]): boolean;
  resolve(options?: Record<string, unknown>): Promise<RedisEndpoint>; start(): Promise<this>; stop(): Promise<void>; snapshot(): Record<string, unknown>;
}

export class RedisConfiguration {
  constructor(input?: RedisOptions | string | URL);
  readonly value: Readonly<RedisOptions>; readonly profile: RedisProfile; readonly driver: string; readonly endpoint: Readonly<Record<string, unknown>>;
  safe(): Readonly<RedisOptions>; toJSON(): Readonly<RedisOptions>;
  static validate(input?: RedisOptions | string | URL): { ok: boolean; errors: Array<{ code: string; message: string }>; options: RedisOptions | null };
}
export function normalizeRedisOptions(input?: RedisOptions | string | URL): RedisOptions;
export function parseRedisEndpoint(input: RedisOptions | string | URL, defaults?: RedisOptions): RedisOptions;
export function validateRedisOptions(input?: RedisOptions | string | URL): { ok: boolean; errors: Array<{ code: string; message: string }>; options: RedisOptions | null };
export function safeRedisOptions(input?: RedisOptions | string | URL): RedisOptions;

export interface RedisDoctorCheck { id: string; status: 'pass' | 'warn' | 'fail' | 'skip'; summary: string; details?: unknown; durationMs: number; error?: RedisErrorShape }
export interface RedisDoctorReport {
  schemaVersion: number; ok: boolean; status: 'pass' | 'warn' | 'fail'; startedAt: string; finishedAt: string; durationMs: number;
  profile?: string; driver?: string; configuration: RedisOptions | null; checks: RedisDoctorCheck[];
  summary: { passed: number; warnings: number; failed: number; skipped: number }; capabilities: RedisCapabilities | null; health: Record<string, unknown> | null;
}
export class RedisDoctor {
  constructor(options?: { client?: RedisClient; timeoutMs?: number; signal?: AbortSignal; writeProbe?: boolean; redis?: RedisOptions });
  run(input?: RedisOptions | string | URL): Promise<RedisDoctorReport>;
}
export function runRedisDoctor(input?: RedisOptions | string | URL, options?: ConstructorParameters<typeof RedisDoctor>[0]): Promise<RedisDoctorReport>;
export function formatDoctorReport(report: RedisDoctorReport, options?: { json?: boolean }): string;

export function createClient(input?: RedisOptions | string | URL, overrides?: RedisOptions): RawNodeRedis | RedisCluster | RedisSentinel;
export function createCluster(nodes: Array<string | RedisEndpoint>, options?: RedisOptions): RedisCluster;
export function createSentinel(sentinels: Array<string | RedisEndpoint>, masterName: string, options?: RedisOptions): RedisSentinel;
export default createClient;

export function wrapRedisError(error: unknown, options?: Partial<RedisErrorShape>): RawNodeRedisError;
export function deliveryError(message: string, delivery: RedisDelivery, options?: Partial<RedisErrorShape>): RedisDeliveryError;

export { RedisMetrics, FlightRecorder, RedisObservability, RedisHealth, RedisContext, redisContext, formatPrometheus } from './observability.js';
