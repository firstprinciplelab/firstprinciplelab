export type Awaitable<T> = T | Promise<T>;
export type BinaryLike = string | Uint8Array | ArrayBuffer;
export type JwtAlgorithm =
  | 'HS256' | 'HS384' | 'HS512'
  | 'RS256' | 'RS384' | 'RS512'
  | 'PS256' | 'PS384' | 'PS512'
  | 'ES256' | 'ES384' | 'ES512'
  | 'Ed25519' | 'Ed448' | 'EdDSA'
  | (string & {});
export type JwtCompatibility = 'v1' | 'compat' | 'strict' | 'production' | 'fips' | (string & {});
export type Duration = number | `${number}${'ms' | 's' | 'm' | 'h' | 'd' | 'w' | 'y'}`;

export interface JwtHeader {
  alg: JwtAlgorithm;
  typ?: string;
  cty?: string;
  kid?: string;
  crit?: string[];
  jwk?: JsonWebKey;
  [claim: string]: unknown;
}

export interface JwtPayload {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  iat?: number;
  jti?: string;
  nonce?: string;
  azp?: string;
  client_id?: string;
  sid?: string;
  cnf?: { jkt?: string; 'x5t#S256'?: string; [key: string]: unknown };
  [claim: string]: unknown;
}

export interface CompatibilityProfile {
  readonly name: string;
  readonly strictBase64Url: boolean;
  readonly strictUtf8: boolean;
  readonly rejectDuplicateHeaderKeys: boolean;
  readonly rejectDangerousKeys: boolean;
  readonly strictClaimTypes: boolean;
  readonly strictExpirationBoundary: boolean;
  readonly requireAlgorithmAllowList: boolean;
  readonly optionalInvalidCredentials: 'ignore' | 'reject';
  readonly minimumHmacBytes: number;
  readonly minimumRsaBits: number;
  readonly failClosedRevocation: boolean;
  readonly allowedAlgorithms?: readonly JwtAlgorithm[];
  readonly limits: Readonly<JwtLimits>;
  readonly [option: string]: unknown;
}

export interface JwtLimits {
  maxTokenBytes?: number;
  maxHeaderBytes?: number;
  maxPayloadBytes?: number;
  maxSignatureBytes?: number;
  maxJsonDepth?: number;
  maxJsonKeys?: number;
  maxArrayItems?: number;
  maxStringBytes?: number;
  maxKidBytes?: number;
  maxTenantIdBytes?: number;
}

export interface JwtKeyEntry {
  id?: string;
  kid?: string;
  material?: JwtKey;
  key?: JwtKey;
  algorithm?: JwtAlgorithm;
  alg?: JwtAlgorithm;
  algorithms?: JwtAlgorithm[];
  status?: 'primary' | 'active' | 'retiring' | 'retired' | 'compromised';
  primary?: boolean;
  signer?: ExternalSigner;
  externalSigner?: ExternalSigner;
  notBefore?: number | Date;
  signUntil?: number | Date;
  verifyUntil?: number | Date;
  tenant?: string;
  issuer?: string;
  audience?: string | string[];
  purposes?: string[];
  [key: string]: unknown;
}

export type JwtKey = BinaryLike | JsonWebKey | CryptoKey | JwtKeyEntry | KeyRing | JwksKeyStore | MultiTenantKeyStore | Map<string, unknown> | Record<string, unknown> | null;
export type KeyResolver = (header: JwtHeader, token: string, context: VerificationContext) => Awaitable<JwtKey | JwtKeyEntry>;

export interface ExternalSignerRequest<T extends JwtPayload = JwtPayload> {
  alg: JwtAlgorithm;
  signingInput: Uint8Array;
  header: JwtHeader;
  payload: T;
  keyId?: string;
  signal?: AbortSignal;
  key?: JwtKey;
  entry?: JwtKeyEntry | null;
}
export type ExternalSigner =
  | ((request: ExternalSignerRequest) => Awaitable<BinaryLike | { signature: BinaryLike }>)
  | { sign(request: ExternalSignerRequest): Awaitable<BinaryLike | { signature: BinaryLike }> };

export interface BaseJwtOptions extends JwtLimits {
  compatibility?: JwtCompatibility | CompatibilityProfile;
  compatibilityProfile?: JwtCompatibility | CompatibilityProfile;
  compatibilityOverrides?: Partial<CompatibilityProfile>;
  limits?: JwtLimits;
  algorithms?: JwtAlgorithm[];
  signal?: AbortSignal;
  deadlineMs?: number;
  timeout?: number;
  clockTimestamp?: number;
  clockTolerance?: number;
  tokenProfile?: string;
  purpose?: string;
  events?: unknown;
  onEvent?: (event: string, payload: unknown) => void;
  [option: string]: unknown;
}

