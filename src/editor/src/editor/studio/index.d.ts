export type AnyRecord = Record<string, unknown>;
export type MaybePromise<T> = T | Promise<T>;

export interface EditorStudioOptions {
  app?: unknown;
  root?: string;
  config?: AnyRecord;
  logger?: unknown;
  [key: string]: unknown;
}
export interface EditorDefinitionDescription extends AnyRecord {
  id: string;
  className: string;
  title: string;
  description: string;
  version: number;
  mode: string;
  schemaVersion: number;
  blocks: readonly unknown[];
  marks: readonly unknown[];
}
export interface EditorCompiledManifest extends AnyRecord {
  schemaVersion: number;
  id: string;
  className: string;
  version: number;
  mode: string;
  documentSchemaVersion: number;
  fingerprint: string;
  parity: AnyRecord;
}

export const EDITOR_DEFINITION_MODES: readonly string[];

export class EditorDefinition {
  static id?: string;
  static version?: number;
  static mode?: string;
  static schemaVersion?: number;
  static title?: string;
  constructor(data?: AnyRecord, context?: AnyRecord);
  data: AnyRecord;
  context: AnyRecord;
  id(): string;
  version(): number;
  mode(): string;
  schemaVersion(): number;
  title(): string;
  description(): string;
  blocks(): readonly unknown[];
  marks(): readonly unknown[];
  toolbar(): readonly string[];
  commands(): readonly unknown[];
  variables(): EditorVariableContract;
  workflow(): EditorWorkflowContract;
  publisher(): EditorPublisherContract;
  collaboration(): AnyRecord;
  comments(): AnyRecord;
  preview(): AnyRecord;
  client(): AnyRecord;
  security(): AnyRecord;
  limits(): AnyRecord;
  metadata(): AnyRecord;
  initialDocument(): AnyRecord;
  describe(): EditorDefinitionDescription;
  toJSON(): EditorDefinitionDescription;
}

export class EditorVariableContract {
  constructor(entries?: AnyRecord, options?: AnyRecord);
  static create(value?: unknown, options?: AnyRecord): EditorVariableContract;
  static required(type?: string, options?: AnyRecord): AnyRecord;
  static optional(type?: string, options?: AnyRecord): AnyRecord;
  entries(): Array<[string, AnyRecord]>;
  get(path: string): AnyRecord | null;
  has(path: string): boolean;
  toJSON(): AnyRecord;
}
export class EditorWorkflowContract {
  constructor(options?: AnyRecord);
  static create(options?: unknown): EditorWorkflowContract;
  states: readonly string[];
  initial: string;
  transitions: Readonly<Record<string, readonly string[]>>;
  requireReason: boolean;
  publishStates: readonly string[];
  archiveStates: readonly string[];
  can(from: string, to: string): boolean;
  assert(from: string, to: string): true;
  toJSON(): AnyRecord;
}
export class EditorPublisherContract {
  constructor(options?: AnyRecord);
  static create(options?: unknown): EditorPublisherContract;
  toJSON(): AnyRecord;
}
export class EditorBlockDefinition { constructor(value?: unknown); static create(value?: unknown): EditorBlockDefinition; type: string; toJSON(): AnyRecord; }
export class EditorMarkDefinition { constructor(value?: unknown); static create(value?: unknown): EditorMarkDefinition; type: string; toJSON(): AnyRecord; }
export class PublishedDocumentSnapshot { constructor(value?: AnyRecord); static create(value?: unknown): PublishedDocumentSnapshot; id: string; documentId: string; documentVersion: number; definitionId: string; status: string; formats: Readonly<Record<string, unknown>>; integrity: AnyRecord; toJSON(): AnyRecord; }

export class EditorDefinitionCompiler { constructor(options?: AnyRecord); compile(input: unknown, options?: AnyRecord): EditorCompiledManifest; compileMany(definitions?: unknown[], options?: AnyRecord): AnyRecord; }
export class EditorManifestCompiler { constructor(options?: AnyRecord); compile(definitions?: unknown[], options?: AnyRecord): AnyRecord; }
export class EditorSchemaParityValidator { constructor(options?: AnyRecord); validate(input?: AnyRecord): AnyRecord; }
export function definitionFingerprint(value: unknown): string;

