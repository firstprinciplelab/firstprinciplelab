export type MaybePromise<T> = T | Promise<T>;

export interface ReadableLike extends AsyncIterable<Uint8Array | string> {
  readonly destroyed?: boolean;
  readonly readableEnded?: boolean;
  pipe<T>(destination: T, options?: unknown): T;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  removeListener(event: string | symbol, listener: (...args: any[]) => void): this;
  destroy(error?: Error): this;
  rnfsOperation?: OperationContext;
}

export type StorageInput = ReadableLike | AsyncIterable<Uint8Array | string> | Uint8Array | ArrayBuffer | string | Blob;
export type DriverCapability = string;

export interface RangeOptions { start?: number; end?: number; }
export interface AuthContext { userId?: string; id?: string; sub?: string; tenantId?: string; roles?: string[]; [key: string]: unknown; }
export interface OperationOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  deadlineAt?: number;
  correlationId?: string;
  requestId?: string;
  tenantId?: string;
  principalId?: string;
  authContext?: AuthContext;
  idempotencyKey?: string;
  contentLength?: number;
  contentType?: string;
  metadata?: Record<string, unknown>;
  tags?: string[];
  ownerId?: string;
  visibility?: 'public' | 'private' | string;
  acl?: unknown;
  overwrite?: boolean;
  ifMatch?: string;
  ifNoneMatch?: string;
  metadataRevision?: number;
  range?: string | RangeOptions;
  maxBytes?: number;
  encrypt?: boolean;
  decrypt?: boolean;
  keyResolver?: KeyResolver;
  [key: string]: unknown;
}

export interface OperationCallContext {
  signal?: AbortSignal;
  timeoutMs?: number;
  deadlineAt?: number;
  correlationId?: string;
  requestId?: string;
  tenantId?: string;
  authContext?: AuthContext;
  idempotencyKey?: string;
  operationContext?: OperationContext;
  [key: string]: unknown;
}

export interface KeyResolution { key: Uint8Array; keyId?: string; id?: string; }
export type KeyResolver = (context: Record<string, unknown>) => MaybePromise<KeyResolution | null>;

export interface MetadataRecord {
  inodeId?: string;
  uri: string;
  scheme?: string;
  mount?: string;
  path?: string;
  tenantId?: string | null;
  ownerId?: string | null;
  size?: number | null;
  contentType?: string | null;
  visibility?: string | null;
  etag?: string | null;
  providerVersion?: string | null;
  hashes?: Record<string, string> | null;
  encryption?: Record<string, unknown> | null;
  acl?: unknown;
  tags?: string[];
  customMeta?: Record<string, unknown>;
  status?: string;
  metadataRevision?: number;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  [key: string]: unknown;
}

export interface ListResult<T = Record<string, unknown>> { items: T[]; nextCursor: string | number | null; truncated?: boolean; [key: string]: unknown; }
export interface SearchPage<T = MetadataRecord> { items: T[]; nextCursor: string | null; truncated: boolean; }
export interface WriteResult { ok?: number | boolean; size?: number; etag?: string | null; hashes?: Record<string, string>; metadata?: MetadataRecord; [key: string]: unknown; }
export interface MoveResult extends WriteResult { copied: boolean; verified?: boolean; sourceDeleted: boolean | null; state: string; atomic: boolean; }
export interface VerificationResult { ok: boolean; uri: string; sha256: string; expectedSha256?: string | null; bytes?: number; [key: string]: unknown; }

export interface DriverCapabilityDescription {
  supported: true;
  implementation: string;
  consistency: string;
  atomicity: string;
  range: unknown;
  cursor: unknown;
  checksum: unknown;
  sizeLimit: number | null;
  conditional: unknown;
  notes: string | null;
}
export interface DriverCapabilitySnapshot {
  contractVersion: number;
  driver: string;
  readOnly: boolean;
  capabilities: readonly string[];
  details: Readonly<Record<string, DriverCapabilityDescription>>;
}

export interface RNFSConfig {
  app?: unknown;
  profile?: string;
  compatibility?: string | { profile?: string; [key: string]: unknown };
  default?: string;
  strictScheme?: boolean;
  strictConfig?: boolean;
  mounts?: Record<string, DriverConfig>;
  limits?: { maxBytes?: number | string; [key: string]: unknown };
  execution?: AdmissionOptions & { defaultTimeoutMs?: number; historyLimit?: number; admission?: AdmissionOptions; [key: string]: unknown };
  metadata?: MetadataAdapter | ({ driver?: string; [key: string]: unknown });
  policies?: Record<string, unknown>;
  encryption?: { enabled?: boolean; keyResolver?: KeyResolver; [key: string]: unknown };
  keyResolver?: KeyResolver;
  audit?: AuditLogger | AuditLoggerOptions;
  metrics?: Metrics | MetricsOptions;
  reconciliation?: ReconciliationRegistry | Record<string, unknown>;
  driverFactories?: Record<string, (config: DriverConfig, fs: RNFS) => BaseDriver>;
  [key: string]: unknown;
}

