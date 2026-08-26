export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type UnknownRecord = Record<string, unknown>;

export interface PaymentMoney {
  amount: number;
  currency: string;
}

export interface PaymentEnvelopeInput {
  definition: string;
  operation: string;
  amount?: number;
  currency?: string;
  money?: PaymentMoney;
  provider?: string | null;
  tenantId?: string | null;
  idempotencyKey?: string | null;
  customer?: UnknownRecord | null;
  payload?: UnknownRecord;
  metadata?: UnknownRecord;
  receipt?: unknown;
  policy?: unknown;
  tags?: string[];
  expiresAt?: string | Date | null;
  context?: UnknownRecord;
}

export interface PaymentStudioCommandDescriptor {
  signature: string;
  description: string;
  boot: string;
  requires: string[];
  optional: string[];
  processMode: 'finite' | 'long-running';
  allowTransportStart: boolean;
  allowTransportAutoStart: boolean;
  allowBackgroundStart: boolean;
  allowBackgroundAutoStart: boolean;
  destructive: boolean;
  remoteAllowed: boolean;
  handle(context: unknown): Promise<unknown>;
}

export class PaymentStudioError extends Error { code: string; status: number | null; retryable: boolean; details: unknown; }
export class PaymentStudioConfigurationError extends PaymentStudioError {}
export class PaymentDefinitionInvalidError extends PaymentStudioError {}
export class PaymentDefinitionNotFoundError extends PaymentStudioError {}
export class PaymentStoryNotFoundError extends PaymentStudioError {}
export class PaymentVariableValidationError extends PaymentStudioError {}
export class PaymentReceiptInvalidError extends PaymentStudioError {}
export class PaymentReceiptNotFoundError extends PaymentStudioError {}
export class PaymentReceiptIntegrityError extends PaymentStudioError {}
export class PaymentMutationDeniedError extends PaymentStudioError {}
export class PaymentOperationDeniedError extends PaymentStudioError {}
export class PaymentOperationUnsupportedError extends PaymentStudioError {}
export class PaymentPathSecurityError extends PaymentStudioError {}
export class PaymentStudioServerError extends PaymentStudioError {}

export class PaymentEnvelope {
  constructor(input: PaymentEnvelopeInput);
  static create(value: PaymentEnvelope | PaymentEnvelopeInput): PaymentEnvelope;
  readonly schemaVersion: number;
  readonly definition: string;
  readonly operation: string;
  readonly amount: number;
  readonly currency: string;
  readonly provider: string | null;
  readonly tenantId: string | null;
  readonly idempotencyKey: string | null;
  toExecutionInput(): UnknownRecord;
  toExecutionOptions(extra?: UnknownRecord): UnknownRecord;
  toJSON(): UnknownRecord;
}

export class PaymentDefinition {
  constructor(data?: UnknownRecord, context?: UnknownRecord);
  name(): string;
  slug(): string;
  operation(): string | Promise<string>;
  money(): PaymentMoney | Promise<PaymentMoney>;
  customer(): unknown | Promise<unknown>;
  provider(): string | null | Promise<string | null>;
  metadata(): UnknownRecord | Promise<UnknownRecord>;
  payload(): UnknownRecord | Promise<UnknownRecord>;
  idempotencyKey(): string | null | Promise<string | null>;
  variables(): UnknownRecord | Promise<UnknownRecord>;
  operationPolicy(): PaymentOperationPolicy | UnknownRecord | Promise<PaymentOperationPolicy | UnknownRecord>;
  resolveContext(overrides?: UnknownRecord): Promise<UnknownRecord>;
}

export class PaymentOperationPolicy {
  constructor(options?: UnknownRecord);
  static create(value?: PaymentOperationPolicy | UnknownRecord): PaymentOperationPolicy;
  allowsOperation(operation: string): boolean;
  allowsProvider(provider?: string | null): boolean;
  allowsCurrency(currency?: string | null): boolean;
  toJSON(): UnknownRecord;
}

export class PaymentVariableContract {
  constructor(input?: UnknownRecord);
  static create(value?: PaymentVariableContract | UnknownRecord): PaymentVariableContract;
  toJSON(): UnknownRecord;
}

export class ReceiptDefinition {
  constructor(snapshot?: unknown, context?: UnknownRecord);
  views(): Record<string, string>;
  variables(): UnknownRecord;
  metadata(): UnknownRecord;
}

export class ReceiptSnapshot {
  constructor(input?: UnknownRecord);
  static create(value: ReceiptSnapshot | UnknownRecord): ReceiptSnapshot;
  readonly id: string;
  readonly number: string;
  readonly transactionId: string | null;
  readonly tenantId: string | null;
  readonly amount: number;
  readonly currency: string;
  readonly integrity: UnknownRecord | null;
  toJSON(): UnknownRecord;
}