export interface SignOptions<T extends JwtPayload = JwtPayload> extends BaseJwtOptions {
  key?: JwtKey;
  alg?: JwtAlgorithm;
  algorithm?: JwtAlgorithm;
  header?: Partial<JwtHeader>;
  typ?: string;
  kid?: string;
  keyid?: string;
  issuer?: string;
  subject?: string;
  audience?: string | string[];
  nonce?: string;
  jwtid?: string | boolean;
  expiresIn?: Duration;
  notBefore?: Duration;
  noTimestamp?: boolean;
  mutatePayload?: boolean;
  complete?: boolean;
  requireJti?: boolean;
  externalSigner?: ExternalSigner;
  signingKeyResolver?: (request: ExternalSignerRequest<T>) => Awaitable<JwtKey | JwtKeyEntry>;
}

export interface ClaimRule<T = unknown> {
  required?: boolean;
  type?: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'integer';
  enum?: readonly T[];
  min?: number;
  max?: number;
  pattern?: RegExp;
  validate?: (value: T, payload: JwtPayload) => boolean;
}

export interface VerifyOptions<T extends JwtPayload = JwtPayload> extends BaseJwtOptions {
  key?: JwtKey;
  keyResolver?: KeyResolver;
  issuer?: string | string[] | RegExp;
  audience?: string | string[] | RegExp;
  subject?: string | RegExp;
  jwtid?: string | RegExp;
  nonce?: string | RegExp;
  authorizedParty?: string | RegExp;
  clientId?: string | RegExp;
  sessionId?: string | RegExp;
  maxAge?: Duration;
  maxLifetime?: Duration;
  maxIssuedAtFuture?: Duration | number;
  maxExpirationFuture?: Duration | number;
  ignoreExpiration?: boolean;
  ignoreNotBefore?: boolean;
  requiredClaims?: string[];
  forbiddenClaims?: string[];
  requireJti?: boolean;
  claimSchema?: Record<string, string | ClaimRule>;
  schema?: Record<string, string | ClaimRule>;
  claimValidators?: Record<string, (value: unknown, payload: T, context: VerificationContext<T>) => Awaitable<boolean | string | void>>;
  validateClaims?: (payload: T, context: VerificationContext<T>) => Awaitable<boolean | string | void>;
  confirmation?: { jkt?: string; x5tS256?: string; 'x5t#S256'?: string; required?: boolean };
  confirmationJkt?: string;
  confirmationX5tS256?: string;
  requireConfirmation?: boolean;
  complete?: boolean;
  structured?: boolean;
  returnMetadata?: boolean;
  cache?: CacheLike;
  revocationManager?: RevocationManager;
  isRevoked?: (payload: T, header: JwtHeader, context: VerificationContext<T>) => Awaitable<boolean>;
  revocationRequired?: boolean;
  tenant?: string;
}

export interface VerificationContext<T extends JwtPayload = JwtPayload> {
  header: JwtHeader;
  token: string;
  usage?: 'verify';
  signal?: AbortSignal;
  payload?: T;
  policy?: string;
  [key: string]: unknown;
}

export interface CompleteToken<T extends JwtPayload = JwtPayload> {
  header: JwtHeader;
  payload: T;
}
export interface VerifiedToken<T extends JwtPayload = JwtPayload> extends CompleteToken<T> {
  algorithm: JwtAlgorithm;
  kid: string | null;
  policy: string;
  verifiedAt: number;
  key?: { id?: string; status?: string };
}
export interface SignedToken<T extends JwtPayload = JwtPayload> extends CompleteToken<T> {
  token: string;
  signature: Uint8Array;
  alg: JwtAlgorithm;
  kid?: string;
}
export type SafeResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

export function sign<T extends JwtPayload = JwtPayload>(payload: T, key: JwtKey, options?: SignOptions<T> & { complete?: false }): Promise<string>;
export function sign<T extends JwtPayload = JwtPayload>(payload: T, key: JwtKey, options: SignOptions<T> & { complete: true }): Promise<SignedToken<T>>;
export function verify<T extends JwtPayload = JwtPayload>(token: string, key: JwtKey | KeyResolver, options?: VerifyOptions<T> & { complete?: false; returnMetadata?: false; structured?: false }): Promise<T>;
export function verify<T extends JwtPayload = JwtPayload>(token: string, key: JwtKey | KeyResolver, options: VerifyOptions<T> & { complete: true; returnMetadata?: false; structured?: false }): Promise<CompleteToken<T>>;
export function verify<T extends JwtPayload = JwtPayload>(token: string, key: JwtKey | KeyResolver, options: VerifyOptions<T> & ({ returnMetadata: true } | { structured: true })): Promise<VerifiedToken<T>>;
export function verifySafe<T extends JwtPayload = JwtPayload>(token: string, key: JwtKey | KeyResolver, options?: VerifyOptions<T>): Promise<SafeResult<T | CompleteToken<T> | VerifiedToken<T>>>;

