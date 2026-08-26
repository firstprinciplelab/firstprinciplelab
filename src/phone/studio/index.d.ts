export type PhoneChannel = 'sms' | 'mms';
export type PhoneCategory = 'transactional' | 'verification' | 'security' | 'notification' | 'marketing' | 'operational';
export type JsonObject = Record<string, unknown>;

export interface PhoneEnvelopeInput {
  channel?: PhoneChannel;
  to?: string | string[];
  recipients?: string | string[];
  from?: string | null;
  provider?: string | null;
  media?: string[];
  metadata?: JsonObject;
}

export interface PhoneRenderOptions extends JsonObject {
  story?: string | null;
  data?: JsonObject;
  context?: JsonObject;
  locale?: string | null;
  theme?: string | null;
  tenant?: string | null;
  tenantId?: string | null;
  correlationId?: string | null;
}

export class PhoneStudioError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  details: unknown;
  cause?: unknown;
  constructor(message: string, options?: JsonObject);
  toJSON(): JsonObject;
}
export class PhoneStudioConfigurationError extends PhoneStudioError {}
export class PhoneDefinitionNotFoundError extends PhoneStudioError {}
export class PhoneDefinitionInvalidError extends PhoneStudioError {}
export class PhoneStoryNotFoundError extends PhoneStudioError {}
export class PhoneVariableValidationError extends PhoneStudioError {}
export class PhoneTemplateValidationError extends PhoneStudioError {}
export class PhonePolicyDeniedError extends PhoneStudioError {}
export class PhonePreviewError extends PhoneStudioError {}
export class PhonePreviewLimitError extends PhoneStudioError {}
export class PhonePathSecurityError extends PhoneStudioError {}
export class PhoneManifestError extends PhoneStudioError {}
export class PhoneSnapshotConflictError extends PhoneStudioError {}
export class PhoneLiveDeliveryDeniedError extends PhoneStudioError {}
export class PhoneOperationUnavailableError extends PhoneStudioError {}

export class PhoneEnvelope {
  constructor(input?: PhoneEnvelopeInput);
  readonly channel: PhoneChannel;
  readonly to: readonly string[];
  readonly from: string | null;
  readonly provider: string | null;
  readonly media: readonly string[];
  readonly metadata: Readonly<JsonObject>;
  toJSON(): JsonObject;
  static create(value?: PhoneEnvelopeInput | PhoneEnvelope): PhoneEnvelope;
}

export class PhoneContent {
  constructor(input?: string | JsonObject);
  readonly text: string | null;
  readonly view: string | null;
  readonly markdown: unknown;
  readonly layout: string | null;
  readonly mmsCaption: string | null;
  readonly mmsCaptionView: string | null;
  readonly data: Readonly<JsonObject>;
  readonly maxSegments: number | null;
  readonly maxBodyBytes: number | null;
  static create(value?: unknown): PhoneContent;
  toJSON(): JsonObject;
}

export class PhoneVariableContract {
  constructor(input?: JsonObject, options?: JsonObject);
  readonly unknown: string;
  readonly variables: Readonly<JsonObject>;
  readonly maxBytes: number | null;
  entries(): Array<[string, JsonObject]>;
  toJSON(): JsonObject;
  static create(value?: unknown): PhoneVariableContract;
}

export class PhoneMessagePolicy {
  constructor(input?: JsonObject);
  readonly category: PhoneCategory;
  readonly maxSegments: number | null;
  readonly requireIdempotency: boolean;
  readonly requireExpiration: boolean;
  readonly requireHttps: boolean;
  toJSON(): JsonObject;
  static create(value?: unknown): PhoneMessagePolicy;
}

export class PhoneMessageDefinition {
  static messageName?: string;
  static id?: string;
  static category?: PhoneCategory;
  static channel?: PhoneChannel;
  static queued?: boolean;
  constructor(data?: JsonObject, context?: JsonObject);
  data: JsonObject;
  context: JsonObject;
  name(): string;
  id(): string;
  category(overrides?: JsonObject): PhoneCategory | Promise<PhoneCategory>;
  channel(overrides?: JsonObject): PhoneChannel | Promise<PhoneChannel>;
  shouldQueue(overrides?: JsonObject): boolean | Promise<boolean>;
  envelope(overrides?: JsonObject): PhoneEnvelope | Promise<PhoneEnvelope>;
  content(overrides?: JsonObject): PhoneContent | Promise<PhoneContent>;
  variables(overrides?: JsonObject): PhoneVariableContract | JsonObject | Promise<PhoneVariableContract | JsonObject>;
  policy(overrides?: JsonObject): PhoneMessagePolicy | JsonObject | Promise<PhoneMessagePolicy | JsonObject>;
  metadata(overrides?: JsonObject): JsonObject | Promise<JsonObject>;
  tags(overrides?: JsonObject): string[] | Promise<string[]>;
  idempotencyKey(overrides?: JsonObject): string | null | Promise<string | null>;
  resolveContext(overrides?: JsonObject): Promise<JsonObject>;
  toJSON(): Promise<JsonObject>;
}

