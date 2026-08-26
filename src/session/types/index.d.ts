export type SessionProfile = 'compat' | 'enterprise' | 'production' | 'strict' | 'stateless' | 'test';
export type SessionDriver = 'native' | 'memory' | 'redis' | 'mongo' | 'mongodb' | 'stateless' | 'cookie' | 'cookies' | string;
export type SessionConflictPolicy = 'last-write-wins' | 'reject' | 'merge';
export type SessionWriteMode = 'beforeEnd' | 'afterEnd';
export type SessionLateMutationPolicy = 'warn' | 'reject' | 'persist';
export type SessionOverflowPolicy = 'reject' | 'drop-touch' | 'drop-oldest';
export type SessionData = Record<string, unknown>;
export type SessionPath = string | readonly string[];
export type Awaitable<T> = T | Promise<T>;

export interface SessionKeyDefinition {
  id?: string;
  kid?: string;
  secret: string | Uint8Array;
  primary?: boolean;
}

export interface SessionCookieOptions {
  profile?: 'strict' | 'spa' | 'cross-site' | 'dev' | string;
  path?: string;
  domain?: string;
  httpOnly?: boolean;
  secure?: boolean | 'auto';
  sameSite?: 'Lax' | 'Strict' | 'None' | 'lax' | 'strict' | 'none';
  priority?: 'Low' | 'Medium' | 'High' | 'low' | 'medium' | 'high';
  partitioned?: boolean;
  prefixPolicy?: 'none' | 'auto' | 'host' | 'secure';
  aliases?: string[];
  maxAge?: number;
  expires?: Date;
}

export interface SessionSerializerOptions {
  maxDepth?: number;
  maxKeys?: number;
  maxArrayItems?: number;
  maxNodes?: number;
  maxKeyBytes?: number;
  maxValueBytes?: number;
  maxSessionBytes?: number;
  maxWorkUnits?: number;
  mode?: 'strip' | 'reject';
  getterPolicy?: 'skip' | 'reject' | 'invoke';
  toJSONPolicy?: 'allow' | 'reject' | 'skip';
  allowDate?: boolean;
  hash?: boolean;
}

export interface SessionCommitOptions {
  writeMode?: SessionWriteMode;
  commitOnClose?: boolean;
  deadlineMs?: number;
  drainTimeoutMs?: number;
  maxPasses?: number;
  maxInFlight?: number;
  maxQueued?: number;
  maxQueuedBytes?: number;
  overflow?: SessionOverflowPolicy;
  lateMutation?: SessionLateMutationPolicy;
}

export interface SessionTokenOptions {
  writeVersion?: 2 | 3;
  audience?: string;
  namespace?: string;
  purpose?: string;
  clockSkewMs?: number;
  maxBytes?: number;
  maxTokenBytes?: number;
  rejectExpired?: boolean;
}

export interface SessionConcurrencyOptions {
  lockTimeoutMs?: number;
  lockTtlMs?: number;
  maxLockKeys?: number;
  mergeRetries?: number;
}

export interface SessionInvalidationOptions {
  enabled?: boolean;
  required?: boolean;
  channel?: string;
  nodeId?: string;
  secret?: string | Uint8Array;
  replayWindowMs?: number;
  maxBytes?: number;
  dedupeEntries?: number;
  authenticated?: boolean;
  requireAuthentication?: boolean;
  binding?: string;
  publisherBinding?: string;
  subscriberBinding?: string;
  streamBinding?: string;
  allowSharedClient?: boolean;
  stream?: string;
  deadLetterStream?: string;
  group?: string;
  consumer?: string;
  maxLength?: number;
  batchSize?: number;
  blockMs?: number;
  pollErrorDelayMs?: number;
  maxAttempts?: number;
  durable?: boolean | Record<string, unknown>;
}

export interface SessionRegistryOptions {
  enabled?: boolean;
  driver?: 'memory' | 'redis' | 'mongo' | string;
  binding?: string;
  name?: string;
  prefix?: string;
  collection?: string;
  ttlMs?: number;
  maxEntries?: number;
  pruneBudgetMs?: number;
  pruneMaxPerTick?: number;
}

export interface SessionRevocationOptions {
  enabled?: boolean;
  driver?: 'memory' | 'redis' | 'mongo' | string;
  binding?: string;
  failClosed?: boolean;
  prefix?: string;
  collection?: string;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
}

export interface SessionObservabilityOptions {
  enabled?: boolean;
  prefix?: string;
  historyLimit?: number;
  slowMs?: number;
  flightRecorder?: boolean;
  maxHistoryBytes?: number;
  redact?: boolean;
}

export interface SessionProviderOptions {
  enabled?: boolean;
  bootSummary?: boolean;
  doctorOnBoot?: boolean;
  healthCheckOnBoot?: boolean;
  registerCommands?: boolean;
  viewIntegration?: boolean;
  syncConsole?: boolean;
  failFast?: boolean;
  bootTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  bindingCollision?: 'preserve' | 'replace' | 'error';
  strictSecretPlaceholders?: boolean;
  requireDurableStore?: boolean;
  requireDistributedRegistry?: boolean;
  requireDistributedRevocation?: boolean;
  requireAuthenticatedInvalidation?: boolean;
  teardownFailFast?: boolean;
}

export interface SessionHealthOptions {
  eager?: boolean;
  failFast?: boolean;
  maxQueueUtilization?: number;
  maxQueuedBytesUtilization?: number;
  requireInvalidation?: boolean;
  requireRevocation?: boolean;
}

export interface SessionProviderState {
  state: 'new' | 'registering' | 'registered' | 'disabled' | 'booting' | 'ready' | 'degraded' | 'failed' | 'stopping' | 'stopped' | string;
  registered: boolean;
  booted: boolean;
  degraded: boolean;
  failed: boolean;
}

export interface SessionProviderReport extends Record<string, unknown> {
  ok: boolean;
  state: string;
}

