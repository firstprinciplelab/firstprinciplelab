export type BinaryLike = string | Uint8Array | ArrayBuffer | ArrayBufferView;
export type HashAlgorithm = 'sha256' | 'sha512' | 'blake2b512';
export type HmacAlgorithm = 'sha256' | 'sha512';
export type PasswordAlgorithm = 'scrypt' | 'pbkdf2' | 'pbkdf2-sha256' | 'argon2id';
export type HashEncoding = 'hex' | 'base64url' | 'buffer';
export type HashProfileName = 'focused-v1' | 'core-v1' | 'app-v1' | 'balanced' | 'hardened' | 'fips' | 'argon2id' | 'testing' | (string & {});

export interface ScryptParameters { ln: number; r: number; p: number; dkLen: number; saltLen?: number; N?: number; maxmem?: number; }
export interface Pbkdf2Parameters { iter: number; dkLen: number; digest?: 'sha256' | string; saltLen?: number; }
export interface Argon2idParameters { memory: number; passes: number; parallelism: number; tagLength: number; saltLen?: number; version?: 19; }

export interface PasswordOperationOptions {
  profile?: HashProfileName;
  policy?: HashProfileName | Partial<HashPolicyDefinition>;
  policyOverrides?: Partial<HashPolicyDefinition>;
  algorithm?: PasswordAlgorithm;
  algo?: PasswordAlgorithm;
  params?: Partial<ScryptParameters & Pbkdf2Parameters & Argon2idParameters>;
  salt?: BinaryLike;
  pepper?: BinaryLike;
  pepperKeyId?: string;
  tenantId?: string;
  requestId?: string;
  correlationId?: string;
  priority?: 'critical' | 'high' | 'normal' | 'low' | 'background';
  signal?: AbortSignal;
  timeoutMs?: number;
  deadlineMs?: number;
  queueTimeoutMs?: number;
  executionMode?: 'native' | 'worker' | 'auto';
  universal?: boolean;
  softFailMalformed?: boolean;
  softFailErrors?: boolean;
  associatedData?: BinaryLike;
}

