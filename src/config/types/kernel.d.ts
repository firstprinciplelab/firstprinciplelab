import type { ConfigCompatibilityProfile, ConfigTree } from './core.js';
import type { SchemaDefinition } from './schema.js';
export class ConfigKernel {
  constructor(options?: Record<string, unknown>);
  readonly profile: ConfigCompatibilityProfile;
  readonly state: string;
  configure(options?: Record<string, unknown>): this;
  current(): ConfigTree;
  snapshot(options?: { raw?: boolean; redacted?: boolean }): ConfigTree;
  version(): number;
  hash(): string;
  generation(): number;
  get(path: string, fallback?: unknown, context?: Record<string, unknown>): unknown;
  require(path: string, context?: Record<string, unknown>): unknown;
  has(path: string, context?: Record<string, unknown>): boolean;
  view(namespace?: string, context?: Record<string, unknown>): unknown;
  defineSchema(namespace: string, schema: SchemaDefinition, options?: Record<string, unknown>): this;
  prepare(candidate: ConfigTree, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  prepareSync(candidate: ConfigTree, options?: Record<string, unknown>): Record<string, unknown>;
  commit(candidate: ConfigTree, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  commitSync(candidate: ConfigTree, options?: Record<string, unknown>): Record<string, unknown>;
  transaction(options?: Record<string, unknown>): ConfigTransaction;
  subscribe(pattern: string, listener: Function, options?: Record<string, unknown>): () => void;
  withContext<T>(context: Record<string, unknown>, callback: () => T): T;
  forTenant(tenantId: string, context?: Record<string, unknown>): unknown;
  forRequest(request: unknown): unknown;
  rollback(version: number, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(): Record<string, unknown>;
  metricsText(prefix?: string): string;
  close(): Promise<this>;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
}
export class ConfigSnapshot { readonly version: number; readonly hash: string; readonly previousHash: string | null; readonly value: ConfigTree; clone(): ConfigTree; describe(): Record<string, unknown> }
export class SnapshotCell { constructor(options?: Record<string, unknown>); read(): ConfigTree; commit(candidate: ConfigTree, options?: Record<string, unknown>): Record<string, unknown>; rollback(version: number, options?: Record<string, unknown>): Record<string, unknown> }
export class ConfigView { get(path: string, fallback?: unknown): unknown; require(path: string): unknown; has(path: string): boolean }
export class ConfigTransaction { readonly state: string; set(path: string, value: unknown): this; merge(value: ConfigTree, path?: string): this; delete(path: string): this; get(path: string, fallback?: unknown): unknown; has(path: string): boolean; diff(options?: unknown): unknown; dryRun(): unknown; rollback(): this; commit(options?: unknown): Promise<unknown> }
export const CONFIG_KERNEL_STATES: Readonly<Record<string, string>>;
