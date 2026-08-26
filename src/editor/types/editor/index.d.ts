export type EditorId = string;
export type EditorVersion = number;
export type EditorProtocolVersion = 1 | 2 | number;
export type EditorTransportName = 'http' | 'websocket' | 'console' | 'test' | 'internal' | string;
export type EditorProfile = 'compat' | 'production' | 'collaborative' | 'readonly' | 'testing';
export type EditorStatus = 'draft' | 'review' | 'approved' | 'scheduled' | 'published' | 'archived' | string;

export interface EditorActor {
  id?: string | number;
  _id?: string | number;
  roles?: string[];
  can?(action: string, resource?: unknown, context?: EditorContext): boolean | Promise<boolean>;
  [key: string]: unknown;
}

export interface EditorContext {
  actor?: EditorActor | null;
  user?: EditorActor | null;
  actorId?: string | null;
  tenantId?: string | null;
  workspaceId?: string | null;
  requestId?: string | null;
  traceId?: string | null;
  correlationId?: string | null;
  causationId?: string | null;
  clientId?: string | null;
  transport?: EditorTransportName;
  signal?: AbortSignal;
  expectedVersion?: number;
  [key: string]: unknown;
}

export interface EditorLeaf {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  href?: string;
  [mark: string]: unknown;
}

export interface EditorBlockBase {
  id: EditorId;
  type: string;
  __unknown?: boolean;
  [key: string]: unknown;
}

export interface EditorTextBlock extends EditorBlockBase {
  type: 'paragraph' | 'heading' | 'quote' | string;
  children: EditorLeaf[];
  level?: number;
}

export interface EditorCodeBlock extends EditorBlockBase {
  type: 'code';
  code: string;
  attrs?: {
    lang?: string;
    language?: string;
    theme?: string;
    lineNumbers?: boolean;
    wrap?: boolean;
    highlightedLines?: string;
    startLine?: number;
    [key: string]: unknown;
  };
}

export interface EditorImageBlock extends EditorBlockBase {
  type: 'image';
  src: string;
  alt?: string;
  caption?: string;
  width?: number | string | null;
  height?: number | string | null;
}

export type EditorBlock = EditorTextBlock | EditorCodeBlock | EditorImageBlock | EditorBlockBase;

export interface EditorDocument {
  id: EditorId;
  type: 'document';
  schemaVersion: number;
  version: EditorVersion;
  title: string;
  status: EditorStatus;
  tenantId?: string | null;
  workspaceId?: string | null;
  meta: Record<string, unknown>;
  blocks: EditorBlock[];
  createdAt: string;
  updatedAt: string;
}

export type EditorOperationType =
  | 'insert_block'
  | 'update_block'
  | 'remove_block'
  | 'move_block'
  | 'replace_document'
  | 'set_meta'
  | 'set_title'
  | 'batch'
  | 'insert_text'
  | 'delete_text'
  | 'replace_text'
  | 'split_block'
  | 'merge_block'
  | 'apply_mark'
  | 'remove_mark';

export interface EditorOperation {
  id?: string;
  type: EditorOperationType | string;
  protocolVersion?: EditorProtocolVersion;
  documentId?: string | null;
  blockId?: string | null;
  baseVersion?: number | null;
  index?: number | null;
  toIndex?: number | null;
  offset?: number | null;
  from?: number | null;
  to?: number | null;
  text?: string | null;
  title?: string | null;
  mark?: string | null;
  value?: unknown;
  block?: Partial<EditorBlock> | null;
  patch?: Record<string, unknown> | null;
  document?: Partial<EditorDocument> | null;
  meta?: Record<string, unknown> | null;
  operations?: EditorOperation[] | null;
  actorId?: string | null;
  clientActorId?: string | null;
  clientId?: string | null;
  clientSequence?: number | null;
  correlationId?: string | null;
  causationId?: string | null;
  timestamp?: number;
  [key: string]: unknown;
}

export interface NormalizedEditorOperation extends EditorOperation {
  id: string;
  protocolVersion: EditorProtocolVersion;
  documentId: string | null;
  blockId: string | null;
  baseVersion: number | null;
  timestamp: number;
}