export interface DriverConfig { driver?: string; type?: string; scheme?: string; instance?: BaseDriver | Record<string, unknown>; readOnly?: boolean; [key: string]: unknown; }
export interface MetadataAdapter {
  upsert(record: MetadataRecord, options?: { expectedRevision?: number }): Promise<MetadataRecord>;
  getByURI(uri: string, options?: Record<string, unknown>): Promise<MetadataRecord | null>;
  removeByURI(uri: string, options?: { expectedRevision?: number }): Promise<boolean>;
  search(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  searchPage?(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<SearchPage>;
  count?(filter?: Record<string, unknown>): Promise<number>;
  ensureIndexes?(): Promise<unknown>;
  health?(): Promise<Record<string, unknown>>;
  close?(): Promise<void>;
}

export declare class RNFS {
  constructor(config?: RNFSConfig);
  readonly config: RNFSConfig;
  readonly mounts: Map<string, { name: string; scheme: string; driverName: string; driver: BaseDriver; config: DriverConfig }>;
  readonly state: string;
  mount(name: string, config: DriverConfig): this;
  init(): Promise<this>;
  close(options?: { ignoreErrors?: boolean }): Promise<void>;
  read(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  remove(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(uri: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  search(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord[] | SearchPage>;
  setPermissions(uri: string, acl: unknown, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getPermissions(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  checkAccess(uriOrResource: string, action: string, authContext?: AuthContext, attributes?: Record<string, unknown>): Promise<boolean>;
  createMultipart(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  uploadPart(uri: string, part?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  completeMultipart(uri: string, data?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  abortMultipart(uri: string, data?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  verify(uri: string, options?: OperationOptions & { expectedSha256?: string }, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(uri: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(uri: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(mount?: string | null): DriverCapabilitySnapshot | Record<string, DriverCapabilitySnapshot>;
  snapshotMetrics(): MetricsSnapshot;
  prometheusMetrics(options?: { prefix?: string }): string;
  executionSnapshot(options?: { includeSubjects?: boolean }): ExecutorSnapshot;
  reconciliationStatus(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  health(options?: OperationOptions): Promise<Record<string, unknown>>;
}

export declare function createRNFS(config?: RNFSConfig): RNFS;
export default createRNFS;

export declare class RNFSError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  retryAfterMs: number | null;
  details: Record<string, unknown> | null;
  operationId: string | null;
  correlationId: string | null;
  delivery: string | null;
  committed: boolean;
  constructor(message: string, options?: Record<string, unknown>);
  withOperation(operation: OperationContext, options?: Record<string, unknown>): this;
  toJSON(options?: Record<string, unknown>): Record<string, unknown>;
}
export declare class RNFSConfigurationError extends RNFSError {}
export declare class RNFSCapabilityError extends RNFSError {}
export declare class RNFSOperationAbortedError extends RNFSError {}
export declare class RNFSDeadlineExceededError extends RNFSError {}
export declare class RNFSAdmissionRejectedError extends RNFSError {}
export declare class RNFSPreconditionFailedError extends RNFSError {}
export declare class RNFSPartialCommitError extends RNFSError {}
export declare class RNFSIntegrityError extends RNFSError {}
export declare class RNFSSecurityError extends RNFSError {}
export declare function rnfsError(message: string, options?: Record<string, unknown>): RNFSError;
export declare function badRequest(message: string, details?: unknown): RNFSError;
export declare function forbidden(message?: string, details?: unknown): RNFSError;
export declare function notFound(message?: string, details?: unknown): RNFSError;
export declare function conflict(message?: string, details?: unknown): RNFSError;
export declare function preconditionFailed(message?: string, details?: unknown): RNFSError;
export declare function tooLarge(message?: string, details?: unknown): RNFSError;
export declare function readOnly(message?: string, details?: unknown): RNFSError;
export declare function notImplemented(message?: string, details?: unknown): RNFSError;
export declare function aborted(message?: string, details?: unknown): RNFSError;
export declare function deadlineExceeded(message?: string, details?: unknown): RNFSError;
export declare function admissionRejected(message?: string, details?: unknown): RNFSError;
export declare function normalizeError(error: unknown, defaults?: Record<string, unknown>): RNFSError;
export declare function serializeRNFSError(error: unknown, options?: Record<string, unknown>): Record<string, unknown>;

export interface ParsedURI { raw: string; scheme: string; mount: string; path: string; }
export declare function parseURI(uri: string, options?: Record<string, unknown>): ParsedURI;
export declare function buildURI(value: Partial<ParsedURI>): string;
export declare function uriResource(value: ParsedURI | string): string;

export declare const StorageCapability: Readonly<Record<string, string>>;
export declare const DRIVER_CAPABILITY_CONTRACT_VERSION: 1;
export declare class ReadonlyCapabilitySet extends Set<string> {}
export declare function normalizeCapability(value: unknown): string;
export declare function normalizeCapabilities(values?: Iterable<string> | string[]): Set<string>;
export declare function normalizeCapabilityDetails(capabilities: Iterable<string>, details?: Record<string, unknown>, defaults?: Record<string, unknown>): Readonly<Record<string, DriverCapabilityDescription>>;
export declare function capabilitySnapshot(driver: BaseDriver | Record<string, unknown>): DriverCapabilitySnapshot;
export declare function driverSupports(driver: BaseDriver | Record<string, unknown>, capability: string): boolean;
export declare function assertDriverCapability(driver: BaseDriver | Record<string, unknown>, capability: string, context?: Record<string, unknown>): true;
export declare function isMutationCapability(capability: string): boolean;

export declare const DeliveryState: Readonly<Record<string, string>>;
export declare function deliveryRank(state: string): number;
export declare function deliveryWasAttempted(value: string | { delivery?: string }): boolean;
export declare function deliveryMayHaveCommitted(value: string | { delivery?: string }): boolean;
export declare function monotonicDelivery(current: string, next: string): string;
export declare function withDelivery<T extends Error>(error: T, delivery: string, details?: Record<string, unknown> | null): T;

export declare const RNFS_OPERATION_CONTEXT: unique symbol;
export declare class OperationDeadline {
  constructor(options?: { startedAt?: number; deadlineAt?: number; timeoutMs?: number; signal?: AbortSignal; signals?: AbortSignal[] });
  readonly startedAt: number;
  readonly deadlineAt: number | null;
  readonly signal: AbortSignal;
  static from(options?: OperationDeadline | ConstructorParameters<typeof OperationDeadline>[0]): OperationDeadline;
  link(signal: AbortSignal): this;
  remainingMs(): number;
  throwIfAborted(phase?: string | null): void;
  phaseOptions(phase: string, options?: Record<string, unknown>): Record<string, unknown>;
  abort(reason?: unknown): void;
  dispose(): void;
}
export declare function abortableSleep(ms: number, options?: { deadline?: OperationDeadline; signal?: AbortSignal; timeoutMs?: number; phase?: string }): Promise<void>;

export declare class OperationContext {
  constructor(input?: Record<string, unknown>, defaults?: Record<string, unknown>);
  readonly operationId: string;
  readonly parentOperationId: string | null;
  readonly rootOperationId: string;
  readonly correlationId: string;
  readonly requestId: string | null;
  readonly operation: string;
  readonly subject: unknown;
  mount: string | null;
  readonly tenantId: string | null;
  readonly principalId: string | null;
  readonly idempotencyKey: string | null;
  readonly signal: AbortSignal;
  readonly deadline: OperationDeadline;
  delivery: string;
  outcome: string;
  bytesTransferred: number;
  child(input?: Record<string, unknown>): OperationContext;
  markDelivery(state: string): string;
  admitted(waitedMs?: number): this;
  executing(): this;
  addBytes(bytes: number): number;
  succeed(): this;
  fail(error: unknown): this;
  toJSON(options?: { includeSubject?: boolean }): Record<string, unknown>;
  close(): void;
}
export declare function getOperationContext(value: unknown): OperationContext | null;
export declare function withOperationContext<T extends object>(base: T, operation: OperationContext): T & { operationContext: OperationContext };

export interface AdmissionOptions { maxConcurrent?: number; maxQueue?: number; maxQueued?: number; maxInFlightBytes?: number | string; maxQueuedBytes?: number | string; defaultReservationBytes?: number | string; }
export declare class AdmissionLease { readonly bytes: number; readonly weight: number; readonly waitedMs: number; release(): boolean; }
export declare class AdmissionController {
  constructor(options?: AdmissionOptions);
  acquire(operation: OperationContext, options?: { weight?: number; bytes?: number; signal?: AbortSignal }): Promise<AdmissionLease>;
  snapshot(): Record<string, unknown>;
  close(error?: Error | null): void;
}
export interface ExecutorSnapshot { closed: boolean; active: readonly Record<string, unknown>[]; admission: Record<string, unknown>; history: readonly Record<string, unknown>[]; }
export declare class OperationExecutor {
  constructor(options?: AdmissionOptions & Record<string, unknown>);
  execute<T>(spec: { name: string; subject?: unknown; mount?: string; mutation?: boolean; streamResult?: boolean; bytes?: number; options?: OperationOptions; context?: OperationCallContext; run(context: { operation: OperationContext; context: OperationCallContext; signal: AbortSignal; deadline: OperationDeadline }): MaybePromise<T> }): Promise<T>;
  snapshot(options?: { includeSubjects?: boolean }): ExecutorSnapshot;
  close(options?: { abortActive?: boolean }): Promise<ExecutorSnapshot>;
}

export declare class BaseDriver {
  constructor(options?: Record<string, unknown>);
  readonly name: string;
  readOnly: boolean;
  readonly capabilities: ReadonlySet<string>;
  readonly capabilityDetails: Readonly<Record<string, DriverCapabilityDescription>>;
  supports(capability: string): boolean;
  describeCapabilities(): DriverCapabilitySnapshot;
  boot(options?: Record<string, unknown>): Promise<unknown>;
  init(options?: Record<string, unknown>): Promise<unknown>;
  close(options?: Record<string, unknown>): Promise<unknown>;
  healthCheck(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export declare class LocalDriver extends BaseDriver { constructor(options: DriverConfig & { root: string }); }
export declare class MemoryDriver extends BaseDriver { constructor(options?: DriverConfig); }
export declare class S3Driver extends BaseDriver { constructor(options: DriverConfig); }
export declare class S3CompatibleDriver extends S3Driver { constructor(options: DriverConfig); }
export declare class GCSDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class AzureBlobDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class WebDAVDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class HttpReadOnlyDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class DigitalOceanSpacesDriver extends S3CompatibleDriver {}
export declare class CloudflareR2Driver extends S3CompatibleDriver {}
export declare class WasabiDriver extends S3CompatibleDriver {}
export declare class BackblazeB2Driver extends S3CompatibleDriver {}
export declare class LinodeObjectStorageDriver extends S3CompatibleDriver {}
export declare class VultrObjectStorageDriver extends S3CompatibleDriver {}
export declare class ScalewayObjectStorageDriver extends S3CompatibleDriver {}
export declare class MinioDriver extends S3CompatibleDriver {}
export declare class CephObjectStorageDriver extends S3CompatibleDriver {}
export declare const DRIVER_ALIASES: Readonly<Record<string, string>>;
export declare const DRIVER_FACTORIES: Readonly<Record<string, (config: DriverConfig, fs?: RNFS) => BaseDriver>>;
export declare function resolveS3CompatibleProvider(value: string): Record<string, unknown>;
export declare function normalizeS3CompatibleOptions(options: DriverConfig): DriverConfig;
export declare function createS3CompatibleDriver(options: DriverConfig): S3CompatibleDriver;

export declare class MemoryMetadata implements MetadataAdapter {
  constructor(options?: Record<string, unknown>);
  upsert(record: MetadataRecord, options?: { expectedRevision?: number }): Promise<MetadataRecord>;
  getByURI(uri: string, options?: Record<string, unknown>): Promise<MetadataRecord | null>;
  getManyByURI(uris?: string[], options?: Record<string, unknown>): Promise<(MetadataRecord | null)[]>;
  removeByURI(uri: string, options?: { expectedRevision?: number }): Promise<boolean>;
  search(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  searchPage(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<SearchPage>;
  count(filter?: Record<string, unknown>): Promise<number>;
  upsertMany(records?: MetadataRecord[], options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  removeManyByURI(uris?: string[], options?: Record<string, unknown>): Promise<number>;
  ensureIndexes(): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export declare class RawMongoMetadata extends MemoryMetadata { constructor(options: { client: unknown; database?: string; collection?: string; [key: string]: unknown }); }

export declare class PolicyEngine {
  constructor(config?: Record<string, unknown>);
  authorize(request: Record<string, unknown>): Promise<boolean>;
  check(request: Record<string, unknown>): Promise<boolean>;
}
export declare class NetworkPolicy {
  constructor(options?: Record<string, unknown>);
  authorize(input: string | URL): Promise<{ url: URL; host: string; address: string; family: number; addresses: readonly { address: string; family: number }[]; lookup(hostname: string, options: unknown, callback: (error: Error | null, address: string, family: number) => void): void }>;
  snapshot(): Record<string, unknown>;
}
export declare function isPrivateNetworkAddress(address: string): boolean;

export interface MetricsOptions { historyLimit?: number; maxSeries?: number; allowedLabels?: Iterable<string>; }
export interface MetricsSnapshot { counters: Record<string, number>; gauges: Record<string, number>; histograms: Record<string, Record<string, number>>; series: number; maxSeries: number; droppedSeries: number; }
export declare class Metrics {
  constructor(options?: MetricsOptions);
  inc(name: string, by?: number, labels?: Record<string, unknown> | null): boolean;
  gauge(name: string, value: number, labels?: Record<string, unknown> | null): boolean;
  observe(name: string, value: number, labels?: Record<string, unknown> | null): boolean;
  time<T>(name: string, fn: () => MaybePromise<T>, labels?: Record<string, unknown> | null): Promise<T>;
  snapshot(): MetricsSnapshot;
  prometheus(options?: { prefix?: string }): string;
  reset(): void;
}
export interface AuditLoggerOptions { dir?: string; enabled?: boolean; maxQueueItems?: number; maxQueueBytes?: number | string; maxEventBytes?: number | string; overflow?: 'reject' | 'drop' | 'drop-oldest'; failurePolicy?: 'isolate' | 'error'; fsync?: boolean; [key: string]: unknown; }
export declare class AuditLogger {
  constructor(options?: AuditLoggerOptions);
  init(): Promise<this>;
  append(event: Record<string, unknown>): Promise<string | null>;
  flush(): Promise<void>;
  close(): Promise<void>;
  snapshot(): Record<string, unknown>;
  verify(): Promise<Record<string, unknown>>;
}

export interface ReconciliationRecord { id: string; state: string; operationId?: string; reason?: string; createdAt?: string; updatedAt?: string; [key: string]: unknown; }
export declare class ReconciliationRegistry {
  constructor(options?: Record<string, unknown>);
  record(input: Record<string, unknown>): Promise<ReconciliationRecord>;
  get(id: string): Promise<ReconciliationRecord | null>;
  list(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  resolve(id: string, resolution?: Record<string, unknown>): Promise<ReconciliationRecord | null>;
  count(options?: Record<string, unknown>): Promise<number>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export declare class RawNodeStorageDisk {
  readonly name: string;
  uri(path?: string): string;
  read(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  get(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  put(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  remove(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  delete(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(path?: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(path?: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  temporaryUrl(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(path: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  verify(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(path: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(path: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(): DriverCapabilitySnapshot;
}
export declare class RawNodeTenantStorageManager { readonly tenantId: string; readonly rawTenantId: string; readonly prefix: string; disk(name?: string): RawNodeStorageDisk; }
export declare class RawNodeStorageManager {
  engine(): RNFS;
  config(): RNFSConfig;
  defaultDisk(): string;
  mountUri(name: string, path?: string): string;
  disk(name?: string): RawNodeStorageDisk;
  forTenant(tenantId: string, options?: Record<string, unknown>): RawNodeTenantStorageManager;
  read(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  get(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  put(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  remove(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  delete(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  temporaryUrl(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(uri: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  search(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord[] | SearchPage>;
  searchPage(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<SearchPage>;
  verify(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(uri: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(uri: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(name?: string | null): DriverCapabilitySnapshot | Record<string, DriverCapabilitySnapshot>;
  execution(options?: Record<string, unknown>): ExecutorSnapshot;
  reconciliation(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  metrics(): MetricsSnapshot;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface ApplicationLike { resolve(key: string): unknown; singleton?(key: string, factory: (...args: any[]) => unknown): unknown; container?: unknown; [key: string]: unknown; }
export declare class RNFSServiceProvider {
  static dependencies: string[];
  static priority: number;
  static provides: string[];
  constructor(app: ApplicationLike);
  register(): void;
  init(): Promise<void>;
  boot(context?: { startBackground?: boolean }): Promise<void>;
  teardown(): Promise<void>;
  config(): RNFSConfig;
  fs(): RNFS;
  storage(): RawNodeStorageManager;
  mountUri(mountName: string, objectPath?: string): string;
  metrics(): MetricsSnapshot;
  prometheus(options?: { prefix?: string }): string;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export { RNFSServiceProvider as FileSystemServiceProvider };

export declare const Storage: RawNodeStorageManager;
export declare const Files: RawNodeStorageManager;
export declare const FileSystem: RNFS;
export declare function setFilesystemFacadeApplication(app: ApplicationLike): ApplicationLike;
export declare function clearFilesystemFacadeApplication(app?: ApplicationLike | null): void;

export declare function parseBytes(value: unknown, fallback?: number): number;
export declare function formatBytes(value: number): string;
