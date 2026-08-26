import type { CacheDuration } from './config.js';
import type { CacheRepository } from './repository.js';

export interface RouteCacheOptions {
  store?: string;
  ttl?: CacheDuration;
  staleFor?: CacheDuration;
  namespace?: string;
  tenant?: unknown | ((context: any) => unknown | Promise<unknown>);
  tags?: Array<string | ((context: any) => unknown | Promise<unknown>)>;
  key?: unknown | ((context: any) => unknown | Promise<unknown>);
  methods?: Iterable<string>;
  statusCodes?: Iterable<number>;
  statuses?: Iterable<number>;
  maxBodyBytes?: number;
  maxBytes?: number;
  vary?: Array<string | ((context: any) => Record<string, unknown> | void)>;
  allowAuthenticated?: boolean;
  allowAuthorization?: boolean;
  allowCookies?: boolean;
  allowSetCookie?: boolean;
  allowPrivate?: boolean;
  allowUnkeyedVary?: boolean;
  cacheNdjson?: boolean;
  respectRequestNoCache?: boolean;
  headerAllowlist?: string[];
  headerDenylist?: string[];
  headers?: { allow?: string[]; deny?: string[] };
  cacheHeader?: string | false;
  ageHeader?: string | false;
  failurePolicy?: 'open' | 'closed';
  codec?: string;
  [key: string]: unknown;
}

export declare function createRouteCacheMiddleware(managerOrRepository: unknown, options?: RouteCacheOptions): (req: any, res: any, next: () => unknown) => Promise<unknown>;

export interface ViewCacheRegistration {
  repository: CacheRepository;
  fragment(key: unknown, ttl: CacheDuration, render: () => unknown | Promise<unknown>, options?: Record<string, unknown>): Promise<unknown>;
  forget(key: unknown): Promise<boolean>;
  flush(): Promise<unknown>;
}
export declare function registerViewCache(view: any, managerOrRepository: unknown, options?: Record<string, unknown>): ViewCacheRegistration;

export interface ModelCacheAdapter<TModel = unknown> {
  find(id: unknown, options?: Record<string, unknown>): Promise<TModel | null | undefined>;
  rememberQuery<TResult = unknown>(identity: unknown, producer: () => TResult | Promise<TResult>, options?: Record<string, unknown>): Promise<TResult>;
  invalidate(modelOrId?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  invalidateAll(options?: Record<string, unknown>): Promise<unknown>;
  install(options?: Record<string, unknown>): ModelCacheAdapter<TModel>;
  repository: CacheRepository;
}
export declare function createModelCache<TModel = unknown>(Model: any, repository: CacheRepository, options?: Record<string, unknown>): ModelCacheAdapter<TModel>;


export declare function canonicalizeRawMongoQuery(descriptor?: Record<string, unknown>): string;
export declare function createRawMongoQueryCacheKey(
  descriptor?: Record<string, unknown>,
  options?: { schemaVersion?: number; prefix?: string },
): string;
export declare function createViewFingerprint(
  descriptor?: Record<string, unknown>,
  options?: { schemaVersion?: number; compilerVersion?: number; sourceVersion?: unknown; prefix?: string; omit?: Iterable<string> },
): string;