export class ReceiptIntegrity {
  constructor(options?: { algorithm?: 'sha256' | 'hmac-sha256'; key?: string; keyId?: string });
  sign(snapshot: unknown): UnknownRecord;
  verify(snapshot: unknown, options?: UnknownRecord): UnknownRecord;
}
export class ReceiptNumberGenerator { constructor(options?: UnknownRecord); next(options?: UnknownRecord): Promise<string> | string; }
export class ReceiptProjector { constructor(options?: UnknownRecord); project(result: unknown, options?: UnknownRecord): Promise<ReceiptSnapshot>; }
export class ReceiptRepository {
  constructor(options?: UnknownRecord);
  init(): Promise<this>;
  put(snapshot: ReceiptSnapshot | UnknownRecord, options?: UnknownRecord): Promise<ReceiptSnapshot>;
  get(id: string, options?: UnknownRecord): Promise<ReceiptSnapshot | null>;
  require(id: string): Promise<ReceiptSnapshot>;
  list(options?: UnknownRecord): Promise<ReceiptSnapshot[]>;
  snapshot(): UnknownRecord;
}
export class ReceiptDeliveryService { constructor(options?: UnknownRecord); deliver(snapshot: unknown, options?: UnknownRecord): Promise<unknown>; }

export class PaymentDefinitionRegistry {
  constructor(options?: UnknownRecord);
  discover(options?: UnknownRecord): Promise<UnknownRecord[]>;
  resolve(name: string): UnknownRecord;
  list(): UnknownRecord[];
}
export class PaymentStoryLoader { constructor(options?: UnknownRecord); list(definition?: string | null): Promise<UnknownRecord[]>; load(definition: string, story?: string, options?: UnknownRecord): Promise<UnknownRecord>; }
export class PaymentManifestManager { constructor(options?: UnknownRecord); build(options?: UnknownRecord): Promise<UnknownRecord>; verify(options?: UnknownRecord): Promise<UnknownRecord>; }

export class PaymentVariableValidator { constructor(options?: UnknownRecord); validate(data: unknown, contract?: unknown, options?: UnknownRecord): Promise<UnknownRecord>; }
export class PaymentDefinitionValidator { constructor(options?: UnknownRecord); validate(definition: unknown, context?: UnknownRecord, options?: UnknownRecord): Promise<UnknownRecord>; }
export class PaymentOperationValidator { constructor(options?: UnknownRecord); validate(operation: string, input?: UnknownRecord): UnknownRecord; }
export class PaymentViewValidator { constructor(options?: UnknownRecord); validate(rendered: unknown, options?: UnknownRecord): UnknownRecord; }
export class PaymentLintReport { constructor(input?: UnknownRecord); toJSON(): UnknownRecord; }

export class PaymentRenderResult {
  readonly receipt: ReceiptSnapshot;
  readonly html: string;
  readonly text: string;
  readonly markdown: string;
  toJSON(options?: UnknownRecord): UnknownRecord;
}
export class PaymentTextRenderer { render(html: string, options?: UnknownRecord): string; }
export class PaymentViewRenderer { constructor(options?: UnknownRecord); setView(view: unknown): this; render(snapshot: unknown, definition?: unknown, options?: UnknownRecord): Promise<PaymentRenderResult>; }

export class PaymentApprovalService {
  constructor(options?: UnknownRecord);
  request(plan: unknown, options?: UnknownRecord): Promise<UnknownRecord>;
  approve(id: string, options?: UnknownRecord): Promise<UnknownRecord>;
  reject(id: string, options?: UnknownRecord): Promise<UnknownRecord>;
  verify(id: string, plan: unknown, options?: UnknownRecord): Promise<UnknownRecord>;
  claim(id: string, plan: unknown, options?: UnknownRecord): Promise<UnknownRecord>;
  get(id: string): Promise<UnknownRecord | null>;
}
export class PaymentCommandGuard { constructor(options?: UnknownRecord); plan(operation: string, input?: UnknownRecord, options?: UnknownRecord): UnknownRecord; authorize(plan: unknown, options?: UnknownRecord): Promise<UnknownRecord>; execute(plan: unknown, callback: () => Promise<unknown>, options?: UnknownRecord): Promise<unknown>; }
export class PaymentExecutionAdapter { constructor(options?: UnknownRecord); setManager(manager: unknown): this; execute(operation: string, input?: UnknownRecord, options?: UnknownRecord): Promise<unknown>; }
export class PaymentQueueOperations { constructor(options?: UnknownRecord); setManager(manager: unknown): this; stats(): UnknownRecord; }
export class PaymentTimelineService { constructor(options?: UnknownRecord); setManager(manager: unknown): this; timeline(id: string, options?: UnknownRecord): Promise<UnknownRecord>; }
export class ReconciliationPlanner { constructor(options?: UnknownRecord); setService(service: unknown): this; plan(options?: UnknownRecord): Promise<UnknownRecord>; apply(plan: unknown, options?: UnknownRecord): Promise<UnknownRecord>; }
export class SettlementInspector { constructor(options?: UnknownRecord); list(options?: UnknownRecord): Promise<unknown>; }
export class DisputeInspector { constructor(options?: UnknownRecord); list(options?: UnknownRecord): Promise<unknown>; get(id: string, options?: UnknownRecord): Promise<unknown>; }

