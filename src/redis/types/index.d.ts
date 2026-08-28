export type RedisArgument = string | number | bigint | boolean | Uint8Array | null | undefined;
export type RedisCommand = readonly RedisArgument[];
export type RedisProfileName = 'compat' | 'enterprise' | 'production' | 'strict' | 'test';
export type RedisExecutionDomain = 'shared' | 'blocking' | 'transaction' | 'subscriber' | 'monitor' | 'bootstrap' | 'tracking' | 'cluster-internal' | 'admin';

export interface RedisCommandOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  acquireTimeoutMs?: number;
  dedicated?: boolean;
  role?: string;
  routeBy?: RedisArgument;
  routeKey?: RedisArgument;
  unknownClusterKeys?: 'fallback' | 'reject' | 'none';
  [key: string]: unknown;
}

export interface RedisClientOptions {
  profile?: RedisProfileName | 'legacy' | 'v1' | 'prod' | ({ name?: RedisProfileName } & Record<string, unknown>);
  driver?: 'standalone' | 'cluster' | 'sentinel' | string;
  url?: string | URL;
  host?: string;
  port?: number;
  path?: string;
  database?: number;
  db?: number;
  username?: string;
  password?: string;
  protocol?: 2 | 3 | 'RESP2' | 'RESP3';
  tls?: boolean | Record<string, unknown>;
  autoConnect?: boolean;
  lazyConnect?: boolean;
  nodes?: unknown[];
  sentinels?: unknown[];
  masterName?: string;
  commandPolicy?: Record<string, unknown>;
  observability?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RedisCommandMetadata {
  readonly name: string;
  readonly known: boolean;
  readonly module: string | null;
  readonly access: string;
  readonly executionDomain: RedisExecutionDomain;
  readonly readOnly: boolean;
  readonly write: boolean;
  readonly blocking: boolean;
  readonly dangerous: boolean;
  readonly connectionScoped: boolean;
  readonly idempotent: boolean;
  readonly nonIdempotent: boolean;
  readonly retryClass: string;
}

export class RedisEventEmitter {
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
}

export class RawNodeRedis extends RedisEventEmitter {
  constructor(options?: RedisClientOptions | string | URL);
  readonly options: RedisClientOptions;
  readonly status: string;
  readonly scripts: ScriptManager;
  readonly streams: StreamManager;
  readonly functions: FunctionManager;
  readonly primitives: RedisPrimitives;
  connect(): this;
  connectAsync(): Promise<this>;
  isReady(): boolean;
  sendCommand<T = unknown>(args: RedisCommand, options?: RedisCommandOptions): Promise<T>;
  pipeline(commands: RedisCommand[], options?: RedisCommandOptions): Promise<unknown[]>;
  pipeline(options?: RedisCommandOptions): any;
  multi(options?: Record<string, unknown>): TransactionChain;
  transaction(options?: Record<string, unknown>): TransactionChain;
  subscribe(channels: RedisArgument | RedisArgument[], handler: (...args: any[]) => unknown, options?: Record<string, unknown>): any;
  psubscribe(patterns: RedisArgument | RedisArgument[], handler: (...args: any[]) => unknown, options?: Record<string, unknown>): any;
  ssubscribe(channels: RedisArgument | RedisArgument[], handler: (...args: any[]) => unknown, options?: Record<string, unknown>): any;
  publish(channel: RedisArgument, message: RedisArgument): Promise<number>;
  close(options?: Record<string, unknown>): Promise<void>;
  disconnect(options?: Record<string, unknown>): void;
  destroy(error?: Error): void;
  metrics(): Record<string, unknown>;
  health(): Record<string, unknown>;
  [command: string]: any;
}

export { RawNodeRedis as Redis };
export class IoRedisAdapter extends RawNodeRedis {}
export class RedisCluster extends RedisEventEmitter {
  constructor(nodes: unknown[], options?: RedisClientOptions);
  readonly options: RedisClientOptions;
  readonly status: string;
  connect(): Promise<this>;
  isReady(): boolean;
  sendCommand<T = unknown>(args: RedisCommand, options?: RedisCommandOptions): Promise<T>;
  pipeline(commands: RedisCommand[], options?: RedisCommandOptions): Promise<unknown[]>;
  multi(options?: Record<string, unknown>): TransactionChain;
  close(options?: Record<string, unknown>): Promise<void>;
  [command: string]: any;
}
export { RedisCluster as Cluster };
export class RedisSentinel extends RawNodeRedis {
  constructor(sentinels: unknown[], masterName: string, options?: RedisClientOptions);
}
export { RedisSentinel as Sentinel };

export function createClient(options?: RedisClientOptions | string | URL, overrides?: RedisClientOptions): IoRedisAdapter | RedisCluster | RedisSentinel;
export function createCluster(nodes: unknown[], options?: RedisClientOptions): RedisCluster;
export function createSentinel(sentinels: unknown[], masterName: string, options?: RedisClientOptions): RedisSentinel;
export default createClient;

export class RedisConnection extends RedisEventEmitter { constructor(options?: RedisClientOptions); }
export { RedisConnection as Connection };
export class RedisConnectionError extends Error { code?: string; }
export const REDIS_CONNECTION_STATUS: Readonly<Record<string, string>>;
export class KeyMutationChain { [key: string]: any; }
export class TransactionChain { [key: string]: any; exec(options?: RedisCommandOptions): Promise<unknown>; }
export class ScriptManager { [key: string]: any; }
export class StreamManager { [key: string]: any; }
export class FunctionManager { [key: string]: any; }
export { FunctionManager as RedisFunctionManager };
export class RedisPrimitives { [key: string]: any; }
export class FencedLockLease { [key: string]: any; }
export class DistributedPrimitives { [key: string]: any; }
export class RedisLease { [key: string]: any; }
export class EnterpriseStreams { [key: string]: any; }
export class DeadLetterManager { [key: string]: any; }
export class DelayedStreamQueue { [key: string]: any; }
export class RedisCodecClient { [key: string]: any; }
export class RedisNamespaceClient { [key: string]: any; }
export { RedisNamespaceClient as RedisNamespace };
export const codecs: Readonly<Record<string, unknown>>;
export class ClientTrackingCache { [key: string]: any; }
export class PubSubManager { [key: string]: any; }
export class ConnectionPool { [key: string]: any; }
export class ConnectionLease { [key: string]: any; }
export class ClusterTopology { [key: string]: any; }
export class SentinelTopology { [key: string]: any; }
export class RedisRoleManager { [key: string]: any; }
export { RedisRoleManager as RoleManager };

export class RedisConfiguration {
  constructor(input?: RedisClientOptions);
  readonly profile: RedisProfileName;
  readonly driver: string;
  readonly value: Readonly<RedisClientOptions>;
  safe(): Readonly<RedisClientOptions>;
  toJSON(): Readonly<RedisClientOptions>;
  static validate(input?: RedisClientOptions): { ok: boolean; errors: unknown[]; options: RedisClientOptions | null };
}
export { RedisConfiguration as Configuration };
export function normalizeRedisOptions(input?: RedisClientOptions | string | URL): RedisClientOptions;
export function parseRedisEndpoint(input: unknown, defaults?: RedisClientOptions): RedisClientOptions;
export function validateRedisOptions(input?: RedisClientOptions): { ok: boolean; errors: unknown[]; options: RedisClientOptions | null };
export function safeRedisOptions(input?: RedisClientOptions): RedisClientOptions;

export const REDIS_COMPATIBILITY_PROFILES: Readonly<Record<RedisProfileName, Readonly<Record<string, unknown>>>>;
export const REDIS_PROFILE_ALIASES: Readonly<Record<string, RedisProfileName>>;
export function normalizeRedisProfileName(value?: unknown): RedisProfileName;
export function resolveRedisCompatibilityProfile(profile?: RedisClientOptions['profile'], overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export const resolveCompatibilityProfile: typeof resolveRedisCompatibilityProfile;

export interface RedisCommandCatalogueEntry {
  readonly name: string;
  readonly module: string;
  readonly access: string | ((args: RedisCommand) => string);
  readonly executionDomain: RedisExecutionDomain | ((args: RedisCommand) => RedisExecutionDomain);
  readonly keySpec: Readonly<Record<string, unknown>>;
  readonly redaction: Readonly<Record<string, unknown>>;
}
export const REDIS_COMMAND_CATALOGUE_VERSION: string;
export const REDIS_COMMAND_CATALOGUE: Readonly<Record<string, unknown>>;
export function getCommandCatalogueEntry(input: RedisCommand | RedisArgument): RedisCommandCatalogueEntry | null;
export function hasCommandCatalogueEntry(input: RedisCommand | RedisArgument): boolean;
export function listCommandCatalogueEntries(options?: { module?: string }): readonly RedisCommandCatalogueEntry[];
export function commandCatalogueSnapshot(): Readonly<Record<string, unknown>>;
export function validateCommandCatalogue(options?: { throw?: boolean }): Readonly<{ ok: boolean; commandCount: number; aliasCount: number; issueCount: number; issues: readonly unknown[] }>;

export class RawNodeRedisError extends Error { code: string; command?: string; delivery?: string; ambiguous: boolean; details?: unknown; toJSON(): Record<string, unknown>; }
export class RedisConfigurationError extends RawNodeRedisError {}
export class RedisCommandError extends RawNodeRedisError {}
export class RedisCommandPolicyError extends RedisCommandError {}
export class RedisTimeoutError extends RedisCommandError {}
export class RedisAbortError extends RedisCommandError {}
export class RedisDeliveryError extends RedisCommandError {}
export class RedisTopologyError extends RawNodeRedisError {}
export class RedisPoolError extends RawNodeRedisError {}
export class RedisDoctorError extends RawNodeRedisError {}

export class RedisMetrics { [key: string]: any; }
export class RedisHealth { [key: string]: any; }
export class FlightRecorder { [key: string]: any; }
export class RedisObservability { [key: string]: any; }
export function formatPrometheus(...args: any[]): string;
export class RedisDoctor { [key: string]: any; }
export { RedisDoctor as Doctor };
export function runRedisDoctor(...args: any[]): Promise<Record<string, unknown>>;
export function formatDoctorReport(...args: any[]): string;