export class PhoneMessageSnapshot {
  constructor(options?: JsonObject);
  readonly id: string;
  readonly integrity: string;
  readonly body: string;
  readonly definition: string | null;
  payload(): JsonObject;
  toJSON(options?: { includeBody?: boolean }): JsonObject;
}

export class PhoneRenderResult {
  constructor(options?: JsonObject);
  readonly definition: string | null;
  readonly category: PhoneCategory;
  readonly channel: PhoneChannel;
  readonly text: string;
  readonly caption: string | null;
  readonly analysis: JsonObject;
  readonly hash: string;
  readonly envelope: PhoneEnvelope;
  readonly redactedData: JsonObject;
  providerPayload(options?: JsonObject): JsonObject;
  toJSON(options?: JsonObject): JsonObject;
}

export class PhoneTextNormalizer {
  constructor(options?: JsonObject);
  normalize(value: unknown, options?: JsonObject): string;
}
export class PhoneMarkdownTextRenderer {
  constructor(options?: JsonObject);
  render(markdown: string, options?: JsonObject): string;
}
export class SmsTextRenderer { constructor(options?: JsonObject); render(value: unknown, options?: JsonObject): string; }
export class MmsCaptionRenderer { constructor(options?: JsonObject); render(value: unknown, options?: JsonObject): string; }
export class PhoneSegmentAnalyzer {
  constructor(options?: JsonObject);
  analyze(text: string, options?: JsonObject): JsonObject;
}
export class PhoneViewRenderer {
  constructor(options?: JsonObject);
  setView(view: unknown): this;
  setEvents(events: unknown): this;
  render(definition: PhoneMessageDefinition | Function, options?: PhoneRenderOptions): Promise<PhoneRenderResult>;
}

export class PhoneVariableValidator {
  constructor(options?: JsonObject);
  validate(input?: JsonObject, contract?: PhoneVariableContract | JsonObject, options?: JsonObject): Promise<JsonObject>;
}
export class PhoneDefinitionValidator { constructor(options?: JsonObject); validate(definition: unknown, options?: JsonObject): Promise<JsonObject>; }
export class PhoneTemplateValidator { constructor(options?: JsonObject); validate(rendered: unknown, options?: JsonObject): Promise<JsonObject>; }
export class PhonePolicyValidator { constructor(options?: JsonObject); validate(rendered: unknown, policy?: PhoneMessagePolicy | JsonObject, options?: JsonObject): Promise<JsonObject>; }
export class PhoneLinkValidator { constructor(options?: JsonObject); validate(text: string, options?: JsonObject): JsonObject; }
export class PhoneLintReport {
  constructor(options?: JsonObject);
  readonly ok: boolean;
  readonly errors: readonly unknown[];
  readonly warnings: readonly unknown[];
  toJSON(): JsonObject;
}

export interface PhoneRegistryEntry { name: string; key: string; slug: string; file: string | null; relativePath: string | null; className?: string; }
export class PhoneMessageRegistry {
  constructor(options?: JsonObject);
  discover(options?: JsonObject): Promise<PhoneRegistryEntry[]>;
  register(name: string, Definition: Function, options?: JsonObject): PhoneRegistryEntry;
  resolve(name: string): PhoneRegistryEntry & { Definition: Function };
  has(name: string): boolean;
  instantiate(name: string, data?: JsonObject, context?: JsonObject): Promise<PhoneMessageDefinition>;
  list(): PhoneRegistryEntry[];
  clear(): void;
}
export class PhoneStoryLoader {
  constructor(options?: JsonObject);
  list(definition?: string | null): Promise<JsonObject[]>;
  load(definition: string, story?: string, options?: JsonObject): Promise<JsonObject>;
  clear(): void;
}
export class PhoneManifestManager {
  constructor(options?: JsonObject);
  build(options?: JsonObject): Promise<JsonObject>;
  read(): Promise<JsonObject | null>;
  verify(options?: JsonObject): Promise<JsonObject>;
}