export interface EditorOperationResult {
  document: EditorDocument;
  operation: NormalizedEditorOperation;
  inverse?: EditorOperation | null;
  touchedBlockIds?: string[];
  duplicate?: boolean;
  recovered?: boolean;
  atomic?: boolean;
  degraded?: boolean;
  warnings?: Array<string | Record<string, unknown>>;
}

export interface EditorRevision {
  id: string;
  documentId: string;
  version: number;
  document: EditorDocument;
  operationId?: string | null;
  actorId?: string | null;
  reason?: string;
  previousHash?: string | null;
  integrityHash?: string | null;
  createdAt: string;
  [key: string]: unknown;
}

export interface EditorOperationRecord {
  id: string;
  operationId: string;
  documentId: string;
  type: string;
  actorId?: string | null;
  baseVersion?: number | null;
  version?: number | null;
  status: string;
  operation?: EditorOperation | null;
  inverse?: EditorOperation | null;
  result?: unknown;
  error?: Record<string, unknown> | null;
  leaseId?: string | null;
  leaseExpiresAt?: string | null;
  claimedAt?: string | null;
  committedAt?: string | null;
  createdAt: string;
  [key: string]: unknown;
}

export interface EditorLimits {
  maxDocumentBytes?: number;
  maxBlockBytes?: number;
  maxBlocks?: number;
  maxTextBytes?: number;
  maxTitleBytes?: number;
  maxMetaBytes?: number;
  maxMetaDepth?: number;
  maxObjectKeys?: number;
  maxBatchOperations?: number;
  maxRealtimePacketBytes?: number;
  maxReplayOperations?: number;
  [key: string]: number | undefined;
}

export interface EditorConfig {
  enabled: boolean;
  profile: EditorProfile;
  collection: string;
  operationsCollection: string;
  revisionsCollection: string;
  outboxCollection: string;
  database?: string;
  routes: Record<string, unknown> & { enabled: boolean; prefix: string; v2: boolean };
  autosave: Record<string, unknown> & { enabled: boolean; debounceMs: number };
  protocol: Record<string, unknown> & { defaultVersion: number; supportedVersions: number[] };
  persistence: Record<string, unknown> & {
    atomic: boolean;
    transactionRetries: number;
    allowTransactionFallback: boolean;
    recentOperationIds: number;
    operationLeaseMs: number;
    strictLegacySave: boolean;
  };
  cache: Record<string, unknown> & { enabled: boolean; prefix: string };
  realtime: Record<string, unknown> & { enabled: boolean; roomPrefix: string };
  security: Record<string, unknown> & { requireAuthentication: boolean; defaultAuthorization: 'allow' | 'deny'; limits: EditorLimits };
  schema: Record<string, unknown> & { version: number; unknownBlockPolicy: string; freezeAfterBoot: boolean };
  rendering: Record<string, unknown>;
  revisions: Record<string, unknown> & { enabled: boolean; snapshotEvery: number };
  outbox: Record<string, unknown> & { enabled: boolean; worker: boolean };
  observability: Record<string, unknown>;
  client: Record<string, unknown>;
}

export interface EditorBlockDefinition {
  type?: string;
  version?: number;
  normalize?(block: EditorBlock, schema: EditorSchema): EditorBlock;
  validate?(block: EditorBlock, schema: EditorSchema): boolean | string | Array<Record<string, unknown>>;
  renderHtml?(block: EditorBlock, context: EditorContext, schema: EditorSchema): string | TrustedEditorHtml;
  plainText?(block: EditorBlock, schema: EditorSchema): string;
  capabilities?: Record<string, boolean>;
  metadata?: Record<string, unknown>;
}

export interface EditorMarkDefinition {
  type?: string;
  priority?: number;
  normalize?(value: unknown, leaf: EditorLeaf, schema: EditorSchema): unknown;
  render?(html: string, value: unknown, leaf: EditorLeaf, context: EditorContext, schema: EditorSchema): string;
  excludes?: string[];
  inclusive?: boolean;
}