export function decode<T extends JwtPayload = JwtPayload>(token: string, options?: BaseJwtOptions & { complete?: false }): T;
export function decode<T extends JwtPayload = JwtPayload>(token: string, options: BaseJwtOptions & { complete: true }): CompleteToken<T> & { signature: Uint8Array };
export const decodeToken: typeof decode;
export const decodeUnverified: typeof decode;
export function inspectToken<T extends JwtPayload = JwtPayload>(token: string, options?: BaseJwtOptions): unknown;
export function decodeJSON(input: string, options?: { strict?: boolean; strictUtf8?: boolean; returnText?: boolean }): unknown;
export function decodePartBuffer(input: string, options?: { strict?: boolean; allowEmpty?: boolean }): Uint8Array;

export interface CacheLike {
  get?(key: string): Awaitable<unknown>;
  set?(key: string, value: unknown, ttl?: number): Awaitable<unknown>;
  add?(key: string, value: unknown, ttl?: number): Awaitable<boolean>;
  setIfAbsent?(key: string, value: unknown, ttl?: number): Awaitable<boolean>;
  delete?(key: string): Awaitable<unknown>;
}

export function revoke(tokenOrJti: string | CompleteToken, cache: CacheLike, options?: Record<string, unknown>): Promise<boolean>;
export function isRevoked(tokenOrJti: string, cache: CacheLike, options?: Record<string, unknown>): Promise<boolean>;
export function tokenFingerprint(token: string): string;

export interface JwtRequest {
  headers?: Record<string, string | string[] | undefined>;
  method?: string;
  url?: string;
  [key: string]: unknown;
}
export interface JwtResponse {
  statusCode?: number;
  headersSent?: boolean;
  setHeader?(name: string, value: string): unknown;
  status?(code: number): JwtResponse;
  json?(body: unknown): unknown;
  end?(body?: string): unknown;
  [key: string]: unknown;
}
export type JwtMiddleware = (req: JwtRequest, res: JwtResponse, next: (error?: unknown) => unknown) => Promise<unknown>;
export interface AuthenticateOptions<T extends JwtPayload = JwtPayload> extends VerifyOptions<T> {
  secret?: JwtKey | ((req: JwtRequest, res: JwtResponse) => Awaitable<JwtKey>);
  runtime?: JwtRuntime;
  verifier?: (token: string, options?: VerifyOptions<T>) => Awaitable<T | VerifiedToken<T>>;
  credentialsRequired?: boolean;
  invalidCredentials?: 'reject' | 'ignore';
  userProperty?: string;
  authProperty?: string;
  headerName?: string;
  cookieName?: string;
  cookieConflict?: 'reject' | 'header' | 'cookie';
  csrf?: boolean | Record<string, unknown>;
  verifyOptions?: VerifyOptions<T> | ((req: JwtRequest, res: JwtResponse) => Awaitable<VerifyOptions<T>>);
  extractors?: Array<(req: JwtRequest) => Awaitable<string | null | undefined>>;
  onError?: (error: unknown, req: JwtRequest, res: JwtResponse, next: Function) => unknown;
}
export function authenticate<T extends JwtPayload = JwtPayload>(options?: AuthenticateOptions<T>): JwtMiddleware;
export function extractJwtCredential(req: JwtRequest, options?: AuthenticateOptions): { token: string | null; source: string | null };

export interface KeyRingOptions { name?: string; events?: unknown; clock?: () => number; }
export class KeyRing {
  constructor(entries?: JwtKeyEntry[], options?: KeyRingOptions);
  readonly name: string;
  add(input: JwtKeyEntry | JwtKey, options?: Partial<JwtKeyEntry>): this;
  remove(kid: string): boolean;
  rotate(input: JwtKeyEntry | JwtKey, options?: Record<string, unknown>): JwtKeyEntry;
  retire(kid: string, options?: Record<string, unknown>): JwtKeyEntry;
  compromise(kid: string, options?: Record<string, unknown>): JwtKeyEntry;
  require(kid: string): JwtKeyEntry;
  selectForSign(context?: Record<string, unknown>): Promise<JwtKeyEntry> | JwtKeyEntry;
  selectSigningKey(context?: Record<string, unknown>): Promise<JwtKeyEntry> | JwtKeyEntry;
  getKey(kid?: string, header?: JwtHeader, token?: string, context?: VerificationContext): JwtKeyEntry;
  warmup(options?: BaseJwtOptions): Promise<unknown[]>;
  publishJwks(options?: { failFast?: boolean }): Promise<{ jwks: { keys: JsonWebKey[] }; etag: string; errors: unknown[] }>;
  snapshot(): unknown;
  health(options?: Record<string, unknown>): { ready: boolean; [key: string]: unknown };
}