export class PhonePreviewManager { constructor(options?: JsonObject); create(definition: string, options?: PhoneRenderOptions): Promise<JsonObject>; }
export class PhoneStudioServer {
  constructor(options?: JsonObject);
  readonly requireToken: boolean;
  start(): Promise<JsonObject>;
  close(): Promise<void>;
  snapshot(): JsonObject;
}

export class PhoneMessageGenerator {
  constructor(options?: JsonObject);
  makeMessage(name: string, options?: JsonObject): Promise<JsonObject>;
  makeView(name: string, options?: JsonObject): Promise<JsonObject>;
  makeLayout(name?: string, options?: JsonObject): Promise<JsonObject>;
  makeComponent(name: string, options?: JsonObject): Promise<JsonObject>;
  makeStory(name: string, story?: string, options?: JsonObject): Promise<JsonObject>;
  makeInbound(name: string, options?: JsonObject): Promise<JsonObject>;
  makePolicy(name: string, options?: JsonObject): Promise<JsonObject>;
  makeListener(name: string, options?: JsonObject): Promise<JsonObject>;
}
export { PhoneMessageGenerator as PhoneGenerator };
export function normalizeMessageName(name: string, options?: JsonObject): JsonObject;

export class PhoneCommandGuard { constructor(options?: JsonObject); plan(request?: JsonObject): JsonObject; assertLive(request?: JsonObject): JsonObject; }
export class PhoneQueueOperations {
  constructor(queue?: unknown, options?: JsonObject);
  setQueue(queue: unknown): this;
  setRuntime(runtime: unknown): this;
  stats(): unknown;
  list(options?: JsonObject): Promise<unknown>;
  failed(options?: JsonObject): Promise<unknown>;
  retry(id: string, options?: JsonObject): Promise<unknown>;
  retryAll(options?: JsonObject): Promise<unknown>;
  forget(id: string, options?: JsonObject): Promise<unknown>;
  prune(options?: JsonObject): Promise<unknown>;
  once(options?: JsonObject): Promise<unknown>;
  drain(options?: JsonObject): Promise<unknown>;
  work(options?: JsonObject): Promise<unknown>;
}
export class PhoneOutboxOperations { constructor(options?: JsonObject); setOutbox(value: unknown): this; stats(): unknown; flush(options?: JsonObject): Promise<unknown>; failed(options?: JsonObject): Promise<unknown>; }
export class PhoneSuppressionOperations { constructor(manager?: unknown); list(options?: JsonObject): Promise<unknown>; add(recipient: string, options?: JsonObject): Promise<unknown>; remove(recipient: string, options?: JsonObject): Promise<unknown>; check(recipient: string, options?: JsonObject): Promise<unknown>; }
export class PhoneInboundOperations { constructor(options?: JsonObject); list(options?: JsonObject): Promise<unknown>; show(id: string): Promise<unknown>; replay(id: string, options?: JsonObject): Promise<unknown>; keywords(): unknown[]; test(keyword: string, payload?: JsonObject): Promise<unknown>; }
export class PhoneVerificationOperations { constructor(manager?: unknown); status(id: string): Promise<unknown>; expire(id: string, options?: JsonObject): Promise<unknown>; }
export class PhoneMessageTimeline { constructor(options?: JsonObject); build(id: string, options?: JsonObject): Promise<JsonObject>; }
export class PhoneDeliveryInspector { constructor(options?: JsonObject); list(options?: JsonObject): Promise<unknown>; show(id: string): Promise<unknown>; reconcile(id: string, options?: JsonObject): Promise<unknown>; }
export class PhoneMessageSnapshotRepository { constructor(options?: JsonObject); init(): Promise<this>; put(input?: JsonObject | PhoneMessageSnapshot): Promise<JsonObject>; save(input?: JsonObject | PhoneMessageSnapshot): Promise<JsonObject>; get(id: string): Promise<JsonObject | null>; list(options?: JsonObject): Promise<JsonObject[]>; snapshot(): JsonObject; }

export class PhoneStudioEventBridge { constructor(options?: JsonObject); setEvents(events: unknown): this; dispatch(name: string, payload?: JsonObject): Promise<unknown>; }
export class PhoneScenario { constructor(options?: JsonObject); toJSON(): JsonObject; }
export class PhoneScenarioRunner { constructor(options?: JsonObject); run(definition: string, story?: string, options?: JsonObject): Promise<JsonObject>; }
export class PhoneSnapshotManager { constructor(options?: JsonObject); normalize(result: unknown): unknown; path(definition: string, story?: string): string; compare(definition: string, story: string, result: unknown, options?: JsonObject): Promise<JsonObject>; }