export class EditorSchema {
  constructor(options?: Record<string, unknown>);
  readonly version: number;
  readonly compiled: boolean;
  readonly blocks: Map<string, EditorBlockDefinition>;
  readonly marks: Map<string, EditorMarkDefinition>;
  block(type: string, definition?: EditorBlockDefinition): this;
  mark(type: string, definition?: EditorMarkDefinition): this;
  migration(fromVersion: number, toVersion: number, migrate: (document: EditorDocument, context: EditorContext, schema: EditorSchema) => EditorDocument): this;
  compile(): this;
  hasBlock(type: string): boolean;
  getBlock(type: string, options?: { fallback?: boolean }): EditorBlockDefinition | null;
  hasMark(type: string): boolean;
  normalizeChildren(children?: EditorLeaf[]): EditorLeaf[];
  renderInline(children?: EditorLeaf[], context?: EditorContext): string;
  normalizeTextBlock(block: Partial<EditorTextBlock>, fallbackType?: string): EditorTextBlock;
  normalizeBlock(block: Partial<EditorBlock>): EditorBlock;
  validateBlock(block: EditorBlock, path?: string): true;
  validateDocument(document: EditorDocument): true;
  renderBlock(block: EditorBlock, context?: EditorContext): string;
  plainText(block: EditorBlock): string;
  migrateDocument(document: EditorDocument, targetVersion?: number, context?: EditorContext): { document: EditorDocument; applied: Array<{ from: number; to: number }> };
  snapshot(): Record<string, unknown>;
}

export class TrustedEditorHtml {
  constructor(html: string, meta?: unknown);
  toString(): string;
}

export class EditorSecurityPolicy {
  constructor(options?: Record<string, unknown>);
  readonly limits: EditorLimits;
  trustedHtml(html: string, meta?: unknown): TrustedEditorHtml;
  isTrustedHtml(value: unknown): value is TrustedEditorHtml;
  sanitizeMeta(value: unknown): Record<string, unknown>;
  sanitizeObject(value: unknown, options?: Record<string, unknown>): Record<string, unknown> | null;
  safeUrl(value: unknown, options?: Record<string, unknown>): string;
  assertAuthenticated(context: EditorContext): true;
  assertDocument(document: EditorDocument): true;
  assertBlock(block: EditorBlock): true;
}

export class EditorError extends Error {
  code: string;
  statusCode: number;
  status: number;
  details: unknown;
  retryable: boolean;
  expose: boolean;
  requestId: string | null;
  traceId: string | null;
  serverVersion: number | null;
  toJSON(options?: { includeDetails?: boolean; exposeInternal?: boolean }): Record<string, unknown>;
}

export class EditorInputError extends EditorError {}
export class EditorAuthenticationError extends EditorError {}
export class EditorAuthorizationError extends EditorError {}
export class EditorNotFoundError extends EditorError {}
export class EditorConflictError extends EditorError {}
export class EditorOperationInProgressError extends EditorError {}
export class EditorPayloadTooLargeError extends EditorError {}
export class EditorUnsupportedMediaError extends EditorError {}
export class EditorValidationError extends EditorError {}
export class EditorRateLimitError extends EditorError {}
export class EditorUnavailableError extends EditorError {}

export abstract class EditorRepository {
  find(id: string, options?: EditorContext | Record<string, unknown>): Promise<EditorDocument | null>;
  create(document: EditorDocument, options?: Record<string, unknown>): Promise<EditorDocument>;
  save(document: EditorDocument, options?: Record<string, unknown>): Promise<EditorDocument>;
  compareAndSwap(document: EditorDocument, expectedVersion: number, options?: Record<string, unknown>): Promise<EditorDocument | null>;
  delete(id: string, options?: Record<string, unknown>): Promise<boolean>;
  list(options?: Record<string, unknown>): Promise<EditorDocument[]>;
  withTransaction<T>(callback: (transaction: { session?: unknown; atomic: boolean }) => Promise<T>, options?: Record<string, unknown>): Promise<T>;
  health(): Promise<Record<string, unknown>>;
}