export interface JwksKeyStoreOptions {
  jwksUri?: string;
  uri?: string;
  url?: string;
  fetch?: typeof globalThis.fetch;
  cache?: CacheLike;
  timeout?: number;
  coolDown?: number;
  cacheTtl?: number;
  staleTtl?: number;
  maxCacheTtl?: number;
  maxResponseBytes?: number;
  maxKeys?: number;
  maxJwkBytes?: number;
  maxKidBytes?: number;
  negativeTtl?: number;
  maxNegativeEntries?: number;
  maxRefreshesPerMinute?: number;
  maxPendingMisses?: number;
  circuitFailures?: number;
  circuitOpenMs?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  backoffJitter?: number;
  maxRedirects?: number;
  allowedHosts?: string[];
  allowInsecureHttp?: boolean;
  allowPrivateNetworks?: boolean;
  requireJsonContentType?: boolean;
  allowPrivateJwks?: boolean;
  allowSymmetricJwks?: boolean;
  backgroundRefresh?: boolean;
  [key: string]: unknown;
}
export class JwksKeyStore {
  constructor(options: JwksKeyStoreOptions);
  getKey(kid?: string, header?: JwtHeader, token?: string, context?: VerificationContext): Promise<JsonWebKey>;
  ensureFresh(context?: { signal?: AbortSignal }): Promise<void>;
  refresh(options?: boolean | { force?: boolean; overrideBackoff?: boolean; reason?: string; signal?: AbortSignal }): Promise<boolean>;
  warmup(): Promise<void>;
  startBackgroundRefresh(): this;
  close(): void;
  getMetrics(): Record<string, number | unknown>;
  snapshot(): unknown;
  health(): { ready: boolean; state: string; [key: string]: unknown };
}
export function createJWKSKeyStore(options: JwksKeyStoreOptions): JwksKeyStore;
export function createJWKSKeyResolver(options: JwksKeyStoreOptions): KeyResolver & { store: JwksKeyStore };

export interface MultiTenantKeyStoreOptions {
  tenants: Map<string, JwtKey> | Record<string, JwtKey>;
  defaultTenant?: string;
  resolveTenant?: (header: JwtHeader, token: string, context: VerificationContext) => Awaitable<string>;
  maxTenantIdBytes?: number;
  [key: string]: unknown;
}
export class MultiTenantKeyStore {
  constructor(options: MultiTenantKeyStoreOptions);
  getKey(kid?: string, header?: JwtHeader, token?: string, context?: VerificationContext): Promise<JwtKey>;
  snapshot(): unknown;
  health(): { ready: boolean; [key: string]: unknown };
}
export function createMultiTenantKeyStore(options: MultiTenantKeyStoreOptions): MultiTenantKeyStore;

export class RevocationManager {
  constructor(options?: { cache?: CacheLike; redis?: unknown; failClosed?: boolean; prefix?: string; [key: string]: unknown });
  check<T extends JwtPayload>(payload: T, header?: JwtHeader, context?: Record<string, unknown>): Promise<void>;
  revoke(tokenOrPayload: string | CompleteToken, options?: Record<string, unknown>): Promise<boolean>;
  revokeSubjectBefore(subject: string, timestamp?: number, options?: Record<string, unknown>): Promise<boolean>;
  revokeSession(sessionId: string, timestamp?: number, options?: Record<string, unknown>): Promise<boolean>;
  revokeTenantBefore(tenant: string, timestamp?: number, options?: Record<string, unknown>): Promise<boolean>;
  revokeSigningKey(kid: string, timestamp?: number, options?: Record<string, unknown>): Promise<boolean>;
  consumeRefreshToken(payload: JwtPayload, options?: Record<string, unknown>): Promise<boolean>;
  health(): { ready: boolean; [key: string]: unknown };
  snapshot(): unknown;
  close(): void;
}

export interface TokenPolicyOptions extends BaseJwtOptions {
  sign?: SignOptions;
  verify?: VerifyOptions;
  typ?: string;
  requiredTyp?: string | string[];
  algorithm?: JwtAlgorithm;
  algorithms?: JwtAlgorithm[];
  issuer?: VerifyOptions['issuer'];
  audience?: VerifyOptions['audience'];
  subject?: VerifyOptions['subject'];
  requiredClaims?: string[];
  forbiddenClaims?: string[];
  requireJti?: boolean;
  defaultTtl?: Duration;
  maxLifetime?: Duration;
  [key: string]: unknown;
}
export class TokenPolicy {
  constructor(name: string, options?: TokenPolicyOptions);
  readonly name: string;
  readonly options: Readonly<TokenPolicyOptions>;
  signOptions(overrides?: SignOptions): SignOptions;
  verifyOptions(overrides?: VerifyOptions): VerifyOptions;
  validateHeader(header: JwtHeader, options?: BaseJwtOptions): JwtHeader;
}
export class TokenPolicyRegistry {
  constructor(policies?: Record<string, TokenPolicyOptions | TokenPolicy>);
  register(name: string, options?: TokenPolicyOptions | TokenPolicy, config?: { replace?: boolean }): TokenPolicy;
  get(name?: string): TokenPolicy;
  has(name: string): boolean;
  names(): string[];
  snapshot(): Record<string, TokenPolicyOptions>;
}
export function createTokenPolicy(name: string, options?: TokenPolicyOptions): TokenPolicy;
export const defaultTokenPolicyRegistry: TokenPolicyRegistry;