export class PhoneStudioManager {
  constructor(options?: JsonObject);
  readonly config: JsonObject;
  readonly registry: PhoneMessageRegistry;
  readonly generator: PhoneMessageGenerator;
  readonly manifest: PhoneManifestManager;
  readonly snapshots: PhoneSnapshotManager;
  initialize(options?: JsonObject): Promise<this>;
  ready(options?: JsonObject): Promise<this>;
  setPhoneManager(manager: unknown): this;
  requirePhoneManager(): unknown;
  discover(options?: JsonObject): Promise<PhoneRegistryEntry[]>;
  list(options?: JsonObject): Promise<PhoneRegistryEntry[]>;
  stories(definition?: string | null): Promise<JsonObject[]>;
  resolve(input: string | Function | PhoneMessageDefinition, options?: PhoneRenderOptions): Promise<PhoneMessageDefinition>;
  variables(name: string, options?: PhoneRenderOptions): Promise<JsonObject>;
  validate(input: string | Function | PhoneMessageDefinition, options?: PhoneRenderOptions): Promise<JsonObject>;
  validateNamed(name: string, options?: PhoneRenderOptions): Promise<JsonObject>;
  render(input: string | Function | PhoneMessageDefinition, options?: PhoneRenderOptions): Promise<PhoneRenderResult>;
  renderNamed(name: string, options?: PhoneRenderOptions): Promise<PhoneRenderResult>;
  lintNamed(name: string, options?: PhoneRenderOptions): Promise<PhoneLintReport>;
  previewNamed(name: string, options?: PhoneRenderOptions): Promise<JsonObject>;
  buildManifest(options?: JsonObject): Promise<JsonObject>;
  verifyManifest(options?: JsonObject): Promise<JsonObject>;
  optimize(options?: JsonObject): Promise<JsonObject>;
  testSnapshots(options?: JsonObject): Promise<JsonObject>;
  runScenario(name: string, story?: string, options?: JsonObject): Promise<JsonObject>;
  projectProviderPayload(rendered: PhoneRenderResult, options?: JsonObject): JsonObject;
  persistSnapshot(rendered: PhoneRenderResult, options?: JsonObject): Promise<JsonObject>;
  testNamed(name: string, options?: JsonObject): Promise<JsonObject>;
  deliverNamed(name: string, options?: JsonObject): Promise<JsonObject>;
  queueNamed(name: string, options?: JsonObject): Promise<JsonObject>;
  laterNamed(name: string, options?: JsonObject): Promise<JsonObject>;
  sendBatch(name: string, recipients: string | Iterable<unknown> | AsyncIterable<unknown>, options?: JsonObject): Promise<JsonObject>;
  messages(options?: JsonObject): Promise<unknown>;
  message(id: string): Promise<unknown>;
  messageTimeline(id: string, options?: JsonObject): Promise<unknown>;
  providers(): Promise<unknown>;
  doctor(options?: JsonObject): Promise<JsonObject>;
  health(): JsonObject;
  metrics(options?: JsonObject): JsonObject | string;
  snapshot(): JsonObject;
  startServer(options?: JsonObject): Promise<JsonObject>;
  closeServer(): Promise<void>;
  clear(): Promise<JsonObject>;
  close(): Promise<void>;
}
export function createPhoneStudio(options?: JsonObject): PhoneStudioManager;

export const PROVIDER_OWNER: 'provider:phone';
export const COMMAND_TAG: 'console.command';
export class PhoneStudioCommand {
  constructor(studio: PhoneStudioManager, definition?: JsonObject);
  signature: string;
  description: string;
  boot: string;
  processMode: string;
  allowTransportStart: boolean;
  allowTransportAutoStart: boolean;
  allowBackgroundStart: boolean;
  allowBackgroundAutoStart: boolean;
  destructive: boolean;
  remoteAllowed: boolean;
  requires: string[];
  optional: string[];
  handle(context: unknown): Promise<unknown>;
}
export class OperationCommand extends PhoneStudioCommand {}
export function createPhoneStudioCommands(studio: PhoneStudioManager | JsonObject): readonly PhoneStudioCommand[];
export function registerPhoneStudioCommands(app: unknown, studio: PhoneStudioManager, options?: JsonObject): Readonly<{ commands: readonly PhoneStudioCommand[]; bindings: string[] }>;

export default PhoneStudioManager;
