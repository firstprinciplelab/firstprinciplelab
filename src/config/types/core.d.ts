export type ConfigPath = string | readonly (string | number)[];
export type ConfigTree = Record<string, unknown>;
export type ConfigProfileName = 'compat' | 'v1' | 'strict' | 'production';
export type UnknownKeyPolicy = 'preserve' | 'warn' | 'strip' | 'reject';

export interface ConfigDiagnostic {
  level?: 'info' | 'warning' | 'error';
  code: string;
  message?: string;
  path?: string;
  source?: string;
  position?: number;
  details?: unknown;
}

export interface ConfigValidationResult<T = Record<string, unknown>> {
  ok: boolean;
  errors: ConfigDiagnostic[];
  warnings: ConfigDiagnostic[];
  normalized: T;
  root?: unknown;
  registry?: unknown;
}

export interface ConfigDiffEntry<T = unknown> {
  from: T | undefined;
  to: T | undefined;
}

export type ConfigDiff = Record<string, ConfigDiffEntry>;

export interface ConfigCompatibilityProfile {
  readonly name: ConfigProfileName;
  readonly strictMissingKeys: boolean;
  readonly strictSchema: boolean;
  readonly unknownKeys: UnknownKeyPolicy;
  readonly deepFreezeSnapshots: boolean;
  readonly executableConfig: boolean;
  readonly allowRuntimeMutation: boolean;
  readonly requireSignedPatches: boolean;
  readonly requireTrustedTenantResolver: boolean;
  readonly [key: string]: unknown;
}

export interface LastKnownGoodOptions {
  enabled?: boolean;
  path?: string;
  hmacKey?: string | Uint8Array;
  requireSignature?: boolean;
  fsync?: boolean;
}

export interface ConfigOptions {
  cwd?: string;
  dirs?: string[];
  env?: string;
  profile?: ConfigProfileName | ConfigCompatibilityProfile;
  compatibility?: ConfigProfileName | ConfigCompatibilityProfile;
  compatibilityOverrides?: Partial<ConfigCompatibilityProfile>;
  strict?: boolean;
  watch?: boolean;
  watchPersistent?: boolean;
  schema?: Record<string, unknown>;
  unknownKeys?: UnknownKeyPolicy;
  coerceSchemaValues?: boolean;
  envFiles?: string[];
  envOverride?: boolean;
  envOverlay?: boolean;
  envOverlayPrefix?: string;
  envOverlayDelim?: string;
  allowSet?: boolean;
  allowJSConfig?: boolean;
  enableEval?: boolean;
  filenameNamespace?: boolean;
  resolveSecretsOnBoot?: boolean;
  validationWorkers?: number;
  validationMaxQueued?: number;
  validationTimeoutMs?: number;
  workerValidation?: boolean;
  workerValidationThresholdBytes?: number;
  maxValidationErrors?: number;
  maxConfigDepth?: number;
  maxConfigKeys?: number;
  maxConfigBytes?: number;
  maxFileBytes?: number;
  redactPaths?: string[];
  redactDiffOnReload?: boolean;
  debounceMs?: number;
  transforms?: Array<(value: unknown, context?: unknown) => unknown | Promise<unknown>>;
  hooks?: Record<string, (...args: unknown[]) => unknown>[];
  hookTimeoutMs?: number;
  tenantResolver?: (request: unknown, context?: unknown) => string | { id?: string; tenantId?: string } | null | undefined;
  lastKnownGood?: boolean | LastKnownGoodOptions;
  enterprise?: EnterpriseControlOptions;
  autoboot?: boolean;
  [key: string]: unknown;
}

export interface MutationPolicy {
  allow?: string[];
  deny?: string[];
}

export interface PatchOptions {
  schemaVersion?: number;
  requireSignature?: boolean;
  requireNonce?: boolean;
  requireBaseHash?: boolean;
  requireSequence?: boolean;
  nonceTtlMs?: number;
  clockSkewMs?: number;
  hmacKey?: string | Uint8Array;
  publicKey?: string | Uint8Array | object;
  application?: string;
  allowUnsignedLocal?: boolean;
  keyRing?: unknown;
}