export abstract class EditorHistoryRepository {
  findOperation(operationId: string, options?: Record<string, unknown>): Promise<EditorOperationRecord | null>;
  reserveOperation(record: Record<string, unknown>, options?: Record<string, unknown>): Promise<EditorOperationRecord>;
  claimOperation(operationId: string, claim?: { leaseId?: string; leaseExpiresAt?: string; claimedAt?: string; now?: string }, options?: Record<string, unknown>): Promise<EditorOperationRecord | null>;
  completeOperation(operationId: string, patch?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EditorOperationRecord | null>;
  markOperationFailed(operationId: string, patch?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EditorOperationRecord | null>;
  saveOperation(record: Record<string, unknown>, options?: Record<string, unknown>): Promise<EditorOperationRecord>;
  saveRevision(document: EditorDocument, metadata?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EditorRevision>;
  listOperations(documentId: string, options?: Record<string, unknown>): Promise<EditorOperationRecord[]>;
  operationsSince(documentId: string, version: number, options?: Record<string, unknown>): Promise<EditorOperationRecord[]>;
  listRevisions(documentId: string, options?: Record<string, unknown>): Promise<EditorRevision[]>;
  findRevision(documentId: string, version: number, options?: Record<string, unknown>): Promise<EditorRevision | null>;
  prune(documentId: string, options?: Record<string, unknown>): Promise<{ operations: number; revisions: number }>;
}

export abstract class EditorOutboxRepository {
  enqueue(event: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  pending(options?: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  markPublished(id: string, options?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  markFailed(id: string, error: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
}

export class RawMongoEditorRepository extends EditorRepository { constructor(options?: Record<string, unknown>); }
export class RawMongoEditorHistoryRepository extends EditorHistoryRepository { constructor(options?: Record<string, unknown>); }
export class RawMongoEditorOutboxRepository extends EditorOutboxRepository { constructor(options?: Record<string, unknown>); }
export interface RawMongoRuntimeDiagnostics {
  readonly available: boolean;
  readonly source: string | null;
  readonly configuredAt: string | null;
  readonly requiredMethods: string[];
  readonly automaticImportError: { readonly name: string; readonly code: string | null; readonly message: string } | null;
}
export function configureRawMongoRuntime(candidate: unknown, options?: { source?: string; replace?: boolean }): unknown;
export function rawMongoAvailable(): boolean;
export function requireRawMongo(): unknown;
export function rawMongoLoadError(): unknown;
export function rawMongoRuntimeDiagnostics(): RawMongoRuntimeDiagnostics;

export class EditorDocumentHandle {
  constructor(engine: EditorEngine, documentId: string, context?: EditorContext);
  readonly documentId: string;
  readonly context: EditorContext;
  tenant(tenantId: string): EditorDocumentHandle;
  workspace(workspaceId: string): EditorDocumentHandle;
  as(actor: EditorActor, actorId?: string | number): EditorDocumentHandle;
  request(requestId: string): EditorDocumentHandle;
  expect(version: number): EditorDocumentHandle;
  signal(signal: AbortSignal): EditorDocumentHandle;
  get(options?: Record<string, unknown>): Promise<EditorDocument | null>;
  create(input?: Partial<EditorDocument>): Promise<EditorDocument>;
  apply(operation: EditorOperation): Promise<EditorOperationResult>;
  save(document: EditorDocument): Promise<EditorDocument>;
  delete(): Promise<boolean>;
  html(options?: Record<string, unknown>): Promise<string>;
  stream(options?: Record<string, unknown>): Promise<AsyncIterable<string> | unknown>;
  text(): Promise<string>;
  history(options?: Record<string, unknown>): Promise<EditorOperationRecord[]>;
  revisions(options?: Record<string, unknown>): Promise<EditorRevision[]>;
  revision(version: number): Promise<EditorRevision | null>;
  restore(version: number): Promise<EditorOperationResult>;
}

export class EditorManager {
  constructor(engine: EditorEngine);
  document(id: string, context?: EditorContext): EditorDocumentHandle;
  for(id: string, context?: EditorContext): EditorDocumentHandle;
  create(input: Partial<EditorDocument>, context?: EditorContext): Promise<EditorDocument>;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  metrics(): Record<string, unknown>;
}

export class EditorEngine {
  constructor(options: Record<string, unknown> & { repository: EditorRepository });
  readonly config: EditorConfig;
  readonly schema: EditorSchema;
  readonly repository: EditorRepository;
  readonly historyRepository: EditorHistoryRepository | null;
  readonly manager: EditorManager;
  document(id: string, context?: EditorContext): EditorDocumentHandle;
  for(id: string, context?: EditorContext): EditorDocumentHandle;
  create(input?: Partial<EditorDocument>, context?: EditorContext): Promise<EditorDocument>;
  get(id: string, options?: EditorContext & { create?: boolean; bypassCache?: boolean; title?: string }): Promise<EditorDocument | null>;
  save(document: EditorDocument, context?: EditorContext & { expectedVersion?: number }): Promise<EditorDocument>;
  apply(documentId: string, operation: EditorOperation, context?: EditorContext): Promise<EditorOperationResult>;
  delete(documentId: string, context?: EditorContext): Promise<boolean>;
  renderHtml(documentIdOrDocument: string | EditorDocument, options?: EditorContext & Record<string, unknown>): Promise<string>;
  renderHtmlStream(documentIdOrDocument: string | EditorDocument, options?: EditorContext & Record<string, unknown>): Promise<AsyncIterable<string> | unknown>;
  plainText(documentIdOrDocument: string | EditorDocument, context?: EditorContext): Promise<string>;
  render(documentIdOrDocument: string | EditorDocument, format?: 'html' | 'text' | 'markdown' | 'json' | string, options?: EditorContext): Promise<string>;
  history(documentId: string, options?: EditorContext & { limit?: number }): Promise<EditorOperationRecord[]>;
  operationsSince(documentId: string, version: number, options?: EditorContext & { limit?: number }): Promise<EditorOperationRecord[]>;
  revisions(documentId: string, options?: EditorContext & { limit?: number }): Promise<EditorRevision[]>;
  revision(documentId: string, version: number, context?: EditorContext): Promise<EditorRevision | null>;
  compareRevisions(documentId: string, leftVersion: number, rightVersion: number, context?: EditorContext): Promise<Record<string, unknown>>;
  restore(documentId: string, version: number, context?: EditorContext): Promise<EditorOperationResult>;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  metricsSnapshot(): Record<string, unknown>;
  prometheus(): string;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class HtmlRenderer { constructor(options?: Record<string, unknown>); render(document: EditorDocument, context?: EditorContext): string; renderStream(document: EditorDocument, context?: EditorContext): AsyncIterable<string>; }
export class PlainTextRenderer { constructor(options?: Record<string, unknown>); render(document: EditorDocument): string; }
export class MarkdownRenderer { constructor(options?: Record<string, unknown>); render(document: EditorDocument): string; }
export class JsonRenderer { constructor(options?: Record<string, unknown>); render(document: EditorDocument, options?: Record<string, unknown>): string; }

export class EditorProtocol {
  constructor(options?: Record<string, unknown>);
  readonly supportedVersions: readonly number[];
  readonly defaultVersion: number;
  negotiate(value?: number): number;
  decode(input: EditorOperation | { protocolVersion?: number; operation: EditorOperation }, context?: EditorContext): { protocolVersion: number; requestId: string | null; operation: NormalizedEditorOperation };
  ack(result: EditorOperationResult, envelope?: Record<string, unknown>): Record<string, unknown>;
}

export class EditorServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: any);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}

export class EditorRealtimeBridge { constructor(options: Record<string, unknown>); attach(server: unknown): this; close(): Promise<void>; }
export class ConnectionRegistry { constructor(options?: Record<string, unknown>); snapshot(): Record<string, unknown>; }
export class EditorMetrics { constructor(options?: Record<string, unknown>); snapshot(): Record<string, unknown>; prometheus(): string; }
export class EditorAudit { constructor(options?: Record<string, unknown>); record(action: string, context?: EditorContext, resource?: unknown, details?: Record<string, unknown>): Promise<Record<string, unknown> | null>; snapshot(): Array<Record<string, unknown>>; }
export class EditorHealth { constructor(options?: Record<string, unknown>); check(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class EditorAuthorizer { constructor(options?: Record<string, unknown>); authorize(action: string, resource: unknown, context?: EditorContext): Promise<boolean>; }
export class EditorRateLimiter { constructor(options?: Record<string, unknown>); consume(action: string, context?: EditorContext): true; snapshot(): Record<string, unknown>; }
export class EditorUnitOfWork { constructor(options: Record<string, unknown>); commit(documentId: string, operation: EditorOperation, context?: EditorContext): Promise<EditorOperationResult>; }
export class EditorOutboxWorker { constructor(options?: Record<string, unknown>); start(): this; tick(): Promise<number>; close(): Promise<void>; }
export class RevisionService { constructor(options?: Record<string, unknown>); restore(engine: EditorEngine, documentId: string, version: number, context?: EditorContext): Promise<EditorOperationResult>; }
export class DiffService { compare(left: EditorDocument, right: EditorDocument): Record<string, unknown>; }

export class MemoryEditorRepository extends EditorRepository { constructor(options?: Record<string, unknown>); }
export class MemoryEditorHistoryRepository extends EditorHistoryRepository { constructor(); }
export class MemoryEditorOutboxRepository extends EditorOutboxRepository { constructor(); }
export class FakeClock { constructor(start?: Date | string | number); now(): number; date(): Date; iso(): string; tick(milliseconds?: number): number; set(value: Date | string | number): number; }
export class DeterministicEditorIdGenerator { constructor(options?: { seed?: string; start?: number }); create(prefix?: string): string; reset(value?: number): this; }
export class FakeEditorSocket { id: string; user: unknown; rooms: Set<string>; connected: boolean; on(event: string, listener: (...args: any[]) => void): this; once(event: string, listener: (...args: any[]) => void): this; off(event: string, listener: (...args: any[]) => void): this; clientOn(event: string, listener: (...args: any[]) => void): () => void; emit(event: string, payload?: unknown): boolean; receive(event: string, payload?: unknown): Promise<unknown[]>; join(room: string): this; leave(room: string): this; send(packet: unknown): boolean; disconnect(reason?: string): Promise<void>; }
export class FakeEditorTransport { sockets: Set<FakeEditorSocket>; broadcasts: Array<Record<string, unknown>>; on(event: string, listener: (...args: any[]) => void): this; connect(options?: Record<string, unknown> | FakeEditorSocket): FakeEditorSocket; to(room: string): { emit(event: string, payload: unknown): boolean }; in(room: string): { emit(event: string, payload: unknown): boolean }; close(): void; }
export class EditorFactory { constructor(options?: Record<string, unknown>); engine: EditorEngine; schema: EditorSchema; repository: MemoryEditorRepository; history: MemoryEditorHistoryRepository; context(overrides?: EditorContext): EditorContext; leaf(text?: string, marks?: Record<string, unknown>): EditorLeaf; block(type?: string, input?: Record<string, unknown>): EditorBlock; document(input?: Partial<EditorDocument> & Record<string, unknown>): EditorDocument; operation(type?: EditorOperationType | string, input?: EditorOperation): EditorOperation; create(input?: Partial<EditorDocument>, context?: EditorContext): Promise<EditorDocument>; apply(documentId: string, operation: EditorOperation, context?: EditorContext): Promise<EditorOperationResult>; close(): Promise<void>; }
export function createEditorTestHarness(options?: Record<string, unknown>): EditorFactory;
export const EditorAssertions: {
  document(document: EditorDocument, expected?: Record<string, unknown>): EditorDocument;
  block(document: EditorDocument, blockId: string, expected?: Record<string, unknown>): EditorBlock;
  operation(result: EditorOperationResult, expected?: Record<string, unknown>): EditorOperationResult;
  conflict(error: Error, expected?: Record<string, unknown>): Error;
  validation(error: Error, code?: string | null): Error;
  htmlSafe(html: string): string;
  noDuplicateBlockIds(document: EditorDocument): EditorDocument;
};

export function createEditorId(prefix?: string): string;
export class EditorIdGenerator { constructor(options?: { prefix?: string }); create(prefix?: string): string; }
export function createEditorConfig(input?: Partial<EditorConfig> & Record<string, unknown>, options?: { profile?: EditorProfile; freeze?: boolean }): EditorConfig;
export function validateEditorConfig(input?: Partial<EditorConfig> & Record<string, unknown>, options?: Record<string, unknown>): { ok: boolean; errors: Array<Record<string, unknown>>; warnings: Array<Record<string, unknown>>; config: EditorConfig | null };
export function editorConfigDefaults(): EditorConfig;
export const EDITOR_CONFIG_PROFILES: ReadonlySet<EditorProfile>;
export function createDefaultEditorSchema(options?: Record<string, unknown>): EditorSchema;
export function createEditorDocument(input?: Partial<EditorDocument>, schema?: EditorSchema, options?: EditorContext & Record<string, unknown>): EditorDocument;
export function normalizeEditorDocument(document: Partial<EditorDocument>, schema?: EditorSchema, options?: Record<string, unknown>): EditorDocument;
export function cloneEditorDocument(document: EditorDocument, schema?: EditorSchema): EditorDocument;
export function getEditorPlainText(document: EditorDocument, schema?: EditorSchema): string;
export function editorDocumentIdentity(document: EditorDocument, context?: EditorContext): { documentId: string; tenantId: string | null; workspaceId: string | null; version: number };
export function normalizeEditorOperation(input: EditorOperation): NormalizedEditorOperation;
export function applyEditorOperation(document: EditorDocument, operation: EditorOperation, schema?: EditorSchema): EditorDocument;
export function applyEditorOperationDetailed(document: EditorDocument, operation: EditorOperation, schema?: EditorSchema): EditorOperationResult;
export const VALID_EDITOR_OPERATIONS: ReadonlySet<string>;
export function mergeAdjacentEditorLeaves(children: EditorLeaf[]): EditorLeaf[];
export function getEditorChildrenText(children: EditorLeaf[]): string;
export function escapeHtml(value: unknown): string;
export function escapeAttr(value: unknown): string;
export function safeUrl(value: unknown, options?: Record<string, unknown>): string;
export function escapeScriptText(value: unknown): string;
export function setDefaultEditorSecurityPolicy(policy: EditorSecurityPolicy | Record<string, unknown>): EditorSecurityPolicy;
export function createEditorSecurityPolicy(options?: Record<string, unknown>): EditorSecurityPolicy;
export function createEditorContext(input?: EditorContext, options?: Record<string, unknown>): EditorContext;
export function editorContextKey(context?: EditorContext): string;
export function asEditorError(error: unknown, fallback?: Record<string, unknown>): EditorError;
export function versionConflict(clientVersion: number, serverVersion: number, options?: Record<string, unknown>): EditorConflictError;
export const EDITOR_PROTOCOL_VERSIONS: readonly number[];
export const EDITOR_ACTIONS: Readonly<Record<string, string>>;

export class MakeEditorBlockCommand { constructor(app: any); handle(args?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MakeEditorMarkCommand extends MakeEditorBlockCommand {}
export class MakeEditorPolicyCommand extends MakeEditorBlockCommand {}
export class EditorDoctorCommand extends MakeEditorBlockCommand {}
export class EditorInspectCommand extends MakeEditorBlockCommand {}
export class EditorHistoryCommand extends MakeEditorBlockCommand {}
export class EditorRestoreCommand extends MakeEditorBlockCommand {}
export class EditorExportCommand extends MakeEditorBlockCommand {}
export class EditorImportCommand extends MakeEditorBlockCommand {}
export class EditorMigrateSchemaCommand extends MakeEditorBlockCommand {}
export class EditorCompactCommand extends MakeEditorBlockCommand {}
export class EditorPruneCommand extends MakeEditorBlockCommand {}
