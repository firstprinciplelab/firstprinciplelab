export type ImportMapProfile = 'compat' | 'enterprise' | 'production' | 'strict';

export interface ImportMapSecurityOptions {
  profile?: ImportMapProfile;
  strict?: boolean;
  baseUrl?: string;
  sameOrigin?: boolean;
  requireHttpsExternal?: boolean;
  normalizeLegacyWildcards?: boolean;
  allowProtocolRelative?: boolean;
  allowBlob?: boolean;
  allowedOrigins?: string[] | string;
  allowedPrefixes?: string[] | string;
  deniedSpecifiers?: string[] | string;
  deniedTargets?: string[] | string;
  maxImports?: number;
  maxScopes?: number;
  maxEntriesPerScope?: number;
  maxJsonBytes?: number;
  invalidEntry?: 'throw' | 'warn';
}

export interface ImportMapResourceMetadata {
  integrity?: string | null;
  crossorigin?: string | null;
  referrerpolicy?: string | null;
  fetchpriority?: string | null;
  media?: string | null;
}

export interface ImportMapDefinition {
  [legacySpecifier: `#${string}`]: unknown;
  schemaVersion?: number;
  enabled?: boolean;
  profile?: ImportMapProfile;
  buildId?: string | null;
  version?: string | null;
  baseUrl?: string;
  imports?: Record<string, string>;
  scopes?: Record<string, Record<string, string>>;
  preload?: string[];
  resources?: Record<string, ImportMapResourceMetadata>;
  security?: ImportMapSecurityOptions;
  rendering?: ImportMapRenderOptions;
  diagnostics?: {
    enabled?: boolean;
    failFast?: boolean;
    require?: string[];
  };
}

export interface ImportMapRenderState {
  __rnImportMap?: {
    hash: string;
    id: string | null;
    bytes: number;
  };
  __rnModulePreloads?: Set<string>;
  include?: (...args: unknown[]) => unknown;
}

export interface ImportMapRenderOptions {
  id?: string | null;
  pretty?: boolean;
  once?: boolean;
  nonce?: string | null;
  dataAttributes?: boolean;
  attributes?: Record<string, string | number | boolean | null | undefined>;
  specifiers?: string[];
  includeScopes?: boolean;
  requireMapped?: boolean;
  state?: ImportMapRenderState | null;
  renderState?: ImportMapRenderState | null;
}

export interface CompiledImportMap {
  readonly schemaVersion: number;
  readonly enabled: boolean;
  readonly imports: Readonly<Record<string, string>>;
  readonly scopes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly preload: readonly string[];
  readonly resources: Readonly<Record<string, ImportMapResourceMetadata>>;
  readonly json: string;
  readonly prettyJson: string;
  readonly hash: string;
  readonly etag: string;
  readonly bytes: number;
  readonly warnings: readonly ImportMapIssue[];
  readonly buildId: string | null;
  readonly version: string | null;
}

export interface ImportMapIssue {
  readonly level?: 'info' | 'warning' | 'error';
  readonly code: string;
  readonly message: string;
  readonly details?: Record<string, unknown> | null;
}

export interface ImportMapDoctorReport {
  readonly ok: boolean;
  readonly profile: ImportMapProfile;
  readonly enabled: boolean;
  readonly hash: string | null;
  readonly bytes: number;
  readonly imports: number;
  readonly scopes: number;
  readonly preloads: number;
  readonly issues: readonly ImportMapIssue[];
}

export class ImportMapError extends Error {
  code: string;
  details: Readonly<Record<string, unknown>> | null;
  recoverable: boolean;
  toJSON(): Record<string, unknown>;
}

export class ImportMapConfigurationError extends ImportMapError {}
export class ImportMapSecurityError extends ImportMapError {}
export class ImportMapResolutionError extends ImportMapError {}

export class ImportMapPolicy {
  constructor(options?: ImportMapSecurityOptions);
  readonly profile: ImportMapProfile;
  readonly strict: boolean;
  readonly baseUrl: URL;
  clone(overrides?: ImportMapSecurityOptions): ImportMapPolicy;
  normalizeSpecifier(specifier: string, warnings?: ImportMapIssue[]): string;
  normalizeTarget(target: string, specifier: string, warnings?: ImportMapIssue[]): string;
  normalizeScope(scope: string): string;
  snapshot(): Readonly<Record<string, unknown>>;
}

export function resolveImportMapPolicy(
  profileOrOptions?: ImportMapProfile | ImportMapSecurityOptions | ImportMapPolicy,
  overrides?: ImportMapSecurityOptions,
): ImportMapPolicy;

export const IMPORT_MAP_PROFILES: Readonly<Record<ImportMapProfile, ImportMapSecurityOptions>>;

export class ImportMapManager {
  constructor(definition?: ImportMapDefinition | Record<string, string>, options?: {
    profile?: ImportMapProfile;
    baseUrl?: string;
    policy?: ImportMapPolicy;
    security?: ImportMapSecurityOptions;
    logger?: unknown;
    events?: unknown;
    compile?: boolean;
  });

  readonly enabled: boolean;
  readonly definition: Readonly<ImportMapDefinition>;
  readonly compiled: CompiledImportMap;
  readonly policy: ImportMapPolicy;

  replace(definition?: ImportMapDefinition | Record<string, string>, options?: { compile?: boolean }): this;
  merge(...definitions: Array<ImportMapDefinition | Record<string, string>>): this;
  compile(options?: { force?: boolean }): CompiledImportMap;
  subset(specifiers?: string[], options?: { includeScopes?: boolean; requireMapped?: boolean }): Readonly<Record<string, unknown>>;
  toJSON(options?: { pretty?: boolean; specifiers?: string[]; includeScopes?: boolean }): string;
  has(specifier: string, parentUrl?: string | null): boolean;
  resolve(specifier: string, parentUrl?: string | null, options?: { throwOnMissing?: boolean }): string | null;
  render(source?: ImportMapDefinition | Record<string, string> | null, options?: ImportMapRenderOptions): string;
  renderPreloads(specifiers?: string[] | string | null, options?: ImportMapRenderOptions & { parentUrl?: string | null; throwOnMissing?: boolean }): string;
  doctor(options?: { force?: boolean; require?: string[] | string }): ImportMapDoctorReport;
  snapshot(options?: { includeMap?: boolean }): Readonly<Record<string, unknown>>;
  close(): void;

  static isRenderState(value: unknown): value is ImportMapRenderState;
}

export function serializeImportMapForScript(value: unknown, pretty?: boolean): string;
export function isImportMapRenderState(value: unknown): value is ImportMapRenderState;

export class ImportMapDoctorCommand {
  constructor(app?: unknown);
  handle(args?: unknown): Promise<ImportMapDoctorReport | Record<string, unknown>>;
}

export class ImportMapListCommand {
  constructor(app?: unknown);
  handle(args?: unknown): Promise<Record<string, unknown>>;
}

export class ImportMapResolveCommand {
  constructor(app?: unknown);
  handle(args?: unknown): Promise<Record<string, unknown>>;
}

export function registerImportMapCommands(app: unknown): unknown;

export default ImportMapManager;
