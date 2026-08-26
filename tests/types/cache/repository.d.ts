import type { CacheConsistency, CacheDuration } from './config.js';

export interface CacheRepositoryContext {
  readonly tenant: string | null;
  readonly namespace: string | null;
  readonly prefix: string;
  readonly tags: readonly string[];
  readonly ttl?: CacheDuration;
  readonly swr: Readonly<Record<string, unknown>> | null;
  readonly jitter?: CacheDuration | string;
  readonly codec: string | null;
  readonly consistency: CacheConsistency | null;
  readonly durability: string | null;
  readonly failurePolicy: 'open' | 'closed';
  readonly timeoutMs: number | null;
  readonly signal: AbortSignal | null;
  readonly l2: boolean;
  readonly bypass: boolean;
}

export interface CacheReadOptions {
  allowStale?: boolean;
  quiet?: boolean;
  touch?: boolean;
  l2?: boolean;
  bypass?: boolean;
  readRepair?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  consistency?: CacheConsistency;
  staleIfError?: boolean | CacheDuration;
  [key: string]: unknown;
}

export interface CacheWriteOptions extends CacheReadOptions {
  waitL2?: boolean;
  emit?: boolean;
  jitter?: CacheDuration | string;
  swr?: Record<string, unknown> | null;
  codec?: string;
  negative?: boolean;
  cacheUndefined?: boolean;
  invalidate?: boolean;
}

export interface CacheResult<T = unknown> {
  hit: boolean;
  value?: T;
  source?: 'l1' | 'l2' | 'producer' | 'stale' | 'negative' | 'bypass' | 'error' | string;
  stale?: boolean;
  negative?: boolean;
  expired?: boolean;
  available?: boolean;
  ageMs?: number;
  ttlMs?: number;
  staleTtlMs?: number;
  freshUntil?: number;
  staleUntil?: number;
  writtenAt?: number;
  key?: string | Uint8Array;
  logicalKey?: unknown;
  codec?: string | number;
  [key: string]: unknown;
}

export interface CacheRememberOptions extends CacheWriteOptions {
  lock?: boolean | Record<string, unknown>;
  wait?: CacheDuration;
  lockTtl?: CacheDuration;
  cacheMissing?: boolean;
  negativeTtl?: CacheDuration;
  cacheNull?: boolean;
}

