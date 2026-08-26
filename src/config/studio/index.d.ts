export type ConfigLifecycle = 'bootstrap' | 'restart' | 'reloadable' | 'rotatable' | 'diagnostic';
export type ConfigScope = 'application' | 'tenant' | 'request';
export type ConfigMutationChannel = 'source' | 'local' | 'runtime' | 'distributed';

export interface ConfigValueContractShape {
  path: string;
  fullPath: string;
  type: string;
  lifecycle: ConfigLifecycle;
  scope: ConfigScope;
  required: boolean;
  nullable: boolean;
  sensitive: boolean;
  mutableBy: readonly ConfigMutationChannel[];
  maxBytes: number;
}

export declare class ConfigValueContract {
  constructor(path: string, input?: Record<string, unknown> | string, namespace?: string | null);
  readonly path: string;
  readonly fullPath: string;
  readonly lifecycle: ConfigLifecycle;
  readonly scope: ConfigScope;
  readonly sensitive: boolean;
  validate(value: unknown, context?: Record<string, unknown>): readonly Record<string, unknown>[];
  toJSON(): ConfigValueContractShape;
}

export declare class ConfigModuleDefinition {
  static id: string | null;
  static version: string;
  static namespace: string | null;
  static source: string | null;
  static coverage: 'partial' | 'complete';
  static values: Readonly<Record<string, unknown>>;
  static dependencies: readonly string[];
  static mutation: Readonly<Record<string, unknown>>;
  static policies: Readonly<Record<string, unknown>>;
  static describe(): Readonly<Record<string, unknown>>;
}

export interface ConfigStudioSettings {
  enabled?: boolean;
  profile?: string;
  coverageMode?: 'managed' | 'complete';
  strict?: boolean;
  manifestRequired?: boolean;
  runtimeMutations?: boolean;
  localMutations?: boolean;
  distributedMutations?: boolean;
  host?: string;
  port?: number;
}

export declare class ConfigStudioManager {
  constructor(options?: { app?: unknown; root?: string; config?: unknown; settings?: ConfigStudioSettings });
  readonly settings: Readonly<ConfigStudioSettings>;
  modules(): Promise<readonly Record<string, unknown>[]>;
  module(id: string): Promise<Record<string, unknown>>;
  valuesCatalog(moduleId?: string | null): Promise<readonly Record<string, unknown>[]>;
  value(path: string): Promise<Record<string, unknown> | null>;
  validate(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(): Promise<Record<string, unknown>>;
  buildManifest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  writeManifest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  manifestStatus(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  runtimeStatus(): Promise<Record<string, unknown>>;
  restartPlan(paths?: readonly string[] | null): Promise<Record<string, readonly string[]>>;
  close(): Promise<void>;
  [key: string]: unknown;
}

export declare function installConfigStudio(app: unknown, options?: { config?: unknown; provider?: unknown; studioSettings?: ConfigStudioSettings }): ConfigStudioManager;
export declare function createConfigStudio(options?: ConstructorParameters<typeof ConfigStudioManager>[0]): ConfigStudioManager;
export declare function createConfigStudioCommands(manager: ConfigStudioManager): any[];

export declare class ConfigSourceDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigSchemaDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigPolicyDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigPatchDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigObserverDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigPresetDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigStoryDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class ConfigDefinitionRegistry { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigValueRegistry { constructor(registry: ConfigDefinitionRegistry); [key: string]: any; }
export declare class ConfigManifestCompiler { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigPatchCompiler { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigTypeCompiler { constructor(registry: ConfigDefinitionRegistry); compile(): string; }
export declare class ConfigStudioManifestManager { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigCommandGuard { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigLocalOperations { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigRuntimeOperations { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigRedisRolloutTransport { constructor(app: unknown, options?: Record<string, unknown>); publish(channel: string, message: unknown): Promise<unknown>; subscribe(channel: string, handler: (message: unknown) => unknown): Promise<{unsubscribe(): Promise<unknown>}>; }
export declare class ConfigGenerator { constructor(options?: Record<string, unknown>); [key: string]: any; }
export declare class ConfigStudioServer { constructor(options?: Record<string, unknown>); [key: string]: any; }