export class EditorDefinitionRegistry {
  constructor(options?: AnyRecord);
  root: string;
  directory: string;
  discovered: boolean;
  revision: number;
  entries: Map<string, AnyRecord>;
  register(input: unknown, metadata?: AnyRecord): AnyRecord;
  discover(options?: AnyRecord): Promise<AnyRecord>;
  resolve(name: string): AnyRecord;
  has(name: string): boolean;
  instantiate(name: string, data?: AnyRecord, context?: AnyRecord): EditorDefinition;
  get(name: string): AnyRecord;
  list(): readonly AnyRecord[];
  classes(): Array<new (...args: unknown[]) => EditorDefinition>;
  snapshot(): AnyRecord;
}
export class EditorStoryLoader { constructor(options?: AnyRecord); root: string; directory: string; cache: Map<string, unknown>; list(definition?: string | null): Promise<readonly AnyRecord[]>; load(definition: string, story?: string, options?: AnyRecord): Promise<AnyRecord>; clear(): number; }
export class EditorManifestManager { constructor(options?: AnyRecord); path: string; build(options?: AnyRecord): Promise<AnyRecord>; load(options?: AnyRecord): Promise<AnyRecord | null>; verify(options?: AnyRecord): Promise<AnyRecord>; sourceChecksums(): Promise<readonly AnyRecord[]>; storyChecksums(): Promise<readonly AnyRecord[]>; }

export class EditorRenderResult { constructor(value?: AnyRecord); ok: boolean; definition: string; document: AnyRecord; formats: Record<string, unknown>; report: AnyRecord; toJSON(options?: AnyRecord): AnyRecord; }
export class EditorPreviewRenderer { constructor(options?: AnyRecord); registerNamespace(view?: unknown): unknown; render(definition: unknown, options?: AnyRecord): Promise<EditorRenderResult>; }
export class EditorPublishedRenderer { constructor(options?: AnyRecord); registerNamespace(view?: unknown): unknown; render(snapshot: unknown, options?: AnyRecord): Promise<unknown>; }
export class EditorMarkdownAdapter { constructor(options?: AnyRecord); render(value: unknown, options?: AnyRecord): Promise<unknown>; }

