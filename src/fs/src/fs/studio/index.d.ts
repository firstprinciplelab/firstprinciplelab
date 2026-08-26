export type AnyRecord = Record<string, unknown>;
export type MaybePromise<T> = T | Promise<T>;
export type StorageVisibility = 'public' | 'private' | 'protected' | 'quarantine' | 'temporary' | string;
export type StorageAssetType = 'file' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'data' | string;
export type StorageUploadStatus = 'created' | 'uploading' | 'uploaded' | 'verifying' | 'completed' | 'failed' | 'aborted' | 'expired' | string;
export type StorageInput = string | Uint8Array | ArrayBuffer | AsyncIterable<Uint8Array>;

export interface StorageStudioOptions {
  app?: unknown;
  root?: string;
  config?: AnyRecord;
  engine?: unknown;
  storage?: unknown;
  view?: unknown;
  events?: unknown;
  database?: unknown;
  engineResolver?: () => unknown;
  storageResolver?: () => unknown;
  viewResolver?: () => unknown;
  eventsResolver?: () => unknown;
  dbResolver?: () => unknown;
  transportGuard?: (...args: unknown[]) => unknown;
  backgroundGuard?: (...args: unknown[]) => unknown;
  [key: string]: unknown;
}

export interface StorageAssetDescriptor {
  name: string;
  id: string;
  type: StorageAssetType;
  version: number;
  disk: string;
  path: string | null;
  visibility: StorageVisibility;
  variables: AnyRecord;
  policy: AnyRecord;
  pipeline: AnyRecord;
  variants: readonly AnyRecord[];
  metadata: AnyRecord;
  tags: readonly string[];
  tenant: string | null;
  retention: AnyRecord | null;
  encryption: AnyRecord | null;
  integrity: AnyRecord | null;
  view: string | null;
  [key: string]: unknown;
}

export interface StorageCommandDefinition {
  signature: string;
  description: string;
  namespace?: string;
  boot?: string;
  processMode?: string;
  requires?: readonly string[];
  destructive?: boolean;
  remoteAllowed?: boolean;
  allowTransportStart?: boolean;
  allowTransportAutoStart?: boolean;
  allowBackgroundStart?: boolean;
  allowBackgroundAutoStart?: boolean;
  lock?: AnyRecord | boolean | null;
  handle?: (args?: AnyRecord) => MaybePromise<unknown>;
  [key: string]: unknown;
}

export declare const PROVIDER_OWNER: string;
export declare const COMMAND_TAG: string;

export declare class StorageStudioError extends Error {
  code: string;
  status: number | null;
  retryable: boolean;
  details: unknown;
  constructor(message: string, options?: AnyRecord);
  toJSON(): AnyRecord;
}
export declare class StorageStudioConfigurationError extends StorageStudioError {}
export declare class StorageStudioValidationError extends StorageStudioError {}
export declare class StorageDefinitionNotFoundError extends StorageStudioError {}
export declare class StorageCollectionNotFoundError extends StorageStudioError {}
export declare class StoragePolicyDeniedError extends StorageStudioError {}
export declare class StorageContentRejectedError extends StorageStudioError {}
export declare class StorageUploadStateError extends StorageStudioError {}
export declare class StorageIntegrityError extends StorageStudioError {}
export declare class StorageMutationDeniedError extends StorageStudioError {}
export declare class StoragePathSecurityError extends StorageStudioError {}
export declare class StorageLimitExceededError extends StorageStudioError {}
export declare class StorageStudioUnsupportedError extends StorageStudioError {}

export declare class StoredAssetDefinition {
  static definitionName: string | null;
  static type: string;
  static version: number;
  readonly data: Readonly<AnyRecord>;
  readonly context: Readonly<AnyRecord>;
  constructor(data?: AnyRecord, options?: AnyRecord);
  definition(): string;
  assetType(): StorageAssetType;
  version(): number;
  disk(): string;
  path(): string | null;
  visibility(): StorageVisibility;
  variables(): AnyRecord;
  policy(): AnyRecord;
  pipeline(): AnyRecord;
  variants(): readonly AnyRecord[];
  metadata(): AnyRecord;
  tags(): readonly string[];
  tenant(): string | null;
  retention(): AnyRecord | null;
  encryption(): AnyRecord | null;
  integrity(): AnyRecord | null;
  view(): string | null;
  describe(): Readonly<StorageAssetDescriptor>;
}

