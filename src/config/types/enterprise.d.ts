export * from './core.js';
export * from './schema.js';
export * from './security.js';

export class ConfigError extends Error { code: string; stage?: string; path?: string; source?: string; recoverable?: boolean; details?: unknown; }
export class ConfigValidationError extends ConfigError {}
export class ConfigSecurityError extends ConfigError {}
export class ConfigPolicyError extends ConfigError {}
export class ConfigLifecycleError extends ConfigError {}
export class BoundedLRU<K = unknown, V = unknown> { constructor(max?: number); get(key: K): V | undefined; set(key: K, value: V): this; has(key: K): boolean; delete(key: K): boolean; clear(): void; readonly size: number; }
export class LifecycleController { constructor(options?: Record<string, unknown>); transition(state: string, options?: Record<string, unknown>): string; singleFlight<T>(name: string, factory: () => Promise<T>): Promise<T>; snapshot(): Record<string, unknown>; }
export class LastKnownGoodStore { constructor(options?: Record<string, unknown>); createArtifact(snapshot: object, metadata?: object): object; verify(artifact: object, options?: object): { ok: boolean; code?: string; snapshot?: object; metadata?: object }; save(snapshot: object, metadata?: object): Promise<object>; load(options?: object): Promise<{ snapshot: object; metadata: object } | null>; }
export class PluginManager { constructor(serviceOrOptions?: unknown, options?: Record<string, unknown>); use(plugin: unknown, options?: Record<string, unknown>): Promise<unknown> | unknown; useMany(...plugins: unknown[]): Promise<unknown> | unknown; remove(name: string): Promise<boolean> | boolean; list(): unknown[]; startAll(): Promise<void>; close(): Promise<void>; }
export class ConfigKernel { constructor(options?: Record<string, unknown>); readonly version: number; get(path: string, fallback?: unknown): unknown; snapshot(): object; compile(input?: object, context?: object): Promise<object>; commit(candidate: object, metadata?: object): Promise<object>; transaction(fn: Function, metadata?: object): Promise<object>; close(): Promise<void>; }
export class ConfigSnapshot { constructor(value?: object, metadata?: object); readonly value: object; readonly version: number; readonly hash: string; get(path: string, fallback?: unknown): unknown; toJSON(): object; }
export class ConfigTransaction { set(path: string, value: unknown): this; merge(value: object): this; delete(path: string): this; commit(metadata?: object): Promise<object>; rollback(): void; }
export class ConfigView { get(path: string, fallback?: unknown): unknown; require(path: string): unknown; has(path: string): boolean; snapshot(): object; }
export class SnapshotCell { constructor(snapshot?: ConfigSnapshot); get(): ConfigSnapshot; swap(snapshot: ConfigSnapshot): ConfigSnapshot; }
export class DistributedConfigCoordinator { constructor(config: unknown, transport: unknown, options?: object); start(): Promise<this>; propose(envelope: object, options?: object): Promise<object>; close(): Promise<void>; }
export class RolloutCoordinator { constructor(options?: object); }
export class ValidationWorkerPool { constructor(options?: object); run(payload: unknown, options?: object): Promise<unknown>; close(): Promise<void>; }
export class SecretManager { constructor(options?: object); register(name: string, provider: unknown, options?: object): this; resolve(ref: unknown, context?: object): Promise<unknown>; resolveTree(value: unknown, context?: object): Promise<unknown>; close(): Promise<void>; }
export function installEnterpriseRuntime(service: unknown, options?: object): unknown;