export interface EnterpriseControlOptions {
  env?: string;
  production?: boolean;
  application?: string;
  historyLimit?: number;
  historyMaxBytes?: number;
  auditLimit?: number;
  auditMaxBytes?: number;
  mutation?: MutationPolicy;
  patch?: PatchOptions;
  nonceStore?: unknown;
  tenantResolver?: ConfigOptions['tenantResolver'];
  requireTrustedTenantResolver?: boolean;
  enforcePolicy?: boolean;
  policy?: (snapshot: Record<string, unknown>, options: EnterpriseControlOptions) => { errors?: ConfigDiagnostic[] } | void;
  [key: string]: unknown;
}

export interface ConfigNamespace<T = unknown> {
  get(path?: ConfigPath, fallback?: T): T | undefined;
  require(path?: ConfigPath): T;
  has(path?: ConfigPath): boolean;
  keys(): string[];
  entries(): [string, unknown][];
  snapshot(): T;
  subscribe(listener: ConfigSubscriber, options?: SubscribeOptions): () => void;
}

export interface SubscribeOptions {
  deep?: boolean;
  immediate?: boolean;
}

export type ConfigSubscriber<T = unknown> = (
  value: T,
  context: { path: string; previous?: T; changedPaths?: string[]; diff?: ConfigDiff; immediate?: boolean; snapshot?: Record<string, unknown> },
) => void;

export interface ConfigTransactionBuilder {
  set(path: ConfigPath, value: unknown): this;
  merge(value: Record<string, unknown>): this;
  delete(path: ConfigPath): this;
  del(path: ConfigPath): this;
  snapshot(): Record<string, unknown>;
}

export interface ConfigPatchOperation {
  op: 'set' | 'merge' | 'delete' | 'del' | 'remove';
  path?: string;
  value?: unknown;
  scope?: 'runtime' | 'session';
}

export interface ConfigPatchEnvelope {
  schemaVersion?: number;
  id?: string;
  nonce?: string;
  issuedAt?: number | string;
  expiresAt?: number | string;
  environment?: string;
  env?: string;
  application?: string;
  app?: string;
  baseVersion?: number;
  baseHash?: string;
  sequence?: number;
  actor?: string;
  source?: string;
  reason?: string;
  ticket?: string;
  operations?: ConfigPatchOperation[];
  ops?: ConfigPatchOperation[];
  signature?: string | { alg?: string; kid?: string; value?: string };
  [key: string]: unknown;
}

export interface ConfigPatchResult {
  ok: boolean;
  dryRun?: boolean;
  version?: number;
  baseHash?: string;
  hash?: string;
  changedPaths?: string[];
  error?: { code?: string; message?: string; at?: string };
  [key: string]: unknown;
}

export interface ConfigHealth {
  status: string;
  loaded: boolean;
  version: number;
  hash: string;
  policy: { ok: boolean; errors: ConfigDiagnostic[] };
  history?: { entries: number; bytes: number };
  audit?: { entries: number; bytes: number; lastHash?: string | null };
  [key: string]: unknown;
}