export class TokenBuilder<T extends JwtPayload = JwtPayload> {
  claim<K extends string, V>(name: K, value: V): TokenBuilder<T & Record<K, V>>;
  claims<V extends JwtPayload>(values: V): TokenBuilder<T & V>;
  subject(value: string): this;
  issuer(value: string): this;
  audience(value: string | string[]): this;
  nonce(value: string): this;
  session(value: string): this;
  tenant(value: string): this;
  id(value?: string | boolean): this;
  expiresIn(value: Duration): this;
  notBefore(value: Duration): this;
  type(value: string): this;
  algorithm(value: JwtAlgorithm): this;
  keyId(value: string): this;
  header(name: string, value: unknown): this;
  headers(values: Partial<JwtHeader>): this;
  as(profile: string): this;
  using(key: JwtKey): this;
  context(values?: Record<string, unknown>): this;
  sign(options?: SignOptions<T>): Promise<string | SignedToken<T>>;
}
export class VerificationBuilder<T extends JwtPayload = JwtPayload> {
  as(profile: string): this;
  fromIssuer(value: VerifyOptions['issuer']): this;
  forAudience(value: VerifyOptions['audience']): this;
  subject(value: VerifyOptions['subject']): this;
  nonce(value: VerifyOptions['nonce']): this;
  require(...claims: Array<string | string[]>): this;
  forbid(...claims: Array<string | string[]>): this;
  algorithms(...algorithms: Array<JwtAlgorithm | JwtAlgorithm[]>): this;
  clockTolerance(value: number): this;
  maxAge(value: Duration): this;
  using(key: JwtKey): this;
  revocation(manager: RevocationManager): this;
  context(values?: Record<string, unknown>): this;
  complete(value?: boolean): this;
  verify(options?: VerifyOptions<T>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
  safe(options?: VerifyOptions<T>): Promise<SafeResult<T | CompleteToken<T> | VerifiedToken<T>>>;
}

export interface JwtRuntimeOptions {
  compatibility?: JwtCompatibility | CompatibilityProfile;
  compatibilityOverrides?: Partial<CompatibilityProfile>;
  key?: JwtKey;
  signKey?: JwtKey;
  signingKey?: JwtKey;
  verifyKey?: JwtKey;
  verificationKey?: JwtKey;
  keys?: JwtKeyEntry[];
  keyRing?: KeyRing;
  policies?: TokenPolicyRegistry | Record<string, TokenPolicyOptions>;
  revocation?: RevocationManager | Record<string, unknown>;
  cache?: CacheLike;
  sign?: SignOptions;
  verify?: VerifyOptions;
  defaults?: BaseJwtOptions;
  metrics?: JwtMetrics | boolean | Record<string, unknown>;
  audit?: JwtAudit | Record<string, unknown>;
  events?: unknown;
  logger?: unknown;
  [key: string]: unknown;
}
export class JwtRuntime {
  constructor(options?: JwtRuntimeOptions);
  readonly compatibility: CompatibilityProfile;
  readonly policies: TokenPolicyRegistry;
  readonly metrics: JwtMetrics;
  readonly audit: JwtAudit;
  readonly keyRing: KeyRing | null;
  readonly revocation: RevocationManager | null;
  closed: boolean;
  use(plugin: Record<string, unknown>): this;
  registerResource<T>(resource: T): T;
  profile(name: string, options: TokenPolicyOptions): this;
  profile(name: string): ScopedJwtRuntime;
  token<T extends JwtPayload = JwtPayload>(payload?: T, options?: SignOptions<T>): TokenBuilder<T>;
  verifier<T extends JwtPayload = JwtPayload>(token: string, options?: VerifyOptions<T>): VerificationBuilder<T>;
  authenticate<T extends JwtPayload = JwtPayload>(options?: AuthenticateOptions<T>): JwtMiddleware;
  runWithContext<T>(context: Record<string, unknown>, callback: (...args: any[]) => T, ...args: any[]): T;
  context(): Record<string, unknown> | undefined;
  sign<T extends JwtPayload = JwtPayload>(payload: T, options?: SignOptions<T>): Promise<string | SignedToken<T>>;
  sign<T extends JwtPayload = JwtPayload>(payload: T, key: JwtKey, options?: SignOptions<T>): Promise<string | SignedToken<T>>;
  verify<T extends JwtPayload = JwtPayload>(token: string, options?: VerifyOptions<T>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
  verify<T extends JwtPayload = JwtPayload>(token: string, key: JwtKey | KeyResolver, options?: VerifyOptions<T>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
  verifySafe<T extends JwtPayload = JwtPayload>(token: string, options?: VerifyOptions<T>): Promise<SafeResult<T | CompleteToken<T> | VerifiedToken<T>>>;
  createSigner<T extends JwtPayload = JwtPayload>(key?: JwtKey, defaults?: SignOptions<T>): CompiledSigner<T>;
  createVerifier<T extends JwtPayload = JwtPayload>(key?: JwtKey | KeyResolver, defaults?: VerifyOptions<T>): CompiledVerifier<T>;
  warmup(options?: BaseJwtOptions): Promise<Record<string, unknown>>;
  health(): { ready: boolean; live: boolean; [key: string]: unknown };
  snapshot(): unknown;
  close(): Promise<void>;
}
export interface ScopedJwtRuntime {
  readonly name: string;
  token<T extends JwtPayload = JwtPayload>(payload?: T, options?: SignOptions<T>): TokenBuilder<T>;
  verifier<T extends JwtPayload = JwtPayload>(token: string, options?: VerifyOptions<T>): VerificationBuilder<T>;
  sign<T extends JwtPayload = JwtPayload>(payload: T, keyOrOptions?: JwtKey | SignOptions<T>, options?: SignOptions<T>): Promise<string | SignedToken<T>>;
  verify<T extends JwtPayload = JwtPayload>(token: string, keyOrOptions?: JwtKey | VerifyOptions<T>, options?: VerifyOptions<T>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
  verifySafe<T extends JwtPayload = JwtPayload>(token: string, keyOrOptions?: JwtKey | VerifyOptions<T>, options?: VerifyOptions<T>): Promise<SafeResult<T | CompleteToken<T> | VerifiedToken<T>>>;
}
export function createJwtRuntime(options?: JwtRuntimeOptions): JwtRuntime;

export interface CompiledSigner<T extends JwtPayload = JwtPayload> {
  (payload: T, options?: SignOptions<T>): Promise<string | SignedToken<T>>;
  token(payload?: T, options?: SignOptions<T>): TokenBuilder<T>;
  warmup?(): Promise<unknown>;
}
export interface CompiledVerifier<T extends JwtPayload = JwtPayload> {
  (token: string, options?: VerifyOptions<T>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
  safe(token: string, options?: VerifyOptions<T>): Promise<SafeResult<T | CompleteToken<T> | VerifiedToken<T>>>;
  builder(token: string, options?: VerifyOptions<T>): VerificationBuilder<T>;
  warmup?(): Promise<unknown>;
}
export function createSigner<T extends JwtPayload = JwtPayload>(key: JwtKey, defaults?: SignOptions<T>): CompiledSigner<T>;
export function createVerifier<T extends JwtPayload = JwtPayload>(key: JwtKey | KeyResolver, defaults?: VerifyOptions<T>): CompiledVerifier<T>;

export class JwtMetrics {
  constructor(options?: Record<string, unknown>);
  increment(name: string, labels?: Record<string, unknown>, value?: number): void;
  observe(name: string, value: number, labels?: Record<string, unknown>): void;
  record(operation: string, durationMs: number, error?: unknown, labels?: Record<string, unknown>): void;
  timer(operation: string, labels?: Record<string, unknown>): (error?: unknown, extraLabels?: Record<string, unknown>) => void;
  snapshot(): unknown;
  prometheus(): string;
  reset(): void;
}
export class JwtAudit {
  constructor(options?: Record<string, unknown>);
  emit(event: string, payload?: Record<string, unknown>): void;
  snapshot(): unknown;
}
export class JwtContext {
  static run<T>(context: Record<string, unknown>, callback: (...args: any[]) => T, ...args: any[]): T;
  static current(): Record<string, unknown> | undefined;
  static get<T = unknown>(key: string): T | undefined;
}
export class JwtDoctor {
  constructor(options?: Record<string, unknown>);
  run(): { ok: boolean; findings: Array<{ level: string; code: string; message: string; [key: string]: unknown }>; [key: string]: unknown };
}
export function diagnoseJwt(options?: Record<string, unknown>): ReturnType<JwtDoctor['run']>;

export interface JweOptions extends JwtLimits {
  alg?: 'dir' | 'RSA-OAEP-256' | 'ECDH-ES';
  enc?: 'A256GCM';
  header?: Record<string, unknown>;
  complete?: boolean;
  maxEncryptedKeyBytes?: number;
  maxIvBytes?: number;
  maxCiphertextBytes?: number;
  maxTagBytes?: number;
  maxPlaintextBytes?: number;
  raw?: boolean;
  json?: boolean;
  [key: string]: unknown;
}
export function encrypt<T = unknown>(plaintext: T, key: JwtKey, options?: JweOptions & { complete?: false }): Promise<string>;
export function encrypt<T = unknown>(plaintext: T, key: JwtKey, options: JweOptions & { complete: true }): Promise<{ token: string; header: Record<string, unknown>; encryptedKey: Uint8Array; iv: Uint8Array; ciphertext: Uint8Array; tag: Uint8Array }>;
export function decryptJwe<T = unknown>(token: string, key: JwtKey, options?: JweOptions & { complete?: false }): Promise<T>;
export function decryptJwe<T = unknown>(token: string, key: JwtKey, options: JweOptions & { complete: true }): Promise<{ header: Record<string, unknown>; plaintext: Uint8Array; value: T }>;
export function signThenEncrypt(payload: JwtPayload, signingKey: JwtKey, encryptionKey: JwtKey, options: Record<string, unknown>): Promise<string>;
export function decryptThenVerify<T extends JwtPayload = JwtPayload>(token: string, decryptionKey: JwtKey, verificationKey: JwtKey, options: Record<string, unknown>): Promise<T | CompleteToken<T> | VerifiedToken<T>>;
export const jwe: Readonly<{ encrypt: typeof encrypt; decrypt: typeof decryptJwe; signThenEncrypt: typeof signThenEncrypt; decryptThenVerify: typeof decryptThenVerify; algorithms: readonly string[]; encryptions: readonly string[] }>;

export interface DPoPProofInput { method: string; url: string; accessToken?: string; nonce?: string; jti?: string; iat?: number; }
export interface DPoPVerifyOptions extends BaseJwtOptions {
  method: string;
  url: string;
  accessToken?: string;
  accessTokenPayload?: JwtPayload;
  nonce?: string;
  replayCache?: CacheLike;
  replayRequired?: boolean;
  replayPrefix?: string;
  replayTtl?: number;
}
export function createDPoPProof(input: DPoPProofInput, privateKey: JwtKey, options?: SignOptions & { publicJwk?: JsonWebKey }): Promise<string>;
export function verifyDPoPProof(proof: string, options: DPoPVerifyOptions): Promise<VerifiedToken & { thumbprint: string; claims: JwtPayload; jwk: JsonWebKey }>;
export const dpop: Readonly<{ create: typeof createDPoPProof; verify: typeof verifyDPoPProof; algorithms: readonly JwtAlgorithm[] }>;

export function jwkThumbprint(jwk: JsonWebKey): string;
export function exportPublicJwk(key: JwtKey): Promise<JsonWebKey>;
export function jwksEtag(jwks: { keys: JsonWebKey[] }): string;
export function confirmationClaim(input: { jkt?: string; x5tS256?: string; 'x5t#S256'?: string }): { jkt?: string; 'x5t#S256'?: string };
export function assertConfirmationBinding(payload: JwtPayload, expected?: { jkt?: string; x5tS256?: string; 'x5t#S256'?: string; required?: boolean }, options?: { required?: boolean; requireSingleMethod?: boolean }): boolean;
export function certificateThumbprint(certificate: BinaryLike | unknown): string;
export function accessTokenHash(token: string): string;

export interface KeyClassification { kind: string; family?: string; type?: string; format?: string; curve?: string; alg?: JwtAlgorithm; bits?: number; [key: string]: unknown; }
export function classifyKey(key: JwtKey): KeyClassification;
export function assertKeyCompatible(key: JwtKey, algorithm: JwtAlgorithm, usage: 'sign' | 'verify', options?: BaseJwtOptions): KeyClassification;
export function isAsymmetricKey(key: JwtKey): boolean;
export function isSymmetricKey(key: JwtKey): boolean;
export function clearKeyCache(): void;
export function setKeyCacheSize(size: number): void;
export function getKeyCacheMetrics(): unknown;

export interface AlgorithmImplementation {
  sign(algorithm: JwtAlgorithm, input: Uint8Array, key: unknown, options?: BaseJwtOptions): Awaitable<Uint8Array>;
  verify(algorithm: JwtAlgorithm, input: Uint8Array, signature: Uint8Array, key: unknown, options?: BaseJwtOptions): Awaitable<boolean>;
}
export const ALGORITHMS: Readonly<Record<string, unknown>>;
export function listAlgorithms(): string[];
export function registerAlgorithm(name: JwtAlgorithm, configuration: Record<string, unknown>, implementation: AlgorithmImplementation, options?: { replace?: boolean }): void;
export function unregisterAlgorithm(name: JwtAlgorithm): boolean;

export const oauthProfiles: Readonly<Record<string, TokenPolicyOptions>>;
export function installOAuthProfiles(registry?: TokenPolicyRegistry): TokenPolicyRegistry;
export const COMPATIBILITY_PROFILES: Readonly<Record<string, CompatibilityProfile>>;
export function resolveCompatibilityProfile(profile?: JwtCompatibility | CompatibilityProfile, overrides?: Partial<CompatibilityProfile>): CompatibilityProfile;

export class JWTError extends Error { code: string; status: number; category: string; retryable: boolean; expose: boolean; publicMessage: string; operation?: string; details?: unknown; toJSON(options?: { includeDetails?: boolean; public?: boolean }): Record<string, unknown>; }
export class InvalidTokenError extends JWTError {}
export class TokenTooLargeError extends InvalidTokenError {}
export class InvalidHeaderError extends JWTError {}
export class InvalidCriticalHeaderError extends InvalidHeaderError {}
export class InvalidPayloadError extends JWTError {}
export class InvalidSignatureError extends JWTError {}
export class InvalidAlgorithmError extends JWTError {}
export class InvalidKeyError extends JWTError {}
export class KeyNotFoundError extends JWTError {}
export class TokenExpiredError extends JWTError { expiredAt: Date; }
export class NotBeforeError extends JWTError { date: Date; }
export class InvalidClaimError extends JWTError {}
export class TokenRevokedError extends JWTError {}
export class RevocationBackendError extends JWTError {}
export class JWTConfigurationError extends JWTError {}
export class JWTPolicyError extends JWTError {}
export class JWTTimeoutError extends JWTError {}
export class JWKSFetchError extends JWTError {}
export class JWKSValidationError extends JWTError {}
export class JWEError extends JWTError {}
export class DPoPError extends JWTError {}
export const errors: Readonly<Record<string, typeof JWTError>>;

export type JwtSecretEncoding = 'base64' | 'base64url' | 'hex';

export interface GeneratedJwtSecret {
  type: 'secret';
  bytes: number;
  encoding: JwtSecretEncoding;
  prefix: string;
  value: string;
  encoded: string;
  fingerprint: string;
}

export interface GeneratedJwtKey {
  algorithm: JwtAlgorithm;
  kid: string;
  type: 'secret' | 'rsa' | 'ec' | 'ed25519' | 'ed448';
  bytes?: number;
  encoding?: JwtSecretEncoding;
  secret?: string;
  publicKey?: string;
  privateKey?: string;
  fingerprint?: string;
  publicFingerprint?: string;
}

export interface JwtSecretGenerateOptions {
  bytes?: number;
  encoding?: JwtSecretEncoding;
  prefix?: boolean;
}

export interface PersistEnvironmentSecretOptions {
  name?: string;
  env?: string;
  force?: boolean;
}

export interface PersistedEnvironmentSecret {
  name: string;
  file: string;
  created: boolean;
  replaced: boolean;
  bytes?: number;
  encoding?: JwtSecretEncoding;
  fingerprint: string;
}

export function generateJwtSecret(options?: JwtSecretGenerateOptions): Promise<GeneratedJwtSecret>;
export function generateJwtKey(algorithm?: JwtAlgorithm, options?: {
  kid?: string;
  bytes?: number;
  encoding?: JwtSecretEncoding;
  prefix?: boolean;
  modulusLength?: number;
  passphrase?: string;
}): Promise<GeneratedJwtKey>;
export function persistEnvironmentSecret(secret: string | GeneratedJwtSecret, file?: string, options?: PersistEnvironmentSecretOptions): Promise<PersistedEnvironmentSecret>;
export function persistGeneratedKey(result: GeneratedJwtKey, directory: string, options?: { force?: boolean; reveal?: boolean }): Promise<GeneratedJwtKey & { files: Record<string, string> }>;
export function readKeyInput(input: unknown): Promise<unknown>;
export function safeKeyDescription(input: unknown): KeyClassification;

export class JwtSecretGenerateCommand {
  signature: string;
  description: string;
  constructor(app?: unknown);
  parse(inputArgs?: string[]): boolean;
  handle(bytes?: number | string | Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown>;
}

export const JWT_COMMANDS: readonly unknown[];
export class JwtServiceProvider {
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  tearDown(): Promise<void>;
}

export interface JwtFacade {
  sign: typeof sign;
  verify: typeof verify;
  verifySafe: typeof verifySafe;
  decode: typeof decode;
  decodeUnverified: typeof decodeUnverified;
  inspect: typeof inspectToken;
  revoke: typeof revoke;
  isRevoked: typeof isRevoked;
  authenticate: typeof authenticate;
  extractJwtCredential: typeof extractJwtCredential;
  createSigner: typeof createSigner;
  createVerifier: typeof createVerifier;
  createRuntime: typeof createJwtRuntime;
  createJwtRuntime: typeof createJwtRuntime;
  createJWKSKeyStore: typeof createJWKSKeyStore;
  createJWKSKeyResolver: typeof createJWKSKeyResolver;
  createMultiTenantKeyStore: typeof createMultiTenantKeyStore;
  KeyRing: typeof KeyRing;
  RevocationManager: typeof RevocationManager;
  TokenPolicy: typeof TokenPolicy;
  TokenPolicyRegistry: typeof TokenPolicyRegistry;
  JwtRuntime: typeof JwtRuntime;
  JwtMetrics: typeof JwtMetrics;
  JwtAudit: typeof JwtAudit;
  JwtContext: typeof JwtContext;
  JwtDoctor: typeof JwtDoctor;
  diagnose: typeof diagnoseJwt;
  commands: typeof JWT_COMMANDS;
  jwe: typeof jwe;
  encrypt: typeof encrypt;
  decrypt: typeof decryptJwe;
  dpop: typeof dpop;
  confirmation: Readonly<{ confirmationClaim: typeof confirmationClaim; assertConfirmationBinding: typeof assertConfirmationBinding; certificateThumbprint: typeof certificateThumbprint; accessTokenHash: typeof accessTokenHash }>;
  classifyKey: typeof classifyKey;
  assertKeyCompatible: typeof assertKeyCompatible;
  jwkThumbprint: typeof jwkThumbprint;
  exportPublicJwk: typeof exportPublicJwk;
  tokenFingerprint: typeof tokenFingerprint;
  errors: typeof errors;
  algorithms: typeof ALGORITHMS;
  listAlgorithms: typeof listAlgorithms;
  profiles: typeof COMPATIBILITY_PROFILES;
}

declare const jwt: JwtFacade;
export default jwt;
