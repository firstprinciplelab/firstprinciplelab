export type Duration = number | `${number}ms` | `${number}s` | `${number}m` | `${number}h`;
export type BuiltInReporterName = 'spec' | 'pretty' | 'default' | 'dot' | 'tap' | 'json' | 'ndjson' | 'junit' | 'html' | 'summary' | 'silent';
export type ReporterName = BuiltInReporterName | (string & {});
export type IsolationMode = 'file';
export type NonBlockingMode = 'off' | 'audit' | 'warn' | 'enforce' | 'framework-only' | 'all';
export type LeakMode = 'off' | 'warn' | 'fail';

export interface ModuleExportDescriptor {
  module: string;
  export?: string;
  exportName?: string;
  options?: Record<string, unknown>;
}

export interface ReporterDescriptor {
  name: ReporterName;
  options?: Record<string, unknown>;
}

export interface ConfiguredFixtureDescriptor extends ModuleExportDescriptor {
  scope?: 'run' | 'file' | 'suite' | 'test';
  timeout?: Duration;
  dependencies?: string[];
  deps?: string[];
  automatic?: boolean;
  auto?: boolean;
  override?: boolean;
}

export interface RawNodeConfiguration {
  enabled?: boolean;
  application?: string | ModuleExportDescriptor | null;
  scope?: 'run' | 'file' | 'suite' | 'test';
  timeout?: Duration;
  options?: Record<string, unknown>;
  harness?: Record<string, unknown>;
}

export interface RawNodeTestConfig {
  schemaVersion?: number;
  name?: string;
  rootDir?: string;
  roots?: string[];
  include?: string[];
  exclude?: string[];
  setupFiles?: string[];
  globalSetup?: string | ((context: LifecycleContext) => unknown | Promise<unknown>);
  globalTeardown?: string | ((context: LifecycleContext) => unknown | Promise<unknown>);
  environment?: 'node' | (string & {});
  /** Result protocol v1 is intentionally single-project. Non-empty arrays are rejected. */
  projects?: [];
  concurrency?: number | 'auto';
  testConcurrency?: number;
  isolation?: IsolationMode;
  worker?: {
    maxOldGenerationSizeMb?: number;
    maxYoungGenerationSizeMb?: number;
    stackSizeMb?: number;
    hardTimeoutMs?: Duration;
    cleanupGraceMs?: Duration;
    maxOutputBytes?: number;
    maxMessageBytes?: number;
    infrastructureRetries?: number;
  };
  timeouts?: { test?: Duration; hook?: Duration; fixture?: Duration; file?: Duration; shutdown?: Duration };
  retries?: number | { tests?: number; files?: number; delayMs?: Duration; backoff?: number; maxDelayMs?: Duration };
  bail?: boolean;
  bailMode?: 'queued' | 'all';
  failOnFlaky?: boolean;
  seed?: string | number | 'auto';
  shuffle?: boolean;
  shard?: `${number}/${number}` | { index: number; total: number } | null;
  filters?: {
    grep?: string | RegExp | null;
    invert?: boolean;
    tags?: string[];
    excludeTags?: string[];
    files?: string[];
    changed?: boolean;
    related?: string[];
    failed?: boolean;
  };
  reporters?: Array<ReporterName | ReporterDescriptor>;
  reporter?: ReporterName | ReporterDescriptor;
  reporterOptions?: Record<string, Record<string, unknown>>;
  outputDir?: string;
  colors?: { enabled?: boolean | 'auto'; module?: string | null; level?: 0 | 1 | 2 | 3; profile?: 'compat' | 'safe' | 'strict' };
  coverage?: {
    enabled?: boolean;
    include?: string[];
    exclude?: string[];
    reporters?: Array<'text' | 'json' | 'lcov' | 'html'>;
    outputDir?: string;
    thresholds?: { lines?: number; functions?: number; ranges?: number };
    changedLines?: boolean;
    includeTests?: boolean;
  };
  snapshots?: { update?: boolean; prune?: boolean; format?: 'json'; directory?: string; extension?: string; legacyRead?: boolean };
  watch?: { enabled?: boolean; debounceMs?: Duration; usePolling?: boolean; pollingIntervalMs?: Duration; impactedOnly?: boolean; clearScreen?: boolean };
  strictNonBlocking?: boolean | { mode?: NonBlockingMode; eventLoopDelayMs?: number; syncIo?: boolean; realNetwork?: boolean };
  resources?: { detectLeaks?: LeakMode; captureStacks?: boolean; ignoredTypes?: string[] };
  cache?: { enabled?: boolean; directory?: string; discovery?: boolean; durations?: boolean; failures?: boolean; results?: boolean };
  security?: {
    maxConfigDepth?: number;
    maxConfigKeys?: number;
    maxTestNameBytes?: number;
    maxAttachmentBytes?: number;
    maxSnapshotBytes?: number;
    redact?: string[];
    envAllowlist?: string[] | null;
  };
  plugins?: PluginDescriptor[];
  /** Worker-safe module descriptors only. Inline functions belong in setup files. */
  fixtures?: Record<string, string | ConfiguredFixtureDescriptor>;
  rawnode?: RawNodeConfiguration;
  diagnostics?: { enabled?: boolean; verbose?: boolean; eventHistory?: number };