export interface RawNodeConfig {
  (namespace?: string): ConfigNamespace;
  boot(options?: ConfigOptions): Promise<RawNodeConfig>;
  reload(): Promise<ConfigDiff>;
  close(): Promise<RawNodeConfig>;
  freeze(): void;
  unfreeze(): void;
  get<T = unknown>(path: ConfigPath, fallback?: T): T | undefined;
  require<T = unknown>(path: ConfigPath): T;
  getString(path: ConfigPath, fallback?: string): string | undefined;
  getNumber(path: ConfigPath): number | undefined;
  getInteger(path: ConfigPath): number | undefined;
  getBoolean(path: ConfigPath): boolean | undefined;
  getArray<T = unknown>(path: ConfigPath): T[] | undefined;
  getEnum<T>(path: ConfigPath, allowed: readonly T[]): T | undefined;
  getDuration(path: ConfigPath): number | undefined;
  getBytes(path: ConfigPath): number | undefined;
  getURL(path: ConfigPath): URL | undefined;
  has(path: ConfigPath): boolean;
  keys(namespace?: string): string[];
  entries(namespace?: string): [string, unknown][];
  select(paths: ConfigPath | ConfigPath[]): Record<string, unknown>;
  snapshot<T = Record<string, unknown>>(): T;
  toJSON(redacted?: boolean): Record<string, unknown>;
  explain(path: ConfigPath): Record<string, unknown>;
  errors(): ConfigDiagnostic[];
  warnings(): ConfigDiagnostic[];
  validate(strict?: boolean): Promise<ConfigValidationResult>;
  validateCandidate(candidate: Record<string, unknown>, options?: { strict?: boolean; source?: string }): Promise<ConfigValidationResult>;
  set(path: ConfigPath, value: unknown, meta?: Record<string, unknown>): boolean;
  merge(value: Record<string, unknown>, meta?: Record<string, unknown>): boolean;
  unset(path: ConfigPath, meta?: Record<string, unknown>): Promise<boolean>;
  delete(path: ConfigPath, meta?: Record<string, unknown>): Promise<boolean>;
  transaction(fn: (transaction: ConfigTransactionBuilder) => unknown | Promise<unknown>, meta?: Record<string, unknown>): Promise<{ ok: true; diff: ConfigDiff; snapshot: Record<string, unknown> }>;
  persist(subtreeKey?: string, context?: Record<string, unknown>): Promise<void>;
  subscribe(path: string, listener: ConfigSubscriber, options?: SubscribeOptions): () => void;
  subscribe(listener: ConfigSubscriber, options?: SubscribeOptions): () => void;
  namespace(namespace: string): ConfigNamespace;
  loadSnapshot(snapshot: Record<string, unknown>, options?: ConfigOptions): boolean;
  version(): number;
  hash(): string;
  health(): ConfigHealth;
  history(options?: { limit?: number; includeSnapshot?: boolean }): Record<string, unknown>[];
  audit(options?: { limit?: number; raw?: boolean }): Record<string, unknown>[];
  metrics(): Record<string, unknown>;
  metricsText(prefix?: string): string;
  policyCheck(snapshot?: Record<string, unknown>, options?: EnterpriseControlOptions): { ok: boolean; errors: ConfigDiagnostic[] };
  signPatchEnvelope(envelope: ConfigPatchEnvelope, options?: PatchOptions): unknown;
  verifyPatchEnvelope(envelope: ConfigPatchEnvelope, options?: PatchOptions): { ok: boolean; code?: string; message?: string; [key: string]: unknown };
  patchKeyStatus(): Record<string, unknown>;
  applyPatchEnvelope(envelope: ConfigPatchEnvelope, options?: Record<string, unknown>): Promise<ConfigPatchResult>;
  rollback(version: number, options?: Record<string, unknown>): Promise<ConfigPatchResult>;
  withRequestConfig<T>(overlays: Record<string, unknown> | Record<string, unknown>[], fn: () => T): T;
  getEffective<T = unknown>(path: ConfigPath, fallback?: T, context?: Record<string, unknown>): T | undefined;
  forTenant(tenantId: string): ConfigNamespace & { tenantId: string; config(path: ConfigPath, fallback?: unknown): unknown };
  forRequest(request: unknown): ConfigNamespace;
  forRequestAsync(request: unknown): Promise<ConfigNamespace>;
  defineSchema(namespace: string, schema: Record<string, unknown>, options?: Record<string, unknown>): this;
  registerSchema(namespace: string, schema: Record<string, unknown>, options?: Record<string, unknown>): this;
  removeSchema(namespace: string): boolean;
  migrateSchema(fromVersion: number, toVersion: number, migration: Function, options?: Record<string, unknown>): this;
  schemaInfo(): Record<string, unknown>;
  generateTypes(options?: { path?: string; [key: string]: unknown }): Promise<string | { path: string; declarations: string }>;
  publicSurface(): Readonly<Record<string, string | boolean>>;
  lifecycle(): Record<string, unknown>;
  lastKnownGood(): Record<string, unknown> | null;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  emit(event: string | symbol, ...args: any[]): boolean;
  readonly _service: unknown;
  readonly core: unknown;
}

export function createConfig(options?: ConfigOptions): RawNodeConfig;
export const config: RawNodeConfig;
declare const core: { createConfig: typeof createConfig; config: RawNodeConfig };
export default core;