export interface CacheLeaseLike {
  readonly key: string;
  readonly owner: string;
  readonly acquired: boolean;
  readonly lost: boolean;
  readonly fencingToken: number | null;
  acquire(ttl?: CacheDuration | null): Promise<boolean>;
  release(): Promise<boolean>;
  extend(ttl?: CacheDuration | null): Promise<boolean>;
  block<T = unknown>(wait?: CacheDuration, fn?: ((lease: CacheLeaseLike) => T | Promise<T>) | null, options?: Record<string, unknown>): Promise<T | boolean>;
  run<T = unknown>(fn: (lease: CacheLeaseLike) => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  remainingMs(): Promise<number>;
}

export declare class CacheRepository<T = unknown> {
  constructor(manager: unknown, storeName?: string | null, context?: Partial<CacheRepositoryContext>);
  readonly manager: unknown;
  readonly storeName: string;
  readonly context: CacheRepositoryContext;
  readonly cache: unknown;
  clone(patch?: Record<string, unknown>): CacheRepository<T>;
  store(name: string): CacheRepository<T>;
  tenant(id: unknown): CacheRepository<T>;
  forTenant(id: unknown): CacheRepository<T>;
  forCurrentContext(options?: { namespace?: boolean; tags?: boolean; signal?: boolean }): CacheRepository<T>;
  forCurrentTenant(): CacheRepository<T>;
  namespace(name: unknown): CacheRepository<T>;
  ns(name: unknown): CacheRepository<T>;
  within(name: unknown): CacheRepository<T>;
  prefix(prefix: string): CacheRepository<T>;
  withPrefix(prefix: string): CacheRepository<T>;
  tags(tags: string | readonly string[]): CacheRepository<T>;
  withTags(tags: string | readonly string[]): CacheRepository<T>;
  tag(tag: string): CacheRepository<T>;
  withoutTags(tags: string | readonly string[]): CacheRepository<T>;
  untagged(): CacheRepository<T>;
  ttl(value: CacheDuration): CacheRepository<T>;
  expiresIn(value: CacheDuration): CacheRepository<T>;
  swr(value: CacheDuration | Record<string, unknown> | null): CacheRepository<T>;
  staleFor(value: CacheDuration): CacheRepository<T>;
  jitter(value: CacheDuration | string): CacheRepository<T>;
  codec(name: string | null): CacheRepository<T>;
  consistency(policy: CacheConsistency | null): CacheRepository<T>;
  durability(policy: string | null): CacheRepository<T>;
  failOpen(): CacheRepository<T>;
  failClosed(): CacheRepository<T>;
  timeout(value: CacheDuration | null): CacheRepository<T>;
  signal(signal: AbortSignal | null): CacheRepository<T>;
  onlyL1(): CacheRepository<T>;
  bypass(enabled?: boolean): CacheRepository<T>;
  key(key: unknown): Promise<string>;
  legacyKey(key: unknown): Promise<string>;
  ttlSeconds(value?: CacheDuration, fallback?: number): number;
  get<V = T>(key: unknown, options?: CacheReadOptions): Promise<V | undefined>;
  getWithMeta<V = T>(key: unknown, options?: CacheReadOptions): Promise<CacheResult<V>>;
  getEntry<V = T>(key: unknown, options?: CacheReadOptions): Promise<CacheResult<V>>;
  put<V = T>(key: unknown, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  set<V = T>(key: unknown, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  forever<V = T>(key: unknown, value: V, options?: CacheWriteOptions): Promise<boolean>;
  remember<V = T>(key: unknown, ttl: CacheDuration, fetcher: () => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  remember<V = T>(key: unknown, fetcher: () => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  rememberForever<V = T>(key: unknown, fetcher: () => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  flexible<V = T>(key: unknown, ttl: CacheDuration, staleFor: CacheDuration, fetcher: () => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  rememberNullable<V = T>(key: unknown, ttl: CacheDuration, fetcher: () => V | null | Promise<V | null>, options?: CacheRememberOptions): Promise<V | null>;
  rememberMissing<V = T>(key: unknown, ttl: CacheDuration, fetcher: () => V | null | undefined | Promise<V | null | undefined>, options?: CacheRememberOptions): Promise<V | undefined>;
  rememberMany<V = T>(entries: Record<string, (() => V | Promise<V>)> | Map<unknown, () => V | Promise<V>>, ttl?: CacheDuration, options?: CacheRememberOptions): Promise<Record<string, V>>;
  refresh<V = T>(key: unknown, ttl: CacheDuration, fetcher: () => V | Promise<V>, options?: CacheRememberOptions): Promise<V>;
  warm<V = T>(entries: Record<string, (() => V | Promise<V>)> | Map<unknown, () => V | Promise<V>>, ttl?: CacheDuration, options?: CacheRememberOptions): Promise<Record<string, V>>;
  memoize<A extends readonly unknown[], R>(fn: (...args: A) => R | Promise<R>, options?: Record<string, unknown>): (...args: A) => Promise<Awaited<R>>;
  has(key: unknown, options?: CacheReadOptions): Promise<boolean>;
  forget(key: unknown, options?: CacheWriteOptions): Promise<boolean>;
  del(key: unknown, options?: CacheWriteOptions): Promise<boolean>;
  delete(key: unknown, options?: CacheWriteOptions): Promise<boolean>;
  pull<V = T>(key: unknown, fallback?: V, options?: CacheWriteOptions): Promise<V | undefined>;
  touch(key: unknown, ttl: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  persist(key: unknown, options?: CacheWriteOptions): Promise<boolean>;
  ttlOf(key: unknown): Promise<number>;
  ttlMs(key: unknown): Promise<number>;
  expiresAt(key: unknown): Promise<number | null>;
  many<V = T>(keys: Iterable<unknown>, options?: CacheReadOptions): Promise<Record<string, V | undefined>>;
  getMany<V = T>(keys: Iterable<unknown>, options?: CacheReadOptions): Promise<Record<string, V | undefined>>;
  putMany<V = T>(entries: Record<string, V> | Map<unknown, V> | readonly (readonly [unknown, V])[], ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  setMany<V = T>(entries: Record<string, V> | Map<unknown, V> | readonly (readonly [unknown, V])[], ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  delMany(keys: Iterable<unknown>, options?: CacheWriteOptions): Promise<number>;
  deleteMany(keys: Iterable<unknown>, options?: CacheWriteOptions): Promise<number>;
  increment(key: unknown, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  decrement(key: unknown, amount?: number, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<number>;
  compareAndSet<V = T>(key: unknown, expected: V, next: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  setIfAbsent<V = T>(key: unknown, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<boolean>;
  swap<V = T>(key: unknown, value: V, ttl?: CacheDuration, options?: CacheWriteOptions): Promise<V | undefined>;
  flushTags(tags?: string | readonly string[]): Promise<Record<string, number>>;
  flushNamespace(namespace?: string | null): Promise<Record<string, unknown>>;
  flush(): Promise<Record<string, unknown>>;
  lock(key: unknown, ttl?: CacheDuration, options?: Record<string, unknown>): CacheLeaseLike;
  stats(): Record<string, unknown>;
  metrics(): Record<string, unknown>;
  health(): Record<string, unknown>;
  info(options?: Record<string, unknown>): Record<string, unknown>;
  prometheus(prefix?: string, labels?: Record<string, string | number>): string;
  inspect(key: unknown, options?: CacheReadOptions): Promise<Record<string, unknown>>;
  explain(key: unknown): Promise<Record<string, unknown>>;
}