export declare class StorageCollectionDefinition {
  constructor(input?: AnyRecord);
  toJSON(): AnyRecord;
}
export declare class StorageDriverDefinition {
  constructor(input?: AnyRecord);
  static create(input?: unknown): StorageDriverDefinition;
  toJSON(): AnyRecord;
}
export declare class StoragePipelineDefinition {
  constructor(input?: AnyRecord);
  toJSON(): AnyRecord;
}
export declare class StoragePolicyDefinition {
  constructor(input?: AnyRecord);
  static create(input?: unknown): StoragePolicyDefinition;
  toJSON(): AnyRecord;
}
export declare class StorageVariableContract {
  constructor(input?: AnyRecord);
  static create(input?: unknown): StorageVariableContract;
  names(): string[];
  get(name: string): unknown;
  toJSON(): AnyRecord;
}
export declare class StorageVariantDefinition {
  constructor(input?: AnyRecord | string);
  static create(input?: unknown): StorageVariantDefinition;
  toJSON(): AnyRecord;
}

export declare class StorageAssetRegistry {
  constructor(options?: AnyRecord);
  discover(options?: AnyRecord): Promise<readonly AnyRecord[]>;
  register(definition: unknown, options?: AnyRecord): this;
  resolveName(name: string): string;
  get(name: string): unknown;
  instantiate(name: string, data?: AnyRecord, context?: AnyRecord): StoredAssetDefinition;
  has(name: string): boolean;
  names(): string[];
  list(options?: AnyRecord): readonly AnyRecord[];
  snapshot(): AnyRecord;
}
export declare class StorageCollectionRegistry {
  constructor(options?: AnyRecord);
  discover(options?: AnyRecord): Promise<readonly AnyRecord[]>;
  get(name: string): unknown;
  list(options?: AnyRecord): readonly AnyRecord[];
  snapshot(): AnyRecord;
}
export declare class StorageStoryLoader {
  constructor(options?: AnyRecord);
  list(definition?: string | null): Promise<readonly AnyRecord[]>;
  load(definition: string, story?: string, options?: AnyRecord): Promise<AnyRecord>;
}
export declare class StorageManifestManager {
  constructor(options?: AnyRecord);
  absolutePath(): string;
  build(options?: AnyRecord): Promise<AnyRecord>;
  load(options?: AnyRecord): Promise<AnyRecord | null>;
  verify(options?: AnyRecord): Promise<AnyRecord>;
}

export declare class StorageLintReport {
  constructor(options?: AnyRecord);
  error(code: string, message: string, details?: unknown): this;
  warn(code: string, message: string, details?: unknown): this;
  note(code: string, message: string, details?: unknown): this;
  metric(name: string, value: unknown): this;
  merge(input: unknown): this;
  ok(): boolean;
  toJSON(): AnyRecord;
}
export declare class StorageVariableValidator {
  constructor(options?: AnyRecord);
  validate(definition?: AnyRecord, input?: AnyRecord, options?: AnyRecord): AnyRecord;
}
export declare class StorageAssetValidator {
  constructor(options?: AnyRecord);
  validate(input: unknown, options?: AnyRecord): AnyRecord;
}
export declare class StorageContentValidator {
  constructor(options?: AnyRecord);
  validate(content?: AnyRecord, policy?: AnyRecord, options?: AnyRecord): AnyRecord;
}
export declare class StoragePolicyValidator {
  constructor(options?: AnyRecord);
  evaluate(policy?: AnyRecord, context?: AnyRecord, options?: AnyRecord): AnyRecord;
}

export declare class ContentTypeDetector {
  constructor(options?: AnyRecord);
  detect(input: Uint8Array, options?: AnyRecord): AnyRecord;
  fromFilename(filename: string): string | null;
}
export declare class ImageInspector { constructor(options?: AnyRecord); inspect(input: Uint8Array, options?: AnyRecord): AnyRecord; }
export declare class VideoInspector { constructor(options?: AnyRecord); inspect(input: Uint8Array, options?: AnyRecord): AnyRecord; }
export declare class DocumentInspector { constructor(options?: AnyRecord); inspect(input: Uint8Array, options?: AnyRecord): AnyRecord; }
export declare class MediaInspector {
  constructor(options?: AnyRecord);
  inspect(input: Uint8Array | AsyncIterable<Uint8Array>, options?: AnyRecord): MaybePromise<AnyRecord>;
  inspectBuffer(buffer: Uint8Array, options?: AnyRecord): AnyRecord;
  inspectStream(stream: AsyncIterable<Uint8Array>, options?: AnyRecord): Promise<AnyRecord>;
}
export declare class MediaVariantPlanner { constructor(options?: AnyRecord); plan(definition: unknown, media?: AnyRecord, options?: AnyRecord): AnyRecord; }
export declare class MediaProcessorContract {
  constructor(options?: AnyRecord);
  supports(job: unknown, options?: AnyRecord): boolean;
  process(job: unknown, options?: AnyRecord): Promise<unknown>;
  health(): MaybePromise<AnyRecord>;
  close(): MaybePromise<void>;
}
export declare class MediaProcessingQueue {
  constructor(options?: AnyRecord);
  submit(input?: AnyRecord): AnyRecord;
  list(options?: AnyRecord): AnyRecord[];
  failures(options?: AnyRecord): AnyRecord[];
  once(options?: AnyRecord): Promise<AnyRecord>;
  drain(options?: AnyRecord): Promise<AnyRecord>;
  work(options?: { signal?: AbortSignal; pollMs?: number; [key: string]: unknown }): Promise<AnyRecord>;
  snapshot(): AnyRecord;
}