export class EditorPublicationIntegrity { constructor(options?: AnyRecord); algorithm: string; keyId: string | null; digest(snapshot: unknown): string; sign(snapshot: unknown): AnyRecord; verify(snapshot: unknown): AnyRecord; }
export class EditorPublicationProjector { constructor(options?: AnyRecord); project(input?: AnyRecord): PublishedDocumentSnapshot; }
export class EditorPublicationRepository { constructor(options?: AnyRecord); save(snapshot: unknown, options?: AnyRecord): Promise<PublishedDocumentSnapshot>; find(id: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; list(options?: AnyRecord): Promise<PublishedDocumentSnapshot[]>; latest(documentId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; setStatus(id: string, status: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; health(): Promise<AnyRecord>; }
export class EditorPublicationManager { constructor(options?: AnyRecord); publish(documentId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot>; unpublish(id: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; rollback(id: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; list(options?: AnyRecord): Promise<PublishedDocumentSnapshot[]>; find(id: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; latest(documentId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>; }

export class EditorCommentAnchor { constructor(value?: AnyRecord); static create(value?: unknown): EditorCommentAnchor; toJSON(): AnyRecord; }
export class EditorCommentThread { constructor(value?: AnyRecord); static create(value?: unknown): EditorCommentThread; id: string; documentId: string; state: string; messages: readonly AnyRecord[]; reply(message: AnyRecord): EditorCommentThread; transition(state: string, actorId?: string): EditorCommentThread; toJSON(): AnyRecord; }
export class EditorMentionResolver { constructor(options?: AnyRecord); resolve(body: string, context?: AnyRecord): Promise<AnyRecord[]>; }
export class EditorCommentRepository { constructor(options?: AnyRecord); save(input: unknown, options?: AnyRecord): Promise<EditorCommentThread>; find(id: string, options?: AnyRecord): Promise<EditorCommentThread | null>; list(documentId: string, options?: AnyRecord): Promise<EditorCommentThread[]>; health(): Promise<AnyRecord>; }
export class EditorCommentService { constructor(options?: AnyRecord); create(input?: AnyRecord, context?: AnyRecord): Promise<EditorCommentThread>; reply(id: string, body: string, context?: AnyRecord): Promise<EditorCommentThread>; resolve(id: string, context?: AnyRecord): Promise<EditorCommentThread>; reopen(id: string, context?: AnyRecord): Promise<EditorCommentThread>; list(documentId: string, options?: AnyRecord): Promise<EditorCommentThread[]>; find(id: string, options?: AnyRecord): Promise<EditorCommentThread | null>; }

export class EditorConflictAnalyzer { analyze(input?: AnyRecord): AnyRecord; }
export class EditorPresenceService { constructor(options?: AnyRecord); room(documentId: string, context?: AnyRecord): string | null; members(documentId: string, context?: AnyRecord): AnyRecord[]; snapshot(documentId?: string | null, context?: AnyRecord): AnyRecord; }
export class EditorReplayPlanner { constructor(options?: AnyRecord); plan(documentId: string, fromVersion: number, options?: AnyRecord): Promise<AnyRecord>; }
export class EditorSessionInspector { constructor(options?: AnyRecord); inspect(documentId?: string | null, options?: AnyRecord): AnyRecord; }

export class EditorDefinitionValidator { constructor(options?: AnyRecord); validate(definition: unknown, options?: AnyRecord): AnyRecord; }
export class EditorVariableValidator { constructor(options?: AnyRecord); validate(contract: unknown, data?: AnyRecord, options?: AnyRecord): AnyRecord; }
export class EditorDocumentValidator { constructor(options?: AnyRecord); validate(document: unknown, options?: AnyRecord): AnyRecord; }
export class EditorPublicationValidator { constructor(options?: AnyRecord); validate(snapshot: unknown, options?: AnyRecord): AnyRecord; integrity: EditorPublicationIntegrity; }
export class EditorLintReport { constructor(options?: AnyRecord); ok: boolean; error(code: string, message: string, details?: unknown): this; warning(code: string, message: string, details?: unknown): this; note(code: string, message: string, details?: unknown): this; merge(value: unknown): this; toJSON(): AnyRecord; }

export class EditorCommandGuard { constructor(options?: AnyRecord); plan(operation: string, options?: AnyRecord): AnyRecord; check(operation: string, options?: AnyRecord): AnyRecord; assert(operation: string, options?: AnyRecord): AnyRecord; }
export class EditorIntegrityScanner { constructor(options?: AnyRecord); scanPublications(options?: AnyRecord): Promise<AnyRecord>; scanHistory(documentId: string, options?: AnyRecord): Promise<AnyRecord>; }
export class EditorRepairPlanner { constructor(options?: AnyRecord); plan(document: unknown, options?: AnyRecord): AnyRecord; }
export class EditorPublicationOperations { constructor(options?: AnyRecord); [key: string]: unknown; }

export class EditorPreviewManager { constructor(options?: AnyRecord); create(definition: unknown, options?: AnyRecord): Promise<AnyRecord>; }
export class EditorStudioServer { constructor(options?: AnyRecord); start(options?: AnyRecord): Promise<AnyRecord>; close(): Promise<void>; snapshot(): AnyRecord; }
export class EditorGenerator { constructor(options?: AnyRecord); makeEditor(name: string, options?: AnyRecord): Promise<AnyRecord>; makeBlock(name: string, options?: AnyRecord): Promise<AnyRecord>; makeMark(name: string, options?: AnyRecord): Promise<AnyRecord>; makeView(name: string, options?: AnyRecord): Promise<AnyRecord>; makeClient(name: string, options?: AnyRecord): Promise<AnyRecord>; makeWorkflow(name: string, options?: AnyRecord): Promise<AnyRecord>; makePolicy(name: string, options?: AnyRecord): Promise<AnyRecord>; makePublisher(name: string, options?: AnyRecord): Promise<AnyRecord>; makeStory(definition: string, story?: string, options?: AnyRecord): Promise<AnyRecord>; makePlugin(name: string, options?: AnyRecord): Promise<AnyRecord>; makeListener(name: string, options?: AnyRecord): Promise<AnyRecord>; }
export class EditorStudioEventBridge { constructor(options?: AnyRecord); emit(name: string, payload?: AnyRecord, options?: AnyRecord): Promise<AnyRecord>; snapshot(): AnyRecord; }
export class EditorScenario { constructor(options?: AnyRecord); [key: string]: unknown; }
export class EditorScenarioRunner { constructor(options?: AnyRecord); run(definition: string, story?: string, options?: AnyRecord): Promise<AnyRecord>; }
export class EditorSnapshotManager { constructor(options?: AnyRecord); compare(definition: string, story: string, rendered: unknown, options?: AnyRecord): Promise<AnyRecord>; }

export class EditorStudioManager {
  constructor(options?: EditorStudioOptions);
  app: unknown;
  root: string;
  config: AnyRecord;
  registry: EditorDefinitionRegistry;
  stories: EditorStoryLoader;
  compiler: EditorDefinitionCompiler;
  manifest: EditorManifestManager;
  generator: EditorGenerator;
  preview: EditorPreviewManager;
  server: EditorStudioServer;
  publications: EditorPublicationManager;
  comments: EditorCommentService;
  conflicts: EditorConflictAnalyzer;
  presence: EditorPresenceService;
  replay: EditorReplayPlanner;
  sessions: EditorSessionInspector;
  guard: EditorCommandGuard;
  engine(): unknown;
  schema(): unknown;
  view(): unknown;
  initialize(options?: AnyRecord): Promise<AnyRecord>;
  list(options?: AnyRecord): Promise<AnyRecord[]>;
  definition(name: string): Promise<EditorDefinition>;
  describe(name: string): Promise<EditorDefinitionDescription>;
  compile(name: string, options?: AnyRecord): Promise<EditorCompiledManifest>;
  validate(name: string, options?: AnyRecord): Promise<AnyRecord>;
  render(name: string, options?: AnyRecord): Promise<EditorRenderResult>;
  createPreview(name: string, options?: AnyRecord): Promise<AnyRecord>;
  publish(documentId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot>;
  unpublish(publicationId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>;
  rollbackPublication(publicationId: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>;
  publicationsList(options?: AnyRecord): Promise<PublishedDocumentSnapshot[]>;
  publication(id: string, options?: AnyRecord): Promise<PublishedDocumentSnapshot | null>;
  verifyPublication(id: string, options?: AnyRecord): Promise<AnyRecord>;
  createComment(input: AnyRecord, context?: AnyRecord): Promise<EditorCommentThread>;
  workflow(documentId: string, options?: AnyRecord): Promise<AnyRecord | null>;
  transition(documentId: string, target: string, options?: AnyRecord): Promise<unknown>;
  repairDocument(documentId: string, options?: AnyRecord): Promise<AnyRecord>;
  scenario(name: string, story?: string, options?: AnyRecord): Promise<AnyRecord>;
  snapshotStory(name: string, story?: string, options?: AnyRecord): Promise<AnyRecord>;
  health(options?: AnyRecord): Promise<AnyRecord>;
  metrics(): AnyRecord;
  snapshot(): AnyRecord;
  close(): Promise<boolean>;
}
export function createEditorStudio(options?: EditorStudioOptions): EditorStudioManager;

export class EditorStudioCommand { constructor(studio: EditorStudioManager, definition?: AnyRecord); signature: string; description: string; handle(context: unknown): Promise<unknown>; }
export function createEditorStudioCommands(studio: EditorStudioManager): readonly EditorStudioCommand[];
export function registerEditorStudioCommands(app: unknown, studio: EditorStudioManager, options?: AnyRecord): AnyRecord;

export class EditorStudioError extends Error { code: string; statusCode: number; retryable: boolean; details: unknown; }
export class EditorStudioConfigurationError extends EditorStudioError {}
export class EditorDefinitionNotFoundError extends EditorStudioError {}
export class EditorDefinitionConflictError extends EditorStudioError {}
export class EditorStudioValidationError extends EditorStudioError {}
export class EditorManifestError extends EditorStudioError {}
export class EditorPublicationError extends EditorStudioError {}
export class EditorCommentError extends EditorStudioError {}
export class EditorMutationDeniedError extends EditorStudioError {}
export class EditorStudioUnsupportedError extends EditorStudioError {}
export class EditorStudioConflictError extends EditorStudioError {}

export function stableStringify(value: unknown, space?: number): string;
export function sha256(value: unknown): string;
export function hmacSha256(value: unknown, key: string | Uint8Array): string;
export function clone<T>(value: T): T;
export function deepMerge(...values: AnyRecord[]): AnyRecord;
export function deepFreeze<T>(value: T): Readonly<T>;
export function redact(value: unknown, options?: AnyRecord): unknown;
export function safeError(error: unknown): AnyRecord;

export default createEditorStudio;