export interface DigestOptions {
  algorithm?: HashAlgorithm;
  algo?: HashAlgorithm;
  encoding?: HashEncoding;
  enc?: HashEncoding;
  canonical?: string;
  canonicalVersion?: string;
  canonicalOptions?: Record<string, unknown>;
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface HmacOptions extends DigestOptions {
  algorithm?: HmacAlgorithm;
  algo?: HmacAlgorithm;
  context?: string;
}

export interface PasswordVerificationShape {
  readonly ok: boolean;
  readonly needsRehash: boolean;
  readonly algorithm: string | null;
  readonly format: string | null;
  readonly profile: string | null;
  readonly policyVersion: number | null;
  readonly pepperKeyId: string | null;
  readonly durationMs: number;
  readonly reasons: readonly string[];
  readonly attempts?: number;
  readonly upgradedHash?: string;
}

export class PasswordVerificationResult implements PasswordVerificationShape {
  constructor(values?: Partial<PasswordVerificationShape>);
  readonly ok: boolean;
  readonly needsRehash: boolean;
  readonly algorithm: string | null;
  readonly format: string | null;
  readonly profile: string | null;
  readonly policyVersion: number | null;
  readonly pepperKeyId: string | null;
  readonly durationMs: number;
  readonly reasons: readonly string[];
  readonly attempts?: number;
  readonly upgradedHash?: string;
  valueOf(): boolean;
  toJSON(): PasswordVerificationShape;
}

export interface HashRecordInspection {
  readonly format: string;
  readonly algorithm: string;
  readonly id: string | null;
  readonly version: number | null;
  readonly params: Readonly<Record<string, string | number | null>>;
  readonly metadata: Readonly<Record<string, string | number>>;
  readonly saltBytes: number;
  readonly hashBytes: number;
}

export interface HashPolicyDefinition {
  name: string;
  version: number;
  description: string;
  normalization: 'none' | 'NFC' | 'NFD' | 'NFKC' | 'NFKD';
  pepperMode: 'none' | 'append' | 'prefix-null' | 'hmac-sha512' | 'argon2-secret';
  formatVersion: number;
  includeMetadata: boolean;
  algorithm: 'scrypt' | 'pbkdf2' | 'argon2id';
  fipsRequired: boolean;
  testOnly: boolean;
  scrypt: ScryptParameters;
  pbkdf2: Pbkdf2Parameters;
  argon2id: Argon2idParameters;
  limits: Record<string, unknown>;
}

export class HashPolicy implements HashPolicyDefinition {
  constructor(input?: HashProfileName | Partial<HashPolicyDefinition>, options?: { production?: boolean });
  readonly name: string;
  readonly version: number;
  readonly description: string;
  readonly normalization: HashPolicyDefinition['normalization'];
  readonly pepperMode: HashPolicyDefinition['pepperMode'];
  readonly formatVersion: number;
  readonly includeMetadata: boolean;
  readonly algorithm: HashPolicyDefinition['algorithm'];
  readonly fipsRequired: boolean;
  readonly testOnly: boolean;
  readonly scrypt: ScryptParameters;
  readonly pbkdf2: Pbkdf2Parameters;
  readonly argon2id: Argon2idParameters;
  readonly limits: Record<string, unknown>;
  with(overrides?: Partial<HashPolicyDefinition>, options?: { production?: boolean }): HashPolicy;
  toJSON(): HashPolicyDefinition;
}

export class PolicyRegistry {
  constructor(options?: { profiles?: Record<string, Partial<HashPolicyDefinition>> });
  register(name: string, policy: Partial<HashPolicyDefinition>, options?: { replace?: boolean }): this;
  get(name: string): HashPolicy;
  has(name: string): boolean;
  names(): string[];
}

export interface PepperEntry { id: string; secret: BinaryLike; primary?: boolean; createdAt?: string | number | Date; }
export interface PepperResolver { resolve(context: Record<string, unknown>): Promise<PepperEntry | PepperEntry[] | BinaryLike | null> | PepperEntry | PepperEntry[] | BinaryLike | null; }

export class PepperKeyring {
  constructor(options?: { pepper?: BinaryLike; pepperId?: string; keys?: PepperEntry[]; primaryId?: string; resolver?: PepperResolver | PepperResolver['resolve']; maxLegacyCandidates?: number });
  configure(entries?: PepperEntry[], options?: { primaryId?: string }): this;
  setPepper(secret?: BinaryLike | null, id?: string): this;
  rotate(entry: PepperEntry, options?: { keep?: number }): this;
  retain(count: number): this;
  has(id: string): boolean;
  hasPepper(): boolean;
  primaryId(): string | null;
  ids(): string[];
  getPepperCopy(): Uint8Array | undefined;
  status(): { configured: boolean; primaryId: string | null; localKeyIds: string[]; localKeyCount: number; externalResolver: boolean; maxLegacyCandidates: number };
  dispose(): void;
}

export interface HashOptions {
  profile?: HashProfileName;
  production?: boolean;
  fipsOnly?: boolean;
  enforceRuntimeFips?: boolean;
  canonicalVersion?: string;
  canonical?: { defaultVersion?: string };
  pepper?: BinaryLike;
  pepperId?: string;
  keys?: PepperEntry[];
  primaryId?: string;
  pepperResolver?: PepperResolver | PepperResolver['resolve'];
  policy?: Partial<HashPolicyDefinition>;
  profiles?: Record<string, Partial<HashPolicyDefinition>>;
  execution?: {
    mode?: 'native' | 'worker' | 'auto';
    scheduler?: { concurrency?: number; maxQueue?: number; maxQueuedBytes?: number; maxActivePerTenant?: number; queueTimeoutMs?: number; operationTimeoutMs?: number };
    worker?: { size?: number; maxPending?: number; autoStart?: boolean };
  };
  digest?: { maxBytes?: number; streamMaxBytes?: number; timeoutMs?: number };
  mac?: { streamMaxBytes?: number; timeoutMs?: number };
  metrics?: { enabled?: boolean; prefix?: string; maxSeries?: number };
  audit?: { enabled?: boolean; logger?: unknown };
  hooks?: { errorPolicy?: 'isolate' | 'propagate' | 'collect'; timeoutMs?: number; maxDepth?: number };
  plugins?: { duplicate?: 'reject' | 'replace' | 'ignore' };
  logger?: unknown;
}

export class PasswordBuilder {
  profile(value: HashProfileName): PasswordBuilder;
  driver(value: PasswordAlgorithm): PasswordBuilder;
  algorithm(value: PasswordAlgorithm): PasswordBuilder;
  tenant(value: string): PasswordBuilder;
  pepper(value: BinaryLike, keyId?: string): PasswordBuilder;
  pepperKey(value: string): PasswordBuilder;
  params(value: Record<string, number | string>): PasswordBuilder;
  deadline(value: number): PasswordBuilder;
  queueTimeout(value: number): PasswordBuilder;
  priority(value: PasswordOperationOptions['priority']): PasswordBuilder;
  signal(value: AbortSignal): PasswordBuilder;
  compatibility(value?: string): PasswordBuilder;
  legacy(value?: boolean): PasswordBuilder;
  make(password: BinaryLike): Promise<string>;
  hash(password: BinaryLike): Promise<string>;
  verify(password: BinaryLike, storedHash: string): Promise<PasswordVerificationResult>;
  check(password: BinaryLike, storedHash: string): Promise<boolean>;
  upgrade(password: BinaryLike, storedHash: string): Promise<PasswordVerificationResult>;
  needsRehash(storedHash: string): boolean;
  explain(storedHash: string): Record<string, unknown>;
}

export class DigestBuilder {
  using(algorithm: HashAlgorithm): DigestBuilder;
  as(encoding: HashEncoding): DigestBuilder;
  canonical(version?: string, options?: Record<string, unknown>): DigestBuilder;
  limit(maxBytes: number): DigestBuilder;
  deadline(timeoutMs: number): DigestBuilder;
  signal(signal: AbortSignal): DigestBuilder;
  run(): string | Uint8Array | Promise<string | Uint8Array>;
  file(): Promise<string | Uint8Array>;
  stream(): Promise<string | Uint8Array>;
}

export class MacBuilder {
  using(algorithm: HmacAlgorithm): MacBuilder;
  as(encoding: HashEncoding): MacBuilder;
  context(context: string): MacBuilder;
  canonical(version?: string, options?: Record<string, unknown>): MacBuilder;
  limit(maxBytes: number): MacBuilder;
  deadline(timeoutMs: number): MacBuilder;
  signal(signal: AbortSignal): MacBuilder;
  sign(): string | Uint8Array;
  verify(signature: BinaryLike): boolean;
  signStream(): Promise<string | Uint8Array>;
}

export class HashScope {
  profile(name: HashProfileName): HashScope;
  driver(name: PasswordAlgorithm): HashScope;
  forTenant(tenantId: string): HashScope;
  tenant(tenantId: string): HashScope;
  deadline(deadlineMs: number): HashScope;
  signal(signal: AbortSignal): HashScope;
  priority(priority: PasswordOperationOptions['priority']): HashScope;
  compatibility(value?: string): HashScope;
  password(): PasswordBuilder;
  make(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  hash(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  check(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
  verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  verifyAndUpgrade(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  sum(data: unknown, options?: DigestOptions): string | Uint8Array;
  sumStream(stream: AsyncIterable<BinaryLike>, options?: DigestOptions): Promise<string | Uint8Array>;
  sumFile(path: string | URL, options?: DigestOptions): Promise<string | Uint8Array>;
  hmacSign(key: BinaryLike, data: unknown, options?: HmacOptions): string | Uint8Array;
  hmacVerify(key: BinaryLike, data: unknown, signature: BinaryLike, options?: HmacOptions): boolean;
}

export interface HashCapabilities {
  scrypt: boolean;
  pbkdf2: boolean;
  argon2id: boolean;
  argon2idSync: boolean;
  workerThreads: boolean;
  executionMode: string;
  runtimeFips: boolean;
  node: string;
  openssl: string;
  algorithms: { password: readonly string[]; hash: readonly string[]; hmac: readonly string[]; formats: readonly string[] };
  profiles: readonly string[];
  runtime: { node: string; openssl: string };
}

export class HashManager {
  constructor(options?: HashOptions);
  readonly profileName: string;
  readonly ready: boolean;
  readonly password: {
    hash(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
    make(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
    verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<{ ok: boolean; needsRehash: boolean }>;
    check(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
    needsRehash(storedHash: string, options?: PasswordOperationOptions): boolean;
    verifyAndUpgrade(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
    inspect(storedHash: string): HashRecordInspection;
    explainNeedsRehash(storedHash: string, options?: PasswordOperationOptions): Record<string, unknown>;
    builder(options?: PasswordOperationOptions): PasswordBuilder;
  };
  readonly hmac: {
    sign(key: BinaryLike, data: unknown, options?: HmacOptions): string | Uint8Array;
    verify(key: BinaryLike, data: unknown, signature: BinaryLike, options?: HmacOptions): boolean;
    signStream(key: BinaryLike, stream: AsyncIterable<BinaryLike>, options?: HmacOptions): Promise<string | Uint8Array>;
    signEnvelope(payload: unknown, key: BinaryLike, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
    verifyEnvelope(envelope: Record<string, unknown>, key: BinaryLike, options?: Record<string, unknown>): boolean;
    builder(key: BinaryLike, data: unknown, options?: HmacOptions): MacBuilder;
  };
  passwordHash(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  passwordVerify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<{ ok: boolean; needsRehash: boolean }>;
  needsRehash(storedHash: string, options?: PasswordOperationOptions | Partial<HashPolicyDefinition>): boolean;
  make(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  check(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
  verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  verifyAndUpgrade(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  inspect(storedHash: string): HashRecordInspection;
  explainNeedsRehash(storedHash: string, options?: PasswordOperationOptions): Record<string, unknown>;
  setPepper(secret?: BinaryLike | null, id?: string): this;
  getPepper(): Uint8Array | undefined;
  hasPepper(): boolean;
  pepperId(): string | null;
  setPepperKeyring(keys: PepperEntry[], options?: { primaryId?: string }): this;
  rotatePepper(entry: PepperEntry, options?: { keep?: number }): this;
  setFIPSOnly(value: boolean): this;
  getFIPSOnly(): boolean;
  sum(data: unknown, options?: DigestOptions): string | Uint8Array;
  sumStream(stream: AsyncIterable<BinaryLike>, options?: DigestOptions): Promise<string | Uint8Array>;
  sumFile(path: string | URL, options?: DigestOptions): Promise<string | Uint8Array>;
  hmacSign(key: BinaryLike, data: unknown, options?: HmacOptions): string | Uint8Array;
  hmacVerify(key: BinaryLike, data: unknown, signature: BinaryLike, options?: HmacOptions): boolean;
  hmacSignStream(key: BinaryLike, stream: AsyncIterable<BinaryLike>, options?: HmacOptions): Promise<string | Uint8Array>;
  stableStringify(value: unknown, options?: Record<string, unknown>): string;
  ctEqual(left: BinaryLike, right: BinaryLike): boolean;
  secureCompare(left: BinaryLike, right: BinaryLike): boolean;
  randomBytesSafe(size: number): Uint8Array;
  hooks(handlers: Record<string, (...args: unknown[]) => unknown>, options?: Record<string, unknown>): this;
  use(plugin: unknown, options?: Record<string, unknown>): this;
  unuse(pluginOrName: unknown): Promise<boolean> | boolean;
  onHook(name: string, handler: (...args: any[]) => unknown, options?: Record<string, unknown>): () => void;
  onceHook(name: string, handler: (...args: any[]) => unknown, options?: Record<string, unknown>): () => void;
  profile(name: HashProfileName): HashScope;
  driver(name: PasswordAlgorithm): HashScope;
  forTenant(tenantId: string): HashScope;
  with(options?: PasswordOperationOptions): HashScope;
  passwordBuilder(options?: PasswordOperationOptions): PasswordBuilder;
  digest(source: unknown, options?: DigestOptions): DigestBuilder;
  mac(key: BinaryLike, data: unknown, options?: HmacOptions): MacBuilder;
  signEnvelope(payload: unknown, key: BinaryLike, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  verifyEnvelope(envelope: Record<string, unknown>, key: BinaryLike, options?: Record<string, unknown>): boolean;
  capabilities(): HashCapabilities;
  supportedAlgos(): { hash: string[]; hmac: string[] };
  supportedAlgorithms(): { password: readonly string[]; hash: readonly string[]; hmac: readonly string[] };
  stats(): Record<string, unknown>;
  enterpriseStats(): Readonly<Record<string, unknown>>;
  prometheus(): string;
  health(): Readonly<Record<string, unknown>>;
  healthSnapshot(): Readonly<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
  registerProfile(name: string, definition: Partial<HashPolicyDefinition>, options?: { replace?: boolean }): this;
  setProfile(name: string, overrides?: Partial<HashPolicyDefinition>): this;
  runWithContext<T>(context: Record<string, unknown>, callback: (...args: any[]) => T, ...args: any[]): T;
  updateConfiguration(configuration: Record<string, unknown>): this;
  close(): void;
  dispose(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>;
}

export class Hash extends HashManager {}
export class HashRuntime extends HashManager {}
export class LegacyHash extends Hash {
  createPasswordHash(password: string): Promise<string>;
  createPasswordHashAsync(password: string): Promise<string>;
  verifyPassword(password: string, storedHash: string): Promise<boolean>;
  verifyPasswordAsync(password: string, storedHash: string): Promise<boolean>;
  verifyAndRehashPassword(password: string, storedHash: string): Promise<{ valid: boolean; rehashed: boolean; newHash?: string }>;
  generateToken(byteLength?: number): string | { token: string; expiresAt: Date };
  verifyToken(token: unknown): boolean;
  generateHMAC(message: string, key: BinaryLike, algorithm?: string): string;
  verifyHMAC(message: string, key: BinaryLike, signature: string, algorithm?: string): boolean;
  generateUUID(): string;
  generateSlug(text: string): string;
}

export class KdfScheduler {
  constructor(options?: Record<string, number>);
  run<T>(task: () => Promise<T> | T, options?: Record<string, unknown>): Promise<T>;
  snapshot(): Readonly<Record<string, unknown>>;
  close(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>;
}

export class KdfWorkerPool {
  constructor(options?: Record<string, unknown>);
  execute(request: Record<string, unknown>, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<Uint8Array>;
  snapshot(): Readonly<Record<string, unknown>>;
  close(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>;
}

export class KdfExecutor {
  constructor(options?: Record<string, unknown>);
  derive(request: Record<string, unknown>, options?: Record<string, unknown>): Promise<Uint8Array>;
  capabilities(): Readonly<Record<string, unknown>>;
  close(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>;
}

export class PhcCodec {
  constructor(options?: Record<string, unknown>);
  parse(value: string, options?: Record<string, unknown>): Record<string, unknown>;
  serialize(entry: Record<string, unknown>, options?: Record<string, unknown>): string;
  inspect(value: string): HashRecordInspection;
}

export class LegacyCodec {
  constructor(options?: Record<string, unknown>);
  parse(value: string): Record<string, unknown>;
}

export class HashMetrics {
  constructor(options?: Record<string, unknown>);
  snapshot(): Record<string, unknown>;
  reset(): void;
  toPrometheus(): string;
}

export class HashAudit {
  constructor(options?: Record<string, unknown>);
  redact<T>(value: T): T;
}

export class HashHealth {
  snapshot(): Readonly<Record<string, unknown>>;
  selfTest(): Promise<Readonly<Record<string, unknown>>>;
}

export class HashError extends Error { code: string; status: number; retryable: boolean; details: unknown; }
export class HashConfigurationError extends HashError {}
export class HashPolicyError extends HashError {}
export class HashDecodeError extends HashError {}
export class HashWeakParameterError extends HashError {}
export class HashOversizeError extends HashError {}
export class HashStateError extends HashError {}
export class HashAbortError extends HashError {}
export class HashDeadlineError extends HashError {}
export class HashQueueFullError extends HashError {}
export class HashQueueTimeoutError extends HashError {}
export class HashRuntimeUnsupportedError extends HashError {}
export class HashSecretResolutionError extends HashError {}
export class HashWorkerError extends HashError {}

export interface FunctionalPasswordApi {
  hash(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<{ ok: boolean; needsRehash: boolean }>;
  needsRehash(storedHash: string, policy?: Partial<HashPolicyDefinition>): boolean;
  setPepper(secret?: BinaryLike | null): FunctionalPasswordApi;
  getPepper(): Uint8Array | undefined;
  setFIPSOnly(value: boolean): FunctionalPasswordApi;
  getFIPSOnly(): boolean;
}

export interface HashFacade {
  (): Hash;
  readonly Hash: typeof Hash;
  readonly HashManager: typeof HashManager;
  readonly HashScope: typeof HashScope;
  readonly LegacyHash: typeof LegacyHash;
  readonly instance: Hash;
  readonly core: Record<string, unknown>;
  readonly password: FunctionalPasswordApi;
  sum(data: unknown, options?: DigestOptions): string | Uint8Array;
  sumStream(stream: AsyncIterable<BinaryLike>, options?: DigestOptions): Promise<string | Uint8Array>;
  sumFile(path: string | URL, options?: DigestOptions): Promise<string | Uint8Array>;
  readonly hmac: { sign(key: BinaryLike, data: unknown, options?: HmacOptions): string | Uint8Array; verify(key: BinaryLike, data: unknown, signature: BinaryLike, options?: HmacOptions): boolean };
  stableStringify(value: unknown): string;
  ctEqual(left: BinaryLike, right: BinaryLike): boolean;
  randomBytesSafe(size: number): Uint8Array;
  supportedAlgos(): string[];
  stats(): Record<string, unknown>;
  setPepper(secret?: BinaryLike | null, id?: string): HashFacade;
  getPepper(): Uint8Array | undefined;
  setFIPSOnly(value: boolean): HashFacade;
  getFIPSOnly(): boolean;
  create(options?: HashOptions): HashManager;
  createFocused(options?: HashOptions): Hash;
  make(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  check(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
  verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  verifyAndUpgrade(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  inspect(storedHash: string): HashRecordInspection;
  profile(name: HashProfileName): HashScope;
  with(options?: PasswordOperationOptions): HashScope;
  driver(name: PasswordAlgorithm): HashScope;
  forTenant(tenantId: string): HashScope;
  capabilities(): HashCapabilities;
  health(): Readonly<Record<string, unknown>>;
  doctor(): Promise<Readonly<Record<string, unknown>>>;
  prometheus(): string;
  dispose(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>;
}

declare const hash: HashFacade;
export default hash;

export const BUILTIN_PROFILES: Readonly<Record<string, HashPolicyDefinition>>;
export const HASH_PROFILES: typeof BUILTIN_PROFILES;
export function validatePolicy(policy: HashPolicyDefinition, options?: { production?: boolean }): true;
export function createHash(options?: HashOptions): HashManager;


export interface HashCalibrationReport {
  readonly algorithm: 'scrypt' | 'pbkdf2';
  readonly targetMs: number;
  readonly samples: number;
  readonly recommendation: Readonly<Record<string, number | string>>;
  readonly measurements: readonly Readonly<Record<string, number>>[];
  readonly generatedAt: string;
}

export class HashCalibrator {
  constructor(manager: HashManager);
  calibrate(options?: Record<string, unknown>): Promise<HashCalibrationReport>;
  scrypt(options?: Record<string, unknown>): Promise<HashCalibrationReport>;
  pbkdf2(options?: Record<string, unknown>): Promise<HashCalibrationReport>;
}

export class HashBenchmarker {
  constructor(manager: HashManager);
  run(options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
}

export class HashMigrationPlanner {
  constructor(manager: HashManager);
  plan(records: Iterable<string | { hash?: string }>, options?: PasswordOperationOptions): Readonly<Record<string, unknown>>;
}

export interface HashConfigValidationResult {
  readonly ok: boolean;
  readonly production: boolean;
  readonly errors: readonly Readonly<{ severity: 'error'; code: string; message: string; path: string }>[];
  readonly warnings: readonly Readonly<{ severity: 'warning'; code: string; message: string; path: string }>[];
  readonly safeConfig: Readonly<Record<string, unknown>>;
}
export function validateHashConfig(input?: HashOptions, options?: { production?: boolean }): HashConfigValidationResult;
export function assertHashConfig(input?: HashOptions, options?: { production?: boolean }): HashConfigValidationResult;