export interface SessionOptions<T extends SessionData = SessionData> {
  profile?: SessionProfile;
  production?: boolean;
  failFast?: boolean;
  provider?: SessionProviderOptions;
  driver?: SessionDriver;
  secret?: string | Uint8Array;
  secrets?: Array<string | Uint8Array>;
  keys?: SessionKeyDefinition[];
  cookieName?: string;
  cookieAliases?: string[];
  cookieOptions?: SessionCookieOptions;
  ttlMs?: number;
  ttlSeconds?: number;
  absoluteTtlMs?: number;
  touchIntervalMs?: number;
  rolling?: boolean;
  resave?: boolean;
  saveUninitialized?: boolean;
  destroyEmpty?: boolean;
  keepCsrfWhenEmpty?: boolean;
  writeMode?: SessionWriteMode;
  commitOnClose?: boolean;
  trustProxy?: boolean | number | string | string[] | ((request: SessionRequest<T>) => boolean);
  conflict?: SessionConflictPolicy;
  serializer?: SessionSerializerOptions;
  commit?: SessionCommitOptions;
  token?: SessionTokenOptions;
  concurrency?: SessionConcurrencyOptions;
  invalidation?: SessionInvalidationOptions | SessionInvalidationBus | false;
  registry?: SessionRegistryOptions | SessionRegistry | false;
  revocation?: SessionRevocationOptions | SessionRevocationService | false;
  observability?: SessionObservabilityOptions | false;
  health?: SessionHealthOptions;
  diagnostics?: { enabled?: boolean; logWarnings?: boolean; [key: string]: unknown } | false;
  ownership?: { store?: boolean; registry?: boolean; revocation?: boolean; invalidation?: boolean };
  native?: { binding?: string; cache?: unknown; ttlMs?: number; owned?: boolean; [key: string]: unknown };
  redis?: { enabled?: boolean; binding?: string; client?: unknown; connection?: string; prefix?: string; lockPrefix?: string; owned?: boolean; [key: string]: unknown };
  mongo?: { enabled?: boolean; binding?: string; client?: unknown; connection?: string; database?: string; collection?: string; owned?: boolean; [key: string]: unknown };
  stores?: Record<string, Record<string, unknown>>;
  encryption?: { enabled?: boolean; secret?: string | Uint8Array; keys?: SessionKeyDefinition[]; owned?: boolean; [key: string]: unknown };
  maxCookieSize?: number;
  strictCookieSize?: boolean;
  store?: SessionStore<T> | null;
  ownsStore?: boolean;
  registryInstance?: SessionRegistry | null;
  revocationService?: SessionRevocationService | null;
  invalidationBus?: SessionInvalidationBus | null;
  metrics?: SessionMetrics | null;
  events?: unknown;
  logger?: SessionLogger;
  clock?: SessionClock | (() => number);
  idGenerator?: () => string;
  userKey?: string;
  tenantKey?: string;
  [key: string]: unknown;
}

export interface SessionLogger {
  debug?(message: unknown, ...args: unknown[]): void;
  info?(message: unknown, ...args: unknown[]): void;
  warn?(message: unknown, ...args: unknown[]): void;
  error?(message: unknown, ...args: unknown[]): void;
}

export interface SessionClock { now(): number; }

export interface SessionRecord<T extends SessionData = SessionData> {
  formatVersion: number;
  data: T;
  internal: Record<string, unknown>;
  version: number;
  createdAt: number | null;
  updatedAt: number | null;
  expiresAt: number | null;
  absoluteExpiresAt: number | null;
  meta: Record<string, unknown>;
}

export interface SessionStoreCapabilities {
  ttl: boolean;
  touch: boolean;
  atomicCompareAndSwap: boolean;
  atomicRotate: boolean;
  distributedLock: boolean;
  durable: boolean;
  shared: boolean;
  ownsClient: boolean;
  encryptionAtRest?: boolean;
  consistencyScope?: 'process' | 'store' | 'distributed' | string;
  maxRecordBytes?: number | null;
}

export interface SessionWriteResult<T extends SessionData = SessionData> {
  ok?: boolean;
  conflict?: boolean;
  degraded?: boolean;
  atomic?: boolean;
  merged?: boolean;
  rotated?: boolean;
  version?: number;
  expectedVersion?: number;
  actualVersion?: number;
  id?: string;
  oldId?: string;
  record?: SessionRecord<T>;
  [key: string]: unknown;
}