  /** v0 aliases retained by the normalizer. */
  testDir?: string;
  timeout?: Duration;
  coverageThreshold?: number;
  failOnRealNetwork?: boolean;
}

export interface LifecycleContext {
  config: Readonly<RawNodeTestConfig>;
  signal: AbortSignal;
  events: unknown;
}

export type PluginInstaller = (context: PluginContext, options?: Record<string, unknown>) => unknown | Promise<unknown>;

export type PluginDescriptor =
  | string
  | RawNodeTestPlugin
  | PluginInstaller
  | {
      name?: string;
      plugin: string | RawNodeTestPlugin | PluginInstaller;
      options?: Record<string, unknown>;
      [key: string]: unknown;
    };

export interface PluginContext {
  readonly apiVersion: '1';
  readonly name: string;
  readonly options: Record<string, unknown>;
  readonly app: unknown;
  readonly application: unknown;
  readonly config: Readonly<RawNodeTestConfig>;
  readonly events: unknown;
  on(type: string, listener: (event: unknown) => unknown | Promise<unknown>, options?: Record<string, unknown>): () => boolean;
  once(type: string, listener: (event: unknown) => unknown | Promise<unknown>, options?: Record<string, unknown>): () => boolean;
  emit(type: string, payload?: unknown, context?: Record<string, unknown>): Promise<unknown>;
  addCleanup(handler: () => unknown | Promise<unknown>): void;
  onDispose(handler: () => unknown | Promise<unknown>): void;
}

export interface RawNodeTestPlugin {
  name?: string;
  pluginName?: string;
  version?: string;
  apiVersion?: number | string;
  install?: PluginInstaller;
  setup?: PluginInstaller;
  register?: PluginInstaller;
  boot?(context: PluginContext, options?: Record<string, unknown>): unknown | Promise<unknown>;
  dispose?(): unknown | Promise<unknown>;
  close?(): unknown | Promise<unknown>;
}

export declare function defineConfig<T extends RawNodeTestConfig>(config: T): T;
export declare const DEFAULTS: Readonly<RawNodeTestConfig>;
export declare function mergeConfig<T extends object>(target: T, ...sources: object[]): T;

export declare class ConfigLoader {
  constructor(options?: { cwd?: string; env?: Record<string, string | undefined> });
  load(options?: {
    config?: RawNodeTestConfig | ((context: { cwd: string; env: Record<string, string | undefined> }) => RawNodeTestConfig | Promise<RawNodeTestConfig>);
    configFile?: string;
    overrides?: RawNodeTestConfig;
  }): Promise<Readonly<RawNodeTestConfig>>;
}