export declare class IntegrityService {
  constructor(options?: AnyRecord);
  digest(input: StorageInput, options?: AnyRecord): MaybePromise<AnyRecord>;
  hashBuffer(input: Uint8Array, options?: AnyRecord): AnyRecord;
  hashStream(stream: AsyncIterable<Uint8Array>, options?: AnyRecord): Promise<AnyRecord>;
  hashUri(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  verify(actual: unknown, expected: string, options?: AnyRecord): AnyRecord;
}
export declare class IntegrityScanner { constructor(options?: AnyRecord); scan(options?: AnyRecord): Promise<AnyRecord>; }
export declare class DuplicateDetector { constructor(options?: AnyRecord); find(options?: AnyRecord): Promise<AnyRecord>; }
export declare class AssetManifestVerifier { constructor(options?: AnyRecord); verify(input: unknown, options?: AnyRecord): Promise<AnyRecord>; }

export declare class UploadSession {
  readonly id: string;
  readonly status: StorageUploadStatus;
  constructor(input?: AnyRecord);
  terminal(): boolean;
  expired(at?: number | Date): boolean;
  transition(status: StorageUploadStatus, patch?: AnyRecord): UploadSession;
  withPart(part: AnyRecord): UploadSession;
  toJSON(): AnyRecord;
}
export declare class UploadSessionManager {
  constructor(options?: AnyRecord);
  create(input?: AnyRecord): Promise<UploadSession>;
  save(session: UploadSession | AnyRecord, options?: AnyRecord): Promise<UploadSession>;
  get(id: string, options?: AnyRecord): Promise<UploadSession | null>;
  transition(id: string, status: StorageUploadStatus, patch?: AnyRecord, options?: AnyRecord): Promise<UploadSession>;
  addPart(id: string, part: AnyRecord, options?: AnyRecord): Promise<UploadSession>;
  complete(id: string, patch?: AnyRecord, options?: AnyRecord): Promise<UploadSession>;
  fail(id: string, error?: unknown, options?: AnyRecord): Promise<UploadSession>;
  abort(id: string, options?: AnyRecord): Promise<UploadSession>;
  list(options?: AnyRecord): Promise<UploadSession[]>;
  expired(options?: AnyRecord): Promise<UploadSession[]>;
  prune(options?: AnyRecord): Promise<AnyRecord>;
  file(id: string): string;
  assertId(id: string): string;
}
export declare class UploadAdmissionService {
  constructor(options?: AnyRecord);
  admit(definition: string | StoredAssetDefinition, input: StorageInput, options?: AnyRecord): Promise<AnyRecord>;
}
export declare class DirectUploadCoordinator {
  constructor(options?: AnyRecord);
  engine(): unknown;
  create(definition: string | AnyRecord, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  finalize(sessionOrId: string | UploadSession, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  complete(sessionOrId: string | UploadSession, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
}
export declare class MultipartUploadCoordinator {
  constructor(options?: AnyRecord);
  engine(): unknown;
  create(definition: string | AnyRecord, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  uploadPart(sessionOrId: string | UploadSession, part: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  complete(sessionOrId: string | UploadSession, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  abort(sessionOrId: string | UploadSession, input?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
}

export declare class ConditionalRequestEvaluator { evaluate(request?: AnyRecord, metadata?: AnyRecord): AnyRecord; }
export declare class RangeResponsePlanner { plan(range: unknown, size: number, options?: AnyRecord): AnyRecord; }
export declare class DownloadAuthorization { constructor(options?: AnyRecord); authorize(uri: string, context?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>; }
export declare class DownloadService {
  constructor(options?: AnyRecord);
  prepare(uri: string, request?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  headers(plan: AnyRecord, options?: AnyRecord): AnyRecord;
}

export declare class QuarantineManager { constructor(options?: AnyRecord); quarantine(uri: string, options?: AnyRecord): Promise<AnyRecord>; release(uri: string, options?: AnyRecord): Promise<AnyRecord>; }
export declare class RetentionManager { constructor(options?: AnyRecord); due(options?: AnyRecord): Promise<AnyRecord>; plan(options?: AnyRecord): Promise<AnyRecord>; apply(plan: unknown, options?: AnyRecord): Promise<AnyRecord>; }
export declare class SoftDeleteManager { constructor(options?: AnyRecord); remove(uri: string, options?: AnyRecord): Promise<AnyRecord>; }
export declare class OrphanDetector { constructor(options?: AnyRecord); scan(options?: AnyRecord): Promise<AnyRecord>; }
export declare class StorageReconciler { constructor(options?: AnyRecord); status(options?: AnyRecord): Promise<AnyRecord>; plan(options?: AnyRecord): Promise<AnyRecord>; apply(plan?: unknown, options?: AnyRecord): Promise<AnyRecord>; }

export declare class StorageCommandGuard { constructor(options?: AnyRecord); assert(operation: string, options?: AnyRecord): boolean; snapshot(): AnyRecord; }
export declare class StorageLinkManager { constructor(options?: AnyRecord); definitions(): AnyRecord; get(name?: string): AnyRecord; inspect(name?: string, options?: AnyRecord): Promise<AnyRecord>; create(name?: string, options?: AnyRecord): Promise<AnyRecord>; remove(name?: string, options?: AnyRecord): Promise<AnyRecord>; }
export declare class StorageOperations {
  constructor(options?: AnyRecord);
  engine(): unknown;
  uri(value: string, disk?: string): string;
  doctor(options?: AnyRecord): Promise<AnyRecord>;
  health(options?: AnyRecord): Promise<AnyRecord>;
  metrics(options?: AnyRecord): AnyRecord;
  mounts(options?: AnyRecord): AnyRecord;
  drivers(options?: AnyRecord): AnyRecord;
  capabilities(mount?: string | null, options?: AnyRecord): AnyRecord;
  config(options?: AnyRecord): AnyRecord;
  list(uri?: string, options?: AnyRecord): Promise<AnyRecord>;
  stat(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  cat(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  put(source: string, destination: string, options?: AnyRecord): Promise<AnyRecord>;
  copy(source: string, destination: string, options?: AnyRecord): Promise<AnyRecord>;
  move(source: string, destination: string, options?: AnyRecord): Promise<AnyRecord>;
  remove(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  verify(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  url(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  metadata(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  setMetadata(uri: string, patch: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  search(filter?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  permissions(uri: string, options?: AnyRecord): Promise<AnyRecord>;
  setPermissions(uri: string, acl: unknown, options?: AnyRecord): Promise<AnyRecord>;
  tree(uri?: string, options?: AnyRecord): Promise<AnyRecord>;
  safe<T>(callback: () => MaybePromise<T>, options?: AnyRecord): Promise<T | AnyRecord>;
}

export declare class StorageEventBridge { constructor(options?: AnyRecord); dispatch(name: string, payload?: AnyRecord, options?: AnyRecord): Promise<unknown>; snapshot(): AnyRecord; }
export declare class StorageProgressBroadcaster { constructor(options?: AnyRecord); room(input: unknown): string; broadcast(event: string, payload?: AnyRecord, options?: AnyRecord): Promise<unknown>; }

export declare class StorageRenderResult { constructor(input?: AnyRecord); toJSON(): AnyRecord; }
export declare class StorageMarkdownRenderer { constructor(options?: AnyRecord); render(source: string, data?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>; }
export declare class StorageViewRenderer { constructor(options?: AnyRecord); view(name: string): string; project(input?: AnyRecord, options?: AnyRecord): AnyRecord; render(name: string, data?: AnyRecord, options?: AnyRecord): Promise<StorageRenderResult>; markdown(name: string, data?: AnyRecord, options?: AnyRecord): Promise<StorageRenderResult>; }
export declare class StoragePreviewManager { constructor(options?: AnyRecord); preview(name: string, data?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>; writeArtifacts(result: unknown, options?: AnyRecord): Promise<AnyRecord>; }
export declare class StorageStudioServer { constructor(options?: AnyRecord); start(options?: AnyRecord): Promise<AnyRecord>; info(): AnyRecord; handle(request: unknown, response: unknown): Promise<void>; json(response: unknown, status: number, value: unknown): void; html(response: unknown, status: number, value: string): void; close(): Promise<void>; }

export declare class StorageGenerator {
  constructor(options?: AnyRecord);
  makeAsset(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeCollection(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeDriver(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makePolicy(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makePipeline(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeView(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeLayout(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeComponent(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeStory(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeController(name: string, options?: AnyRecord): Promise<AnyRecord>;
  makeListener(name: string, options?: AnyRecord): Promise<AnyRecord>;
  assetViewWrites(name: string, options?: AnyRecord): AnyRecord[];
  execute(writes: AnyRecord[], options?: AnyRecord): Promise<AnyRecord>;
}

export declare class StorageScenario { constructor(input?: AnyRecord); toJSON(): AnyRecord; }
export declare class StorageScenarioRunner { constructor(options?: AnyRecord); run(name: string, story?: string, options?: AnyRecord): Promise<AnyRecord>; }
export declare class StorageSnapshotManager { constructor(options?: AnyRecord); file(name: string, story?: string): string; normalize(value: unknown, options?: AnyRecord): unknown; compare(name: string, story: string, value: unknown, options?: AnyRecord): Promise<AnyRecord>; }

export declare class StorageDownloadHandler { constructor(options?: AnyRecord); handle(request: unknown, response: unknown, options?: AnyRecord): Promise<unknown>; }
export declare class StorageUploadHandler { constructor(options?: AnyRecord); handle(request: unknown, response: unknown, options?: AnyRecord): Promise<unknown>; }
export declare class StorageRouteRegistrar { constructor(options?: AnyRecord); register(router?: unknown, options?: AnyRecord): unknown; }

export declare class StorageStudioCommand implements StorageCommandDefinition {
  signature: string;
  description: string;
  [key: string]: unknown;
  handle(args?: AnyRecord): Promise<unknown>;
  execute(args?: AnyRecord): Promise<unknown>;
}
export declare class OperationCommand extends StorageStudioCommand { execute(args?: AnyRecord): Promise<unknown>; }

export declare class StorageStudioManager {
  constructor(options?: StorageStudioOptions);
  readonly assets: StorageAssetRegistry;
  readonly collections: StorageCollectionRegistry;
  readonly stories: StorageStoryLoader;
  readonly manifest: StorageManifestManager;
  readonly uploads: UploadAdmissionService;
  readonly sessions: UploadSessionManager;
  readonly directUploads: DirectUploadCoordinator;
  readonly multipartUploads: MultipartUploadCoordinator;
  readonly operations: StorageOperations;
  readonly integrity: IntegrityService;
  readonly media: MediaInspector;
  readonly reconciler: StorageReconciler;
  readonly preview: StoragePreviewManager;
  readonly generator: StorageGenerator;
  readonly events: StorageEventBridge;
  filesystemConfig(): AnyRecord;
  linkDefinitions(): AnyRecord;
  init(options?: AnyRecord): Promise<this>;
  boot(options?: AnyRecord): Promise<this>;
  discover(options?: AnyRecord): Promise<AnyRecord>;
  resolve(name: string, data?: AnyRecord, context?: AnyRecord): Promise<StoredAssetDefinition>;
  listAssets(options?: AnyRecord): Promise<readonly AnyRecord[]>;
  listCollections(options?: AnyRecord): Promise<readonly AnyRecord[]>;
  listStories(name?: string, options?: AnyRecord): Promise<readonly AnyRecord[]>;
  variables(name: string, options?: AnyRecord): Promise<AnyRecord>;
  validate(name: string, options?: AnyRecord): Promise<AnyRecord>;
  validateAll(options?: AnyRecord): Promise<AnyRecord>;
  previewAsset(name: string, data?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>;
  scenario(name: string, story?: string, options?: AnyRecord): Promise<AnyRecord>;
  buildManifest(options?: AnyRecord): Promise<AnyRecord>;
  verifyManifest(options?: AnyRecord): Promise<AnyRecord>;
  optimize(options?: AnyRecord): Promise<AnyRecord>;
  doctor(options?: AnyRecord): Promise<AnyRecord>;
  health(): Promise<AnyRecord>;
  metrics(): AnyRecord;
  failure(): unknown;
  startServer(options?: AnyRecord): Promise<AnyRecord>;
  closeServer(): Promise<void>;
  close(): Promise<void>;
  snapshot(): AnyRecord;
}

export declare function createStorageStudio(options?: StorageStudioOptions): StorageStudioManager;
export declare function createStorageStudioCommands(studio: StorageStudioManager | AnyRecord): readonly StorageCommandDefinition[];
export declare function registerStorageStudioCommands(app: unknown, studio: StorageStudioManager, options?: AnyRecord): unknown;
export declare function normalizeAssetName(value: string): string;

export default StorageStudioManager;