export interface SessionStore<T extends SessionData = SessionData> {
  readonly name?: string;
  readonly capabilities?: SessionStoreCapabilities;
  get(id: string): Promise<T | null>;
  getWithMeta?(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number | null, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap?(id: string, data: T, ttlMs: number | null | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate?(oldId: string | null, newId: string, data: T, ttlMs?: number | null, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  touch?(id: string, ttlMs?: number | null): Promise<boolean | unknown>;
  destroy(id: string): Promise<boolean | number>;
  destroyMany?(ids: string[]): Promise<number>;
  has?(id: string): Promise<boolean>;
  ttl?(id: string): Promise<number | null>;
  withLock?<R>(id: string, callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R> | R;
  pruneExpired?(options?: Record<string, unknown>): Promise<number>;
  stats?(): Record<string, unknown>;
  health?(): Promise<Record<string, unknown>> | Record<string, unknown>;
  close?(): Promise<unknown> | unknown;
}

export interface SessionBag {
  get<T = unknown>(name: string, fallback?: T): T;
  set(name: string, value: unknown): SessionContext;
  put(name: string, value: unknown): SessionContext;
  putMany(values: SessionData): SessionContext;
  has(name: string): boolean;
  missing(name: string): boolean;
  pull<T = unknown>(name: string, fallback?: T): T;
  forget(name: string): SessionContext;
  increment(name: string, by?: number): number;
  decrement(name: string, by?: number): number;
  push(name: string, value: unknown): SessionContext;
  merge(name: string, value: unknown): SessionContext;
  clear(): SessionContext;
  all(): unknown;
  snapshot(): unknown;
}

export interface SessionCommitResult extends SessionWriteResult {
  skipped?: boolean;
  stateless?: boolean;
  destroyed?: boolean;
  revision?: number;
}

export interface SessionHookContext<T extends SessionData = SessionData> {
  reason?: string;
  pass?: number;
  result?: SessionCommitResult | null;
  error?: unknown;
  revision?: number;
  session: Session<T>;
  meta: Record<string, unknown>;
  coordinator: SessionCommitCoordinator<T>;
}

export interface SessionContext<T extends SessionData = SessionData> {
  readonly id: string | null;
  readonly version: number | null;
  readonly isNew: boolean;
  readonly isReadOnly: boolean;
  readonly manager: SessionManager<T>;
  readonly coordinator: SessionCommitCoordinator<T>;

  isDirty(): boolean;
  get<V = unknown>(path: SessionPath, fallback?: V): V;
  set(path: SessionPath, value: unknown): this;
  put(path: SessionPath, value: unknown): this;
  has(path: SessionPath): boolean;
  missing(path: SessionPath): boolean;
  forget(paths: SessionPath | SessionPath[]): this;
  forgetMany(paths: SessionPath[]): this;
  forgetMatching(prefix: string): this;
  pull<V = unknown>(path: SessionPath, fallback?: V): V;
  all(): T;
  snapshot(): T;
  only(keys: SessionPath[]): Partial<T> & SessionData;
  except(keys: SessionPath[]): Partial<T> & SessionData;
  getMany(keys: SessionPath[], fallback?: unknown): SessionData;
  putMany(values: Partial<T> & SessionData): this;
  hasAny(keys: SessionPath[]): boolean;
  hasAll(keys: SessionPath[]): boolean;
  clear(): this;
  replace(values?: Partial<T> & SessionData): this;

  remember<V>(path: SessionPath, factory: V | (() => Awaitable<V>)): Promise<V>;
  rememberFor<V>(path: SessionPath, duration: string | number | Date, factory: V | (() => Awaitable<V>)): Promise<V>;
  rememberUntil<V>(path: SessionPath, date: string | number | Date, factory: V | (() => Awaitable<V>)): Promise<V>;
  increment(path: SessionPath, by?: number): number;
  decrement(path: SessionPath, by?: number): number;
  push(path: SessionPath, value: unknown): this;
  append(path: SessionPath, value: unknown): this;
  merge(path: SessionPath, value: unknown): this;
  boolean(path: SessionPath, fallback?: boolean): boolean;
  number(path: SessionPath, fallback?: number): number;
  string(path: SessionPath, fallback?: string): string;
  date(path: SessionPath, fallback?: Date | null): Date | null;
  bag(name: string): SessionBag;
  scope(name: string): SessionBag;
  namespace(name: string): SessionBag;

  flash(): SessionData;
  flash<V = unknown>(key: string): V | undefined;
  flash(key: string, value: unknown): this;
  flashMany(values?: SessionData): this;
  flashNow(): SessionData;
  flashNow<V = unknown>(key: string): V | undefined;
  flashNow(key: string, value: unknown): this;
  now(key: string, value: unknown): this;
  reflash(): this;
  reflashOnly(keys: string | string[]): this;
  keep(keys?: string | string[]): this;
  hasFlash(key: string): boolean;
  flashAll(): SessionData;
  old<V = unknown>(path?: SessionPath | null, fallback?: V): V;
  withInput(input?: SessionData): this;
  withErrors(errors?: unknown, bag?: string): this;
  errors<TError = unknown>(bag?: string): TError;
  hasErrors(bag?: string): boolean;
  clearErrors(bag?: string | null): this;
  success(message: unknown): this;
  info(message: unknown): this;
  warning(message: unknown): this;
  error(message: unknown): this;

  csrfToken(intent?: string): string;
  verifyCsrf(token: string, intent?: string): boolean;
  rotateCsrf(intent?: string): string;
  expiresIn(duration: string | number): this;
  expiresAt(): Date | null;
  expiresAt(date: string | number | Date | null): this;
  absoluteExpiresAt(): Date | null;
  ttl(): number | null;
  touch(): this;

  save(options?: Record<string, unknown>): Promise<this>;
  commit(options?: Record<string, unknown> & { force?: boolean; reason?: string; securitySensitive?: boolean }): Promise<SessionCommitResult>;
  commitRequired(reason?: string): this;
  regenerate(meta?: SessionData): Promise<string>;
  rotate(meta?: SessionData): Promise<string>;
  destroy(reason?: string): Promise<this>;
  invalidate(options?: { preserve?: SessionPath[]; regenerate?: boolean; reason?: string }): Promise<this>;
  destroyOtherSessions(options?: Record<string, unknown>): Promise<number> | number;
  revokeUserSessions(userId?: string | null, options?: Record<string, unknown>): Promise<number> | number;
  revokeTenantSessions(tenantId?: string | null, options?: Record<string, unknown>): Promise<number> | number;
  readOnly(value?: boolean): this;
  withLock<R>(callback: (session: this) => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  transaction<R>(callback: (session: this) => Awaitable<R>, options?: { commit?: boolean; [key: string]: unknown }): Promise<R>;
  compareAndSet(path: SessionPath, expected: unknown, next: unknown): boolean;
  incrementAtomic(path: SessionPath, by?: number, options?: Record<string, unknown>): Promise<number>;
  appendAtomic(path: SessionPath, value: unknown, options?: Record<string, unknown>): Promise<unknown>;

  beforeCommit(callback: (context: SessionHookContext<T>) => Awaitable<void>): this;
  afterCommit(callback: (context: SessionHookContext<T>) => Awaitable<void>): this;
  onConflict(callback: (context: SessionHookContext<T>) => Awaitable<void>): this;
  onCommitError(callback: (context: SessionHookContext<T>) => Awaitable<void>): this;
  onDestroy(callback: (context: SessionHookContext<T>) => Awaitable<void>): this;
}

export type Session<T extends SessionData = SessionData> = SessionContext<T> & Omit<T, keyof SessionContext<T>>;

export interface ActiveSessionContext<T extends SessionData = SessionData> {
  session: Session<T>;
  request?: SessionRequest<T> | null;
  req?: SessionRequest<T> | null;
  response?: SessionResponse | null;
  res?: SessionResponse | null;
  manager?: SessionManager<T> | null;
  coordinator?: SessionCommitCoordinator<T> | null;
  requestId?: string | null;
  tenantId?: string | null;
  [key: string]: unknown;
}

export class SessionContextStorage {
  run<T extends SessionData, R>(context: Session<T> | ActiveSessionContext<T>, callback: (...args: unknown[]) => R, ...args: unknown[]): R;
  enter<T extends SessionData>(context: Session<T> | ActiveSessionContext<T>): ActiveSessionContext<T>;
  current<T extends SessionData = SessionData>(): ActiveSessionContext<T> | null;
  session<T extends SessionData = SessionData>(): Session<T> | null;
  request<T extends SessionData = SessionData>(): SessionRequest<T> | null;
  response(): SessionResponse | null;
  manager<T extends SessionData = SessionData>(): SessionManager<T> | null;
  coordinator<T extends SessionData = SessionData>(): SessionCommitCoordinator<T> | null;
  requireSession<T extends SessionData = SessionData>(): Session<T>;
  bind<F extends (...args: any[]) => any>(callback: F, context?: ActiveSessionContext | null): F;
  snapshot<T extends SessionData = SessionData>(): Readonly<ActiveSessionContext<T>> | null;
  disable(): void;
}

export const sessionContext: SessionContextStorage;
export function runWithSessionContext<T extends SessionData, R>(context: Session<T> | ActiveSessionContext<T>, callback: (...args: unknown[]) => R, ...args: unknown[]): R;
export function currentSession<T extends SessionData = SessionData>(): Session<T> | null;
export function requireSession<T extends SessionData = SessionData>(): Session<T>;
export function currentSessionContext<T extends SessionData = SessionData>(): ActiveSessionContext<T> | null;

export class SessionFacade {
  static setApplication(app: unknown): typeof SessionFacade;
  static application(): unknown;
  static clearApplication(app?: unknown): typeof SessionFacade;
  static setResolver(resolver?: ((context: { app: unknown; context: ActiveSessionContext | null }) => Session | null) | null): typeof SessionFacade;
  static current<T extends SessionData = SessionData>(options?: { required?: boolean }): Session<T> | null;
  static root<T extends SessionData = SessionData>(options?: { required?: boolean }): Session<T> | null;
  static manager<T extends SessionData = SessionData>(options?: { required?: boolean }): SessionManager<T> | null;
  static context<T extends SessionData = SessionData>(): ActiveSessionContext<T> | null;
  static run<T extends SessionData, R>(sessionOrContext: Session<T> | ActiveSessionContext<T>, callback: (...args: unknown[]) => R, ...args: unknown[]): R;
  static bind<F extends (...args: any[]) => any>(callback: F): F;
}

export const Session: typeof SessionFacade & SessionContext<SessionData>;

export interface SessionRequest<T extends SessionData = SessionData> {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { encrypted?: boolean; remoteAddress?: string; [key: string]: unknown };
  raw?: unknown;
  app?: unknown;
  user?: unknown;
  tenant?: unknown;
  tenantId?: unknown;
  session?: Session<T>;
  sessionID?: string | null;
  sessionId?: string | null;
  sessionManager?: SessionManager<T>;
  sessionCoordinator?: SessionCommitCoordinator<T>;
  csrfToken?(intent?: string): string;
  verifyCsrf?(token: string, intent?: string): boolean;
  [key: string]: unknown;
}

export interface SessionResponse {
  headersSent?: boolean;
  statusCode?: number;
  setHeader?(name: string, value: unknown): unknown;
  getHeader?(name: string): unknown;
  removeHeader?(name: string): unknown;
  writeHead?(statusCode: number, headers?: Record<string, unknown>): unknown;
  flushHeaders?(): unknown;
  write?(chunk?: unknown): unknown;
  end?(chunk?: unknown): unknown;
  once?(event: string, listener: (...args: unknown[]) => void): unknown;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  with?(key: string | SessionData, value?: unknown): this;
  withMany?(values?: SessionData): this;
  withInput?(input?: SessionData): this;
  withErrors?(errors?: unknown, bag?: string): this;
  withStatus?(message: unknown): this;
  withSuccess?(message: unknown): this;
  withInfo?(message: unknown): this;
  withWarning?(message: unknown): this;
  withError?(message: unknown): this;
}

export interface SessionMiddleware<T extends SessionData = SessionData> {
  (req: SessionRequest<T>, res: SessionResponse, next?: (error?: unknown) => unknown): Promise<unknown> | unknown;
  readonly manager: SessionManager<T>;
  readonly configuration: SessionConfiguration;
  close(): Promise<unknown>;
  health(): Promise<Record<string, unknown>>;
  stats(): Record<string, unknown>;
}

export class SessionConfiguration {
  constructor(options?: SessionOptions);
  readonly value: Readonly<SessionOptions>;
  readonly profile: SessionProfile;
  readonly production: boolean;
  get<T = unknown>(path: string, fallback?: T): T;
  has(path: string): boolean;
  toJSON(): SessionOptions;
  diagnostics(): Record<string, unknown>;
  static normalize(options?: SessionOptions): Readonly<SessionOptions>;
}

export class SessionManager<T extends SessionData = SessionData> {
  constructor(options?: SessionOptions<T>);
  readonly config: Readonly<SessionOptions<T>>;
  readonly configuration: SessionConfiguration;
  readonly store: SessionStore<T> | null;
  readonly storeCapabilities: SessionStoreCapabilities;
  readonly metrics: SessionMetrics | null;
  readonly registry: SessionRegistry | null;
  readonly revocation: SessionRevocationService;
  cookieName: string;
  newId(): string;
  now(): number;
  ttlMs(): number;
  absoluteTtlMs(): number;
  touchIntervalMs(): number;
  cookieIdentity(context?: Record<string, unknown>): { name: string; options: SessionCookieOptions; secure: boolean };
  getSession(cookieHeader?: string, context?: Record<string, unknown>): Promise<Record<string, unknown>>;
  prepareSession(data: T): SessionPrepared<T>;
  saveSession(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  touchSession(id: string, ttlMs?: number, meta?: Record<string, unknown>): Promise<unknown>;
  destroy(id: string, options?: Record<string, unknown>): Promise<boolean | number>;
  regenerate(oldId: string | null, data: T, options?: Record<string, unknown>): Promise<SessionWriteResult<T> & { id: string }>;
  destroyUserSessions(userId: string, options?: Record<string, unknown>): Promise<number>;
  destroyTenantSessions(tenantId: string, options?: Record<string, unknown>): Promise<number>;
  tokenForStateful(id: string, meta?: Record<string, unknown>, context?: Record<string, unknown>): string;
  tokenForStateless(data: T, meta?: Record<string, unknown>, context?: Record<string, unknown>): string;
  cookieHeaderForToken(token: string, overrides?: SessionCookieOptions | null, context?: Record<string, unknown>): string;
  clearCookieHeader(overrides?: SessionCookieOptions | null, context?: Record<string, unknown>): string;
  clearCookieHeaders(overrides?: SessionCookieOptions | null, context?: Record<string, unknown>): string[];
  withSessionLock<R>(id: string, callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  runCommit<R>(callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  setInvalidationBus(bus: SessionInvalidationBus | null, options?: Record<string, unknown>): this;
  fingerprint(value: unknown, purpose?: string, length?: number): string;
  secretDiagnostics(options?: Record<string, unknown>): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  stats(): Record<string, unknown>;
  diagnostics(): Record<string, unknown>;
  prometheus(prefix?: string): string;
  close(): Promise<unknown>;
}

export interface SessionPrepared<T extends SessionData = SessionData> {
  readonly data: T;
  readonly json: string;
  readonly bytes: number;
  readonly hash: string | null;
}

export class SessionSerializer {
  constructor(options?: SessionSerializerOptions);
  sanitize<T = unknown>(value: T, options?: Record<string, unknown>): T;
  prepare<T extends SessionData = SessionData>(value: T, options?: Record<string, unknown>): SessionPrepared<T>;
  encode(value: unknown): string;
  decode<T extends SessionData = SessionData>(payload: string | Uint8Array): T;
  sizeOf(value: unknown): number;
}

export class SessionCommitCoordinator<T extends SessionData = SessionData> {
  readonly tracker: ReturnType<typeof createMutationTracker>;
  readonly meta: Record<string, unknown>;
  state: string;
  headersFinalized: boolean;
  responseFinished: boolean;
  lastCommittedRevision: number;
  lastCommitResult: SessionCommitResult | null;
  finalizeHeaders(): Record<string, unknown> | null;
  commit(options?: Record<string, unknown>): Promise<SessionCommitResult>;
  wait(): Promise<unknown>;
  installResponseHooks(): this;
  beforeMutation(operation?: Record<string, unknown>): void;
}

export class SessionCommitQueue {
  constructor(options?: Record<string, unknown>);
  run<R>(callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  drain(options?: { timeoutMs?: number }): Promise<boolean>;
  close(options?: { timeoutMs?: number }): Promise<boolean>;
  stats(): Record<string, unknown>;
}

export class SessionMutationJournal {
  constructor(options?: { maxOperations?: number });
  readonly revision: number;
  readonly committedRevision: number;
  record(type?: string, path?: string, details?: unknown): number;
  semantic(type: string, path: string, details?: unknown): number;
  isDirty(): boolean;
  hasChangesSince(revision?: number): boolean;
  markCommitted(revision?: number): number;
  reset(): void;
  checkpoint(): Record<string, unknown>;
  rollback(checkpoint: Record<string, unknown>): boolean;
  snapshot(): Record<string, unknown>;
  changesSince(revision?: number): Array<Record<string, unknown>>;
}

export function createMutationTracker<T extends object>(target: T, options?: Record<string, unknown>): {
  target: T;
  proxy: T;
  journal: SessionMutationJournal;
  markDirty(path?: string, type?: string, details?: unknown): number;
  recordOperation(type: string, path: string, details?: unknown): number;
  mutate<R>(type: string, path: string, callback: () => R, details?: unknown): R;
  setMutationGuard(callback: ((operation: Record<string, unknown>) => void) | null): unknown;
  isDirty(): boolean;
  resetDirty(): void;
  markCommitted(revision?: number): number;
  revision(): number;
  committedRevision(): number;
  hasChangesSince(revision?: number): boolean;
  changesSince(revision?: number): Array<Record<string, unknown>>;
  operationsSince(revision?: number): Array<Record<string, unknown>>;
  checkpoint(): Record<string, unknown>;
  rollback(checkpoint: Record<string, unknown>): boolean;
  snapshot(): Record<string, unknown>;
  runUntracked<R>(callback: () => R): R;
  suspend<R>(callback: () => R): R;
};

export class MemoryStore<T extends SessionData = SessionData> implements SessionStore<T> {
  constructor(options?: Record<string, unknown>);
  readonly name: string;
  get(id: string): Promise<T | null>;
  getWithMeta(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  destroy(id: string): Promise<boolean>;
  touch(id: string, ttlMs?: number): Promise<boolean>;
  has(id: string): Promise<boolean>;
  ttl(id: string): Promise<number | null>;
  withLock<R>(id: string, callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  pruneExpired(options?: Record<string, unknown>): Promise<number>;
  startPruning(): void;
  stopPruning(): void;
  stats(): Record<string, unknown>;
  health(): Record<string, unknown>;
  close(): Promise<void>;
}

export class NativeStore<T extends SessionData = SessionData> implements SessionStore<T> {
  constructor(options?: Record<string, unknown>);
  readonly name: string;
  get(id: string): Promise<T | null>;
  getWithMeta(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  destroy(id: string): Promise<boolean | number>;
  touch(id: string, ttlMs?: number): Promise<boolean>;
  has(id: string): Promise<boolean>;
  ttl(id: string): Promise<number | null>;
  withLock<R>(id: string, callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  stats(): Record<string, unknown>;
  health(): Promise<Record<string, unknown>> | Record<string, unknown>;
  close(): Promise<void>;
}
export { NativeStore as Store };
export class RedisStore<T extends SessionData = SessionData> implements SessionStore<T> {
  constructor(clientOrOptions: unknown, options?: Record<string, unknown>);
  readonly name: string;
  get(id: string): Promise<T | null>;
  getWithMeta(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  destroy(id: string): Promise<boolean>;
  touch(id: string, ttlMs?: number): Promise<boolean>;
  has(id: string): Promise<boolean>;
  ttl(id: string): Promise<number | null>;
  withLock<R>(id: string, callback: () => Awaitable<R>, options?: Record<string, unknown>): Promise<R>;
  stats(): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export class MongoStore<T extends SessionData = SessionData> implements SessionStore<T> {
  constructor(clientOrOptions: unknown, options?: Record<string, unknown>);
  readonly name: string;
  table(): unknown;
  get(id: string): Promise<T | null>;
  getWithMeta(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  destroy(id: string): Promise<boolean>;
  touch(id: string, ttlMs?: number): Promise<boolean>;
  has(id: string): Promise<boolean>;
  ttl(id: string): Promise<number | null>;
  stats(): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export class EncryptedStore<T extends SessionData = SessionData> implements SessionStore<T> {
  constructor(store: SessionStore<T>, cryptoOrOptions: CryptoStrategy | string | Uint8Array | Record<string, unknown>, options?: Record<string, unknown>);
  static wrap<T extends SessionData = SessionData>(store: SessionStore<T>, cryptoOrOptions: unknown, options?: Record<string, unknown>): EncryptedStore<T>;
  get(id: string): Promise<T | null>;
  getWithMeta(id: string): Promise<SessionRecord<T> | null>;
  set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>;
  destroy(id: string): Promise<boolean | number>;
  touch(id: string, ttlMs?: number): Promise<boolean | unknown>;
  has(id: string): Promise<boolean>;
  ttl(id: string): Promise<number | null>;
  stats(): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<unknown>;
}

export class SessionStoreManager {
  constructor(options?: Record<string, unknown> | SessionServiceProvider);
  readonly app: unknown;
  readonly provider: SessionServiceProvider | null;
  readonly factories: Map<string, (...args: unknown[]) => SessionStore>;
  readonly customDrivers: Map<string, (...args: unknown[]) => SessionStore>;
  readonly instances: Map<string, SessionStore | null>;
  extend(driver: string, factory: (context: { app: unknown; manager: SessionStoreManager; name: string; driver: string; options: Record<string, unknown>; config: Record<string, unknown>; provider: SessionServiceProvider | null }) => SessionStore, options?: { replace?: boolean }): this;
  hasDriver(driver: string): boolean;
  store(name?: string, overrides?: Record<string, unknown>): SessionStore | null;
  transfer(store: SessionStore | null): SessionStore | null;
  forget(name?: string | null): this;
  stores(): Record<string, SessionStore | null>;
  capabilities(name?: string): SessionStoreCapabilities;
  stats(): Record<string, unknown>;
  health(): Promise<{ ok: boolean; stores: Record<string, unknown> }>;
  snapshot(): Record<string, unknown>;
  diagnostics(): Record<string, unknown>;
  close(): Promise<void>;
}

export interface SessionRegistry {
  readonly name?: string;
  touch(sessionId: string, meta?: Record<string, unknown>): Promise<unknown>;
  meta(sessionId: string): Promise<Record<string, unknown> | null>;
  forget(sessionId: string): Promise<boolean>;
  forgetMany?(sessionIds: string[]): Promise<number>;
  sessionsForUser(userId: string): Promise<string[]>;
  sessionsForTenant(tenantId: string): Promise<string[]>;
  pruneExpired?(options?: Record<string, unknown>): Promise<number>;
  stats?(): Record<string, unknown>;
  health?(): Promise<Record<string, unknown>> | Record<string, unknown>;
  close?(): Promise<void>;
}
export class MemorySessionRegistry implements SessionRegistry { constructor(options?: Record<string, unknown>); touch(sessionId: string, meta?: Record<string, unknown>): Promise<unknown>; meta(sessionId: string): Promise<Record<string, unknown> | null>; forget(sessionId: string): Promise<boolean>; forgetMany(sessionIds: string[]): Promise<number>; sessionsForUser(userId: string): Promise<string[]>; sessionsForTenant(tenantId: string): Promise<string[]>; pruneExpired(options?: Record<string, unknown>): Promise<number>; stats(): Record<string, unknown>; health(): Record<string, unknown>; close(): Promise<void>; }
export class RedisSessionRegistry implements SessionRegistry { constructor(clientOrOptions: unknown, options?: Record<string, unknown>); touch(sessionId: string, meta?: Record<string, unknown>): Promise<unknown>; meta(sessionId: string): Promise<Record<string, unknown> | null>; forget(sessionId: string): Promise<boolean>; sessionsForUser(userId: string): Promise<string[]>; sessionsForTenant(tenantId: string): Promise<string[]>; stats(): Record<string, unknown>; health(): Promise<Record<string, unknown>>; close(): Promise<void>; }
export class MongoSessionRegistry implements SessionRegistry { constructor(clientOrOptions: unknown, options?: Record<string, unknown>); touch(sessionId: string, meta?: Record<string, unknown>): Promise<unknown>; meta(sessionId: string): Promise<Record<string, unknown> | null>; forget(sessionId: string): Promise<boolean>; sessionsForUser(userId: string): Promise<string[]>; sessionsForTenant(tenantId: string): Promise<string[]>; stats(): Record<string, unknown>; health(): Promise<Record<string, unknown>>; close(): Promise<void>; }

export class MemoryRevocationEpochStore { constructor(options?: Record<string, unknown>); get(scope: string, id: unknown): Promise<number>; bump(scope: string, id: unknown): Promise<number>; stats(): Record<string, unknown>; health(): Promise<Record<string, unknown>>; close(): Promise<void>; }
export class RedisRevocationEpochStore extends MemoryRevocationEpochStore { constructor(clientOrOptions: unknown, options?: Record<string, unknown>); }
export class MongoRevocationEpochStore extends MemoryRevocationEpochStore { constructor(clientOrOptions: unknown, options?: Record<string, unknown>); }
export class SessionRevocationService { constructor(storeOrOptions?: unknown, options?: SessionRevocationOptions); readonly enabled: boolean; epoch(scope: string, id: unknown, options?: Record<string, unknown>): Promise<number>; userEpoch(id: unknown, options?: Record<string, unknown>): Promise<number>; tenantEpoch(id: unknown, options?: Record<string, unknown>): Promise<number>; bumpUser(id: unknown): Promise<number>; bumpTenant(id: unknown): Promise<number>; revokeUser(id: unknown): Promise<number>; revokeTenant(id: unknown): Promise<number>; snapshotFor(meta?: Record<string, unknown>, options?: Record<string, unknown>): Promise<{ user: number; tenant: number }>; stamp(meta?: Record<string, unknown>): Promise<Record<string, unknown>>; check(meta?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>; stats(): Record<string, unknown>; health(): Promise<Record<string, unknown>>; close(): Promise<void>; }

export class SessionInvalidationBus { constructor(options?: Record<string, unknown>); on(event: string, listener: (...args: unknown[]) => void): this; once(event: string, listener: (...args: unknown[]) => void): this; off(event: string, listener: (...args: unknown[]) => void): this; emit(event: string, ...args: unknown[]): boolean; start(): Promise<this>; stop(): Promise<void>; close(): Promise<void>; onInvalidate(listener: (message: Record<string, unknown>) => void): () => void; invalidate(sessionId: string, reason?: string, meta?: Record<string, unknown>): Promise<unknown>; publishInvalidate(sessionId: string, event?: string, meta?: Record<string, unknown>): Promise<unknown>; publishUserInvalidation(userId: string, event?: string, meta?: Record<string, unknown>): Promise<unknown>; publishTenantInvalidation(tenantId: string, event?: string, meta?: Record<string, unknown>): Promise<unknown>; stats(): Record<string, unknown>; health(): Promise<Record<string, unknown>>; }
export class RedisStreamInvalidationTransport { constructor(clientOrOptions: unknown, options?: Record<string, unknown>); ensureGroup(): Promise<void>; publish(message: string): Promise<Record<string, unknown>>; start(handler: (message: string) => Awaitable<void>): Promise<this>; stop(): Promise<void>; close(): Promise<void>; stats(): Record<string, unknown>; }

export class SessionMetrics { constructor(options?: Record<string, unknown>); inc(name: string, amount?: number, labels?: Record<string, unknown>): number; set(name: string, value: number, labels?: Record<string, unknown>): number; observe(name: string, value: number, labels?: Record<string, unknown>): number; time(name: string, labels?: Record<string, unknown>): () => number; event(name: string, payload?: Record<string, unknown>): void; snapshot(): Record<string, unknown>; prometheus(prefix?: string): string; reset?(): void; }
export class SessionHealth { constructor(options?: Record<string, unknown>); check?(): Promise<Record<string, unknown>>; snapshot?(): Promise<Record<string, unknown>>; }
export class SessionDiagnostics { constructor(options?: Record<string, unknown>); inspect?(): Promise<Record<string, unknown>> | Record<string, unknown>; }
export class SessionFlightRecorder { constructor(options?: Record<string, unknown>); record(event: string, payload?: Record<string, unknown>): unknown; snapshot(): unknown[]; clear(): this; }

export class CryptoStrategy { constructor(secrets: unknown, options?: Record<string, unknown>); encrypt(payload: unknown, options?: Record<string, unknown>): string; decrypt(token: string, options?: Record<string, unknown>): Record<string, unknown>; sign(value: unknown, options?: Record<string, unknown>): string; unsign(value: string): Record<string, unknown>; fingerprint(value: unknown, purpose?: string, length?: number): string; }
export function normalizeKeyRing(input: unknown): SessionKeyDefinition[];
export function validateSessionSecrets(input: unknown, options?: Record<string, unknown>): Record<string, unknown>;
export function b64urlEncode(value: Uint8Array): string;
export function b64urlDecode(value: string): Uint8Array;

export interface ParsedCookieHeader { cookies: Record<string, string>; pairs: Array<{ key: string; value: string; index: number }>; duplicates: Map<string, unknown[]>; rejected: string | null; rejections: Array<Record<string, unknown>>; tooLarge: boolean; bytes?: number; maxBytes?: number; }
export function cookieProfile(name?: string, overrides?: SessionCookieOptions): SessionCookieOptions;
export function applyCookiePrefixPolicy(name: string, options?: SessionCookieOptions): { name: string; options: SessionCookieOptions };
export function stripCookiePrefix(name: string): string;
export function serialize(name: string, value: unknown, options?: SessionCookieOptions): string;
export function parseCookieHeader(header: string, options?: { maxPairs?: number; maxBytes?: number; duplicate?: 'first' | 'last' | 'reject' }): ParsedCookieHeader;
export function parse(header: string, options?: Record<string, unknown>): Record<string, string>;

export function createSessionMiddleware<T extends SessionData = SessionData>(options?: SessionOptions<T> | SessionManager<T>): SessionMiddleware<T>;
export function createReadOnlySessionMiddleware<T extends SessionData = SessionData>(options?: SessionOptions<T> | SessionManager<T>): SessionMiddleware<T>;
export { createSessionMiddleware as session };
export default createSessionMiddleware;

export function createCsrfMiddleware(options?: Record<string, unknown>): (req: SessionRequest, res: SessionResponse, next?: (error?: unknown) => unknown) => Promise<unknown> | unknown;
export { createCsrfMiddleware as csrf };
export function csrfField(tokenOrRequest?: string | SessionRequest, name?: string): string;
export function csrfMeta(tokenOrRequest?: string | SessionRequest, name?: string): string;
export function maskCsrfToken(token: string): string;
export function unmaskCsrfToken(token: string): string | null;
export function safeCsrfEqual(left: string, right: string): boolean;

export const SESSION_RECORD_FORMAT_VERSION: number;
export const SESSION_RECORD_MARKER: string;
export function makeSessionRecord<T extends SessionData = SessionData>(data: T, options?: Record<string, unknown>): SessionRecord<T>;
export function normalizeRecord<T extends SessionData = SessionData>(record: unknown, defaults?: Record<string, unknown>): SessionRecord<T>;
export function isSessionRecord(record: unknown): boolean;
export function assertSessionStore(store: unknown): asserts store is SessionStore;
export function storeHealth(store: SessionStore | null): Promise<Record<string, unknown>>;
export function conflictResult(expectedVersion: number, actualVersion: number): SessionWriteResult;
export function throwConflict(id: string, expectedVersion: number, actualVersion: number, options?: Record<string, unknown>): never;
export function defineStoreCapabilities(store: object, capabilities?: Partial<SessionStoreCapabilities>): SessionStoreCapabilities;
export function storeCapabilities(store: unknown): SessionStoreCapabilities;

export class SessionServiceProvider {
  static providerId: string;
  static priority: number;
  static dependencies: string[];
  static provides: readonly string[];
  static capabilities: readonly string[];
  constructor(app: unknown);
  readonly app: unknown;
  register(): this;
  boot(context?: { signal?: AbortSignal } | null): Promise<SessionManager | null>;
  teardown(context?: { signal?: AbortSignal } | null): Promise<SessionProviderReport>;
  shutdown(context?: { signal?: AbortSignal } | null): Promise<SessionProviderReport>;
  close(context?: { signal?: AbortSignal } | null): Promise<SessionProviderReport>;
  rawConfig(): SessionOptions;
  configuration(): SessionConfiguration;
  config(): Readonly<SessionOptions>;
  providerOptions(): Readonly<SessionProviderOptions>;
  flushConfig(options?: { force?: boolean }): this;
  manager(): SessionManager;
  storeManager(): SessionStoreManager;
  state(): Readonly<SessionProviderState>;
  bootReport(): SessionProviderReport | null;
  publicBootReport(): SessionProviderReport | null;
  safeConfig(): Readonly<SessionOptions>;
  secretDiagnostics(options?: Record<string, unknown>): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  readiness(): Promise<Record<string, unknown>>;
  liveness(): Promise<Record<string, unknown>>;
  diagnostics(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export const SESSION_PROVIDER_BINDINGS: readonly string[];

export class SessionDoctorCommand { signature: string; description: string; constructor(managerOrApp?: unknown); inspect(options?: Record<string, unknown>): Promise<Record<string, unknown>>; handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class SessionStatsCommand { signature: string; handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class SessionStoreProbeCommand extends SessionStatsCommand {}
export class SessionPruneCommand extends SessionStatsCommand {}
export class SessionRevokeCommand extends SessionStatsCommand {}
export class SessionKeysCheckCommand extends SessionStatsCommand {}
export class SessionBenchmarkCommand extends SessionStatsCommand {}
export const SESSION_COMMANDS: readonly unknown[];

export class SessionError extends Error { code: string; details: Record<string, unknown> | null; retryable: boolean; delivery: string; httpStatus: number; expose: boolean; securitySensitive: boolean; toJSON(): Record<string, unknown>; }
export class SessionConfigurationError extends SessionError {}
export class SessionLoadError extends SessionError {}
export class SessionCommitError extends SessionError {}
export class SessionConflictError extends SessionCommitError { sessionId: string; expectedVersion: number; actualVersion: number; }
export class SessionLateMutationError extends SessionCommitError {}
export class SessionCookieError extends SessionError {}
export class SessionTokenError extends SessionError {}
export class SessionTokenExpiredError extends SessionTokenError {}
export class SessionTokenAudienceError extends SessionTokenError {}
export class SessionTokenPurposeError extends SessionTokenError {}
export class SessionRecordCorruptionError extends SessionLoadError {}
export class SessionStoreUnavailableError extends SessionError {}
export class SessionCommitAmbiguousError extends SessionCommitError {}
export class SessionRevokedError extends SessionLoadError {}
export class SessionBackpressureError extends SessionCommitError {}
export class SessionSerializationError extends SessionError {}
export class SessionAbortError extends SessionError {}

export class FakeSession<T extends SessionData = SessionData> { constructor(data?: Partial<T>); data: T; destroyed: boolean; get<V = unknown>(path: SessionPath, fallback?: V): V; set(path: SessionPath, value: unknown): this; put(path: SessionPath, value: unknown): this; has(path: SessionPath): boolean; missing(path: SessionPath): boolean; forget(path: SessionPath): this; pull<V = unknown>(path: SessionPath, fallback?: V): V; all(): T; snapshot(): T; clear(): this; flash<V = unknown>(key: string): V | undefined; flash(key: string, value: unknown): this; old<V = unknown>(path?: SessionPath | null, fallback?: V): V; withInput(input: SessionData): this; destroy(): this; }
export class FakeSessionClock implements SessionClock { constructor(value?: number | Date); now(): number; set(value: number | Date): this; advance(milliseconds: number): this; date(): Date; valueOf(): number; }
export class FaultInjectingStore<T extends SessionData = SessionData> implements SessionStore<T> { constructor(store: SessionStore<T>, options?: Record<string, unknown>); readonly store: SessionStore<T>; when(operation: string, rule: unknown): this; clear(operation?: string | null): this; history(operation?: string | null): Array<Record<string, unknown>>; get(id: string): Promise<T | null>; getWithMeta(id: string): Promise<SessionRecord<T> | null>; set(id: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>; compareAndSwap(id: string, data: T, ttlMs: number | undefined, expectedVersion: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>; rotate(oldId: string | null, newId: string, data: T, ttlMs?: number, options?: Record<string, unknown>): Promise<SessionWriteResult<T>>; destroy(id: string): Promise<boolean | number>; touch(id: string, ttlMs?: number): Promise<boolean | unknown>; has(id: string): Promise<boolean>; ttl(id: string): Promise<number | null>; close(): Promise<unknown>; }
export class SessionTestResponse implements SessionResponse { on(event: string, listener: (...args: unknown[]) => void): this; once(event: string, listener: (...args: unknown[]) => void): this; off(event: string, listener: (...args: unknown[]) => void): this; emit(event: string, ...args: unknown[]): boolean; headers: Map<string, unknown>; headersSent: boolean; statusCode: number; finished: boolean; setHeader(name: string, value: unknown): void; getHeader(name: string): unknown; removeHeader(name: string): void; writeHead(statusCode: number, headers?: Record<string, unknown>): this; flushHeaders(): this; write(chunk?: unknown): boolean; end(chunk?: unknown): this; json(): unknown; text(): string; }
export class SessionRequestHarness<T extends SessionData = SessionData> { constructor(options?: SessionOptions<T> & { manager?: SessionManager<T>; middleware?: SessionMiddleware<T>; secure?: boolean }); manager: SessionManager<T> | null; middleware: SessionMiddleware<T>; cookieJar: Map<string, string>; cookieHeader(): string; setCookie(name: string, value: string): this; forgetCookie(name: string): this; clearCookies(): this; open(options?: Record<string, unknown>): Promise<{ req: SessionRequest<T>; res: SessionTestResponse; session: Session<T>; finish(): Promise<SessionTestResponse> }>; finish(response: SessionTestResponse, body?: unknown): Promise<SessionTestResponse>; absorb(setCookie: unknown): this; request(options?: Record<string, unknown>, callback?: (session: Session<T>, req: SessionRequest<T>, res: SessionTestResponse) => Awaitable<void>): Promise<Record<string, unknown>>; close(): Promise<void>; }
export class SessionRecorder { constructor(options?: { maxEntries?: number }); capture(req: SessionRequest, label?: string): Record<string, unknown>; all(): Array<Record<string, unknown>>; last(): Record<string, unknown> | null; clear(): this; }
export function runSessionStoreContractSuite(factory: () => Awaitable<SessionStore>, options?: Record<string, unknown>): Promise<{ ok: boolean; driver: string; checks: Array<{ name: string; ok: boolean }> }>;
export function createSessionSerializer(options?: SessionSerializerOptions): SessionSerializer;
export function createSessionMetrics(options?: Record<string, unknown>): SessionMetrics;
export function safeClone<T>(value: T): T;
export function isPlainObjectSession(value: unknown): value is SessionData;
export function formatPrometheus(snapshot: Record<string, unknown>, prefix?: string): string;
