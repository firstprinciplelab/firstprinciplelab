import type { RawNodeColors, StyleInput } from './index.js';

export interface HookOptions {
  priority?: number;
  once?: boolean;
  owner?: string;
  id?: string;
}

export type HookListener = (...args: any[]) => unknown | Promise<unknown>;

export class HookBus {
  constructor(options?: { errorPolicy?: 'throw' | 'report' | 'isolate'; maxDepth?: number }, metrics?: unknown);
  on(name: string, listener: HookListener, options?: HookOptions): () => void;
  once(name: string, listener: HookListener, options?: HookOptions): () => void;
  off(name: string, listenerOrId: HookListener | string): boolean;
  register(definition?: Record<string, HookListener>, options?: HookOptions): () => void;
  hooks(definition?: Record<string, HookListener>, options?: HookOptions): () => void;
  clear(name?: string): void;
  listeners(name: string): HookListener[];
  listenerCount(name: string): number;
  emitSync(name: string, ...args: any[]): unknown[];
  emit(name: string, ...args: any[]): Promise<unknown[]>;
  snapshot(): Record<string, unknown>;
}

export interface PluginContext {
  (value?: unknown, options?: import('./index.js').StyleApplyOptions): string;
  readonly [property: string]: any;
  readonly id: number;
  readonly name: string;
  readonly version: string;
  readonly priority: number;
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly requires: readonly string[];
  readonly options: Readonly<Record<string, unknown>>;
  readonly colors: RawNodeColors;
  readonly runtime: unknown;
  readonly config: unknown;
  readonly metrics: unknown;
  readonly hooks: HookBus;
  readonly security: unknown;
  readonly themes: unknown;
  readonly dataSources: unknown;
  terminal(...args: any[]): unknown;
  on(event: string, listener: HookListener, options?: HookOptions): () => void;
  once(event: string, listener: HookListener, options?: HookOptions): () => void;
  alias(name: string, style: StyleInput): RawNodeColors;
  defineTheme(name: string, definition: Record<string, StyleInput>, options?: Record<string, unknown>): unknown;
  registerRenderer(name: string, renderer: unknown): (() => boolean) | null;
  registerDataSource<T = unknown>(name: string, source: unknown): T;
  onDispose<T extends () => void | Promise<void>>(callback: T): T;
  disposeWith<T>(resource: T): T;
}

export interface ColorsPlugin {
  name: string;
  version?: string;
  before?: string | string[];
  after?: string | string[];
  priority?: number;
  requires?: string | string[];
  register?(context: PluginContext): unknown | (() => void | Promise<void>);
  boot?(context: PluginContext): unknown | Promise<unknown>;
  dispose?(context: PluginContext): unknown | Promise<unknown>;
}

export interface PluginRecord {
  id: number;
  name: string;
  version: string;
  state: string;
  error: null | { name: string; code?: string; message: string };
  registeredAt: number;
  disposedAt: number | null;
  priority: number;
  before: readonly string[];
  after: readonly string[];
  requires: readonly string[];
}

export interface PluginHandle {
  readonly id: number;
  readonly name: string;
  readonly version: string;
  readonly state: string;
  readonly error: unknown;
  readonly ready: Promise<PluginHandle>;
  dispose(): Promise<boolean>;
  snapshot(): PluginRecord;
}


export interface PluginPlanEntry {
  readonly name: string;
  readonly priority: number;
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly requires: readonly string[];
}

export type PluginLike = ColorsPlugin | ((context: PluginContext) => unknown);
export type PluginBatchEntry = PluginLike | readonly [PluginLike, Record<string, unknown>?] | { plugin: PluginLike; options?: Record<string, unknown> };

export class PluginManager {
  constructor(runtimeOrOptions?: unknown, options?: Record<string, unknown>);
  use(plugin: PluginLike, options?: Record<string, unknown>): PluginHandle;
  useAsync(plugin: PluginLike, options?: Record<string, unknown>): Promise<PluginHandle>;
  plan(entries?: PluginBatchEntry[], options?: Record<string, unknown>): Readonly<{ order: readonly string[]; entries: readonly PluginPlanEntry[] }>;
  useAll(entries?: PluginBatchEntry[], options?: Record<string, unknown>): Promise<readonly PluginHandle[]>;
  get(name: string): PluginHandle | null;
  has(name: string): boolean;
  list(): PluginRecord[];
  dispose(name?: string): Promise<boolean>;
  close(): Promise<void>;
}

export function createLegacyHooksFacade(bus: HookBus): Record<string, unknown>;