export class PaymentPreviewManager { constructor(options?: UnknownRecord); create(definition: string, options?: UnknownRecord): Promise<UnknownRecord>; }
export class PaymentStudioServer { constructor(options?: UnknownRecord); start(): Promise<this>; close(): Promise<void>; url(options?: UnknownRecord): string | null; }
export class PaymentGenerator {
  constructor(options?: UnknownRecord);
  makePayment(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeReceipt(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeView(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeLayout(name?: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeComponent(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeStory(definition: string, story?: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makeListener(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  makePolicy(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
}
export class PaymentStudioEventBridge { constructor(options?: UnknownRecord); setEvents(events: unknown): this; emit(event: string, payload?: UnknownRecord): Promise<unknown>; }
export class PaymentScenario { constructor(input?: UnknownRecord); }
export class PaymentScenarioRunner { constructor(options?: UnknownRecord); run(definition: string, scenario: unknown, options?: UnknownRecord): Promise<UnknownRecord>; }
export class PaymentSnapshotManager { constructor(options?: UnknownRecord); test(options?: UnknownRecord): Promise<UnknownRecord>; }

export class PaymentStudioCommand implements PaymentStudioCommandDescriptor {
  constructor(studio: PaymentStudioManager, definition?: UnknownRecord);
  signature: string;
  description: string;
  boot: string;
  requires: string[];
  optional: string[];
  processMode: 'finite' | 'long-running';
  allowTransportStart: boolean;
  allowTransportAutoStart: boolean;
  allowBackgroundStart: boolean;
  allowBackgroundAutoStart: boolean;
  destructive: boolean;
  remoteAllowed: boolean;
  handle(context: unknown): Promise<unknown>;
}
export class OperationCommand extends PaymentStudioCommand {}

export class PaymentStudioManager {
  constructor(options?: UnknownRecord);
  initialize(options?: UnknownRecord): Promise<this>;
  ready(options?: UnknownRecord): Promise<this>;
  list(options?: UnknownRecord): Promise<UnknownRecord[]>;
  variables(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  stories(name?: string | null): Promise<UnknownRecord[]>;
  validateNamed(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  lintNamed(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  renderNamed(name: string, options?: UnknownRecord): Promise<PaymentRenderResult>;
  previewNamed(name: string, options?: UnknownRecord): Promise<UnknownRecord>;
  execute(input: string | PaymentDefinition | PaymentEnvelope, options?: UnknownRecord): Promise<unknown>;
  executeOperation(operation: string, input?: UnknownRecord, options?: UnknownRecord): Promise<unknown>;
  createReceipt(result: unknown, options?: UnknownRecord): Promise<ReceiptSnapshot>;
  getReceipt(id: string): Promise<ReceiptSnapshot>;
  listReceipts(options?: UnknownRecord): Promise<ReceiptSnapshot[]>;
  verifyReceipt(input: string | ReceiptSnapshot, options?: UnknownRecord): Promise<UnknownRecord>;
  renderReceipt(id: string | ReceiptSnapshot, options?: UnknownRecord): Promise<PaymentRenderResult>;
  deliverReceipt(id: string | ReceiptSnapshot, options?: UnknownRecord): Promise<unknown>;
  health(): Promise<UnknownRecord>;
  metrics(options?: UnknownRecord): UnknownRecord;
  snapshot(): UnknownRecord;
  startServer(options?: UnknownRecord): Promise<PaymentStudioServer>;
  close(): Promise<void>;
}

export function createPaymentStudio(options?: UnknownRecord): PaymentStudioManager;
export function createPaymentStudioCommands(studio: PaymentStudioManager): readonly PaymentStudioCommand[];
export function registerPaymentStudioCommands(app: unknown, studio: PaymentStudioManager, options?: UnknownRecord): UnknownRecord;
export default PaymentStudioManager;
