export type PaymentProfileName = 'v1' | 'strict' | 'enterprise' | 'production';
export type PaymentOperation =
  | 'payments.create'
  | 'payments.authorize'
  | 'payments.capture'
  | 'payments.cancel'
  | 'payments.retrieve'
  | 'customers.create'
  | 'customers.retrieve'
  | 'invoices.create'
  | 'invoices.retrieve'
  | 'subscriptions.create'
  | 'subscriptions.cancel'
  | 'subscriptions.retrieve'
  | 'refunds.create'
  | 'refunds.retrieve'
  | 'disputes.retrieve'
  | 'disputes.update'
  | 'payouts.retrieve'
  | 'webhooks.verify'
  | (string & {});

export interface PaymentContextInput {
  requestId?: string | null;
  traceId?: string | null;
  operationId?: string | null;
  tenantId?: string | null;
  actorId?: string | null;
  provider?: string | null;
  providerAccount?: string | null;
  locale?: string | null;
  metadata?: Record<string, unknown>;
}

export interface PaymentExecutionOptions {
  provider?: string;
  context?: PaymentContextInput;
  tenantId?: string | null;
  actorId?: string | null;
  metadata?: Record<string, unknown> | null;
  operationId?: string;
  idempotencyKey?: string;
  idempotencyTtlMs?: number;
  idempotencyWaitTimeoutMs?: number;
  requireIdempotency?: boolean;
  retainIdempotencyFailures?: boolean;
  idempotent?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  queueTimeoutMs?: number;
  maxAttempts?: number;
  allowAmbiguousRetry?: boolean;
  allowHttpErrors?: boolean;
  headers?: Record<string, string>;
  raw?: boolean;
  rawResult?: boolean;
  normalized?: boolean;
  priority?: number;
  delayMs?: number;
  jobId?: string;
  jobTimeoutMs?: number;
}

export interface PaymentConfigurationInput {
  profile?: PaymentProfileName;
  environment?: string;
  default?: string;
  providers?: Record<string, Record<string, unknown>>;
  transport?: Record<string, unknown>;
  retries?: Record<string, unknown>;
  circuitBreaker?: Record<string, unknown>;
  bulkhead?: Record<string, unknown>;
  queue?: Record<string, unknown>;
  idempotency?: Record<string, unknown>;
  cache?: Record<string, unknown>;
  webhooks?: Record<string, unknown>;
  metrics?: Record<string, unknown>;
  events?: Record<string, unknown>;
  outbox?: Record<string, unknown>;
  audit?: Record<string, unknown>;
  ledger?: Record<string, unknown>;
  validation?: Record<string, unknown>;
  security?: Record<string, unknown>;
  stores?: Record<string, string>;
  tenancy?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface PaymentResultData<TRaw = unknown> {
  success?: boolean;
  provider?: string | null;
  operation?: string | null;
  id?: string | null;
  status?: string | null;
  amount?: number | bigint | null;
  currency?: string | null;
  customerId?: string | null;
  paymentMethodId?: string | null;
  providerRequestId?: string | null;
  operationId?: string | null;
  traceId?: string | null;
  tenantId?: string | null;
  attempts?: number;
  durationMs?: number | null;
  idempotencyReplayed?: boolean;
  createdAt?: string;
  raw?: TRaw;
  metadata?: Record<string, unknown> | null;
}

export class PaymentResult<TRaw = unknown> implements PaymentResultData<TRaw> {
  constructor(data?: PaymentResultData<TRaw>, options?: { freeze?: boolean });
  success: boolean;
  provider: string | null;
  operation: string | null;
  id: string | null;
  status: string;
  amount: number | bigint | null;
  currency: string | null;
  customerId: string | null;
  paymentMethodId: string | null;
  providerRequestId: string | null;
  operationId: string | null;
  traceId: string | null;
  tenantId: string | null;
  attempts: number;
  durationMs: number | null;
  idempotencyReplayed: boolean;
  createdAt: string;
  raw: TRaw;
  metadata: Record<string, unknown> | null;
  with<TNextRaw = TRaw>(values?: PaymentResultData<TNextRaw>, options?: { freeze?: boolean }): PaymentResult<TNextRaw>;
  toJSON(options?: { includeRaw?: boolean }): PaymentResultData<TRaw>;
}

export class Money {
  constructor(amountMinor: number | bigint, currency: string, options?: { exponent?: number });
  readonly amountMinor: number | bigint;
  readonly currency: string;
  readonly exponent: number;
  static of(amountMinor: number | bigint, currency: string, options?: { exponent?: number }): Money;
  static from(value: Money | number | bigint | { amountMinor?: number | bigint; amount?: number | bigint; value?: number | bigint; currency?: string; exponent?: number }, currency?: string): Money;
  static usd(amountMinor: number | bigint): Money;
  static eur(amountMinor: number | bigint): Money;
  static gbp(amountMinor: number | bigint): Money;
  add(other: Money | number | bigint | object): Money;
  subtract(other: Money | number | bigint | object): Money;
  negate(): Money;
  isPositive(): boolean;
  equals(other: Money | number | bigint | object): boolean;
  assertSameCurrency(other: Money): void;
  toMinorNumber(): number;
  toMajorString(): string;
  toMajorNumber(): number;
  format(locale?: string, options?: Intl.NumberFormatOptions): string;
  toJSON(): { amountMinor: number | string; currency: string; exponent: number };
}

export interface PaymentProviderDescriptor {
  source?: string;
  version?: string;
  capabilities?: Iterable<string>;
  replace?: boolean;
  metadata?: Record<string, unknown>;
}

export class PaymentProvider {
  static providerName?: string;
  static providerVersion?: string;
  static capabilities?: Iterable<string>;
  constructor(options?: { name?: string; version?: string; capabilities?: Iterable<string>; [key: string]: unknown });
  name: string;
  version: string;
  capabilities: Set<string>;
  options: Record<string, unknown>;
  supports(capability: string): boolean;
  assertCapability(capability: string): string;
  execute(operation: string, payload: unknown, context?: Record<string, unknown>): Promise<{ raw: unknown; response: unknown }>;
  normalize(raw: unknown, operation: string, response?: unknown): Record<string, unknown>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export class ProviderRegistry {
  constructor(options?: { duplicatePolicy?: 'reject' | 'replace' | 'ignore' });
  register(name: string, provider: object, descriptor?: PaymentProviderDescriptor): this;
  unregister(name: string): boolean;
  has(name: string): boolean;
  get<T = PaymentProvider>(name: string, context?: PaymentContextInput): T;
  names(): string[];
  list(): Array<Record<string, unknown>>;
  health(): Promise<Array<Record<string, unknown>>>;
  close(): Promise<void>;
}

export interface PaymentManagerOptions {
  profile?: PaymentProfileName;
  env?: Record<string, string | undefined>;
  logger?: object;
  events?: object;
  emitter?: object;
  redis?: object;
  database?: object;
  rawmongo?: object;
  nodeId?: string;
  providers?: Record<string, object | Function>;
  queue?: object;
  paymentStore?: object;
  attemptStore?: object;
  ledgerStore?: object;
  idempotencyStore?: object;
  webhookInbox?: object;
  outbox?: object;
  auditSink?: object;
  resolveWebhookTenant?: Function;
  [key: string]: unknown;
}

export class PaymentManager {
  constructor(config?: PaymentConfigurationInput | PaymentConfiguration, options?: PaymentManagerOptions);
  readonly configuration: PaymentConfiguration;
  readonly profile: Record<string, unknown>;
  readonly registry: ProviderRegistry;
  readonly providers: ProviderRegistry;
  readonly metrics: PaymentMetrics;
  readonly ledger: PaymentLedger;
  readonly queue: MemoryPaymentQueue | RedisStreamPaymentQueue | object;
  readonly events: PaymentEventPublisher;
  readonly reports: PaymentReportService;
  readonly reconciliation: ReconciliationService;
  readonly webhooks: WebhookProcessor;
  readonly webhookController: PaymentWebhookController;
  readonly healthService: PaymentHealth;
  closed: boolean;

  registerProvider(name: string, provider: object, descriptor?: PaymentProviderDescriptor): this;
  extend(name: string, factory: Function, descriptor?: PaymentProviderDescriptor): this;
  getProvider<T = PaymentProvider>(name?: string): T;
  getProviderInstance<T = PaymentProvider>(name?: string): T;
  provider<T = PaymentProvider>(name?: string): T;
  driver<T = PaymentProvider>(name?: string): T;
  defaultProvider(): string;
  using(name?: string): PaymentScope;
  forTenant(tenantId: string): PaymentScope;

  execute<TRaw = unknown>(operation: PaymentOperation, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  execute<TRaw = unknown>(operation: PaymentOperation, provider: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;

  processPayment<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  createInvoice<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  billCustomer<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  createCustomer<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  authorizePayment<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  capturePayment<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  cancelPayment<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  retrievePayment<TRaw = unknown>(providerName: string, id: string, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  refundPayment<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  createSubscription<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  cancelSubscription<TRaw = unknown>(providerName: string, id: string, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;
  handleDispute<TRaw = unknown>(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult<TRaw> | TRaw>;

  queueOperation(operation: PaymentOperation, providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<unknown>;
  asyncProcessPayment(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<unknown>;
  asyncCreateInvoice(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<unknown>;
  asyncBillCustomer(providerName: string, data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<unknown>;
  handleQueuedMessage(message: Record<string, unknown>): Promise<unknown>;
  getCachedCustomer<T>(id: string, fetcher: () => T | Promise<T>, ttlMs?: number): Promise<T>;
  on(name: string, listener: (event: PaymentEventEnvelope) => unknown, options?: Record<string, unknown>): () => boolean;
  once(name: string, listener: (event: PaymentEventEnvelope) => unknown, options?: Record<string, unknown>): () => boolean;
  off(name: string, listener: Function): boolean;
  runWithContext<T>(context: PaymentContextInput, callback: (...args: unknown[]) => T, ...args: unknown[]): T;
  currentContext(): PaymentContext | null;
  webhook(providerName: string, rawBody: Uint8Array | string, headers?: Record<string, string | string[] | undefined>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  flushOutbox(limit?: number): Promise<Array<Record<string, unknown>>>;
  doctor(): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  prometheus(): string;
  close(options?: { timeoutMs?: number; flushOutbox?: boolean; outboxLimit?: number; abortPending?: boolean; force?: boolean }): Promise<void>;
  static fake(options?: Record<string, unknown>): PaymentManager;
}

export class PaymentScope {
  readonly manager: PaymentManager;
  readonly providerName: string;
  readonly context: Readonly<PaymentContextInput>;
  readonly execution: Readonly<PaymentExecutionOptions>;
  using(providerName: string): PaymentScope;
  forTenant(tenantId: string): PaymentScope;
  asActor(actorId: string): PaymentScope;
  forAccount(providerAccount: string): PaymentScope;
  withLocale(locale: string): PaymentScope;
  withIdempotencyKey(idempotencyKey: string): PaymentScope;
  withTimeout(timeoutMs: number): PaymentScope;
  withSignal(signal: AbortSignal): PaymentScope;
  requireIdempotency(enabled?: boolean): PaymentScope;
  returningRaw(enabled?: boolean): PaymentScope;
  normalized(): PaymentScope;
  withCustomer(customerId: string): PaymentScope;
  withPaymentMethod(paymentMethodId: string): PaymentScope;
  withDescription(description: string): PaymentScope;
  withMetadata(metadata: Record<string, unknown>): PaymentScope;
  priority(value: number): PaymentScope;
  readonly queued: PaymentScope;
  immediate(): PaymentScope;
  raw<T = PaymentProvider>(): T;
  charge(value: Money | number | bigint | object, currencyOrData?: string | Record<string, unknown>, data?: Record<string, unknown>): ChargeBuilder;
  authorize(value: Money | number | bigint | object, currencyOrData?: string | Record<string, unknown>, data?: Record<string, unknown>): ChargeBuilder;
  refund(paymentId: string, value?: Money | number | bigint | null, currencyOrData?: string | Record<string, unknown>, data?: Record<string, unknown>): RefundBuilder;
  subscription(data?: Record<string, unknown>): SubscriptionBuilder;
  operation(operation: PaymentOperation, data?: Record<string, unknown>): OperationBuilder;
  process<TRaw = unknown>(data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  invoice<TRaw = unknown>(data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  customer<TRaw = unknown>(data: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<TRaw | PaymentResult<TRaw>>;
  capture(paymentId: string, value?: Money | number | bigint | null, currencyOrData?: string | Record<string, unknown>, data?: Record<string, unknown>): Promise<PaymentResult | unknown>;
  cancel(paymentId: string, data?: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  retrieve(paymentId: string, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  createCustomer(data?: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  createInvoice(data?: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  createSubscription(data?: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  cancelSubscription(subscriptionId: string, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  updateDispute(disputeId: string, data?: Record<string, unknown>, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
}

export class OperationBuilder {
  readonly scope: PaymentScope;
  readonly operation: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly execution: Readonly<PaymentExecutionOptions>;
  clone(values?: Record<string, unknown>): this;
  with(values?: Record<string, unknown>): this;
  set(key: string, value: unknown): this;
  metadata(values?: Record<string, unknown>): this;
  description(value: string): this;
  idempotencyKey(value: string): this;
  timeout(ms: number): this;
  signal(signal: AbortSignal): this;
  attempts(maxAttempts: number): this;
  raw(enabled?: boolean): this;
  normalized(enabled?: boolean): this;
  execute(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  send(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  submit(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  queue(options?: PaymentExecutionOptions): Promise<unknown>;
  rawProvider<T = PaymentProvider>(): T;
  toJSON(): Record<string, unknown>;
}

export class ChargeBuilder extends OperationBuilder {
  customer(customerId: string): this;
  paymentMethod(paymentMethodId: string): this;
  source(source: string): this;
  destination(accountId: string): this;
  applicationFee(amountMinor: number): this;
  statementDescriptor(value: string): this;
  receiptEmail(value: string): this;
  offSession(enabled?: boolean): this;
  confirm(enabled?: boolean): this;
  capture(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  authorize(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
}

export class RefundBuilder extends OperationBuilder {
  amount(value: Money | number | bigint | object, currency?: string): this;
  reason(value: string): this;
  paymentIntent(value: string): this;
  refund(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
}

export class SubscriptionBuilder extends OperationBuilder {
  customer(customerId: string): this;
  price(priceId: string, quantity?: number): this;
  trialDays(days: number): this;
  trialUntil(timestamp: number | Date): this;
  collectionMethod(value: string): this;
  create(options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
  cancel(subscriptionId?: string, options?: PaymentExecutionOptions): Promise<PaymentResult | unknown>;
}

export class PaymentConfiguration {
  constructor(input?: PaymentConfigurationInput, options?: { profile?: PaymentProfileName; env?: Record<string, string | undefined> });
  readonly profile: Record<string, unknown>;
  get<T = unknown>(path: string, fallback?: T): T;
  provider(name: string): Record<string, unknown> | null;
  toJSON(): PaymentConfigurationInput;
  diagnose(): { ok: boolean; issues: Array<Record<string, unknown>>; warnings: Array<Record<string, unknown>> };
}

export class PaymentContext {
  constructor(values?: PaymentContextInput);
  readonly requestId: string;
  readonly traceId: string;
  readonly operationId: string | null;
  readonly tenantId: string | null;
  readonly actorId: string | null;
  readonly provider: string | null;
  readonly providerAccount: string | null;
  readonly locale: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  with(values?: PaymentContextInput): PaymentContext;
  toJSON(): PaymentContextInput;
}

export class PaymentContextManager {
  constructor(options?: { nodeId?: string });
  create(values?: PaymentContextInput): PaymentContext;
  current(): PaymentContext | null;
  run<T>(context: PaymentContext | PaymentContextInput, callback: (...args: unknown[]) => T, ...args: unknown[]): T;
  enter(context: PaymentContext | PaymentContextInput): PaymentContext;
  disable(): void;
}

export interface PaymentEventEnvelope<T = unknown> {
  readonly id: string;
  readonly name: string;
  readonly payload: T;
  readonly context: Readonly<PaymentContextInput>;
  readonly occurredAt: string;
  readonly schemaVersion: number;
}

export class PaymentEventPublisher {
  constructor(options?: Record<string, unknown>);
  on(name: string, listener: (event: PaymentEventEnvelope) => unknown, options?: { priority?: number; once?: boolean }): () => boolean;
  once(name: string, listener: (event: PaymentEventEnvelope) => unknown, options?: { priority?: number }): () => boolean;
  off(name: string, listener: Function): boolean;
  publish<T = unknown>(name: string, payload?: T, context?: PaymentContextInput & Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}

export class OutboxDispatcher {
  constructor(options?: Record<string, unknown>);
  flush(limit?: number): Promise<Array<Record<string, unknown>>>;
  start(): this;
  close(options?: { flush?: boolean; limit?: number }): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class PaymentLedger {
  constructor(store: object, options?: Record<string, unknown>);
  append(input?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  recordResult(result: PaymentResult, request?: Record<string, unknown>, context?: PaymentContextInput): Promise<Record<string, unknown> | null>;
  verify(query?: Record<string, unknown>): Promise<{ ok: boolean; count: number; failures: Array<Record<string, unknown>>; lastHash: string | null; lastSequence: number }>;
  snapshot(): Record<string, unknown>;
}

export class MemoryPaymentQueue {
  constructor(options?: Record<string, unknown>);
  enqueue<T>(job: () => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  drain(options?: Record<string, unknown>): Promise<void>;
  close(options?: Record<string, unknown>): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class RedisStreamPaymentQueue {
  constructor(client: object, options?: Record<string, unknown>);
  ensureGroup(): Promise<boolean>;
  enqueue(job: object | Function, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  enqueueMessage(message: object, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  read(options?: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  work(handler: (message: object, meta: Record<string, unknown>) => unknown, options?: Record<string, unknown>): Promise<void>;
  processBatch(handler: (message: object, meta: Record<string, unknown>) => unknown, options?: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  ack(...ids: string[]): Promise<number>;
  close(options?: Record<string, unknown>): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class PaymentHttpTransport {
  constructor(options?: Record<string, unknown>);
  request(options: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class PaymentMetrics {
  constructor(options?: Record<string, unknown>);
  increment(name: string, amount?: number, labels?: Record<string, unknown>): void;
  observe(name: string, value: number, labels?: Record<string, unknown>): void;
  snapshot(): Record<string, unknown>;
  prometheus(): string;
  reset(): void;
}

export class PaymentLogger { constructor(logger?: object, options?: Record<string, unknown>); }
export class PaymentAudit { constructor(options?: Record<string, unknown>); record(action: string, data?: Record<string, unknown>): Promise<unknown>; snapshot(): Record<string, unknown>; }
export class PaymentHealth { constructor(options?: Record<string, unknown>); snapshot(): Promise<Record<string, unknown>>; }
export class PrometheusFormatter { static format(snapshot: Record<string, unknown>, options?: Record<string, unknown>): string; }
export class PaymentRedactor { constructor(options?: Record<string, unknown>); redact<T>(value: T): T; }
export class EncryptionKeyring { constructor(options?: Record<string, unknown>); readonly enabled: boolean; encrypt(value: string | Uint8Array, options?: { keyId?: string; aad?: string }): string; decrypt(token: string, options?: { aad?: string; buffer?: false }): string; decrypt(token: string, options: { aad?: string; buffer: true }): Uint8Array; compare(a: unknown, b: unknown): boolean; }
export class CredentialResolver { constructor(options?: Record<string, unknown>); resolve(provider: string, context?: PaymentContextInput): Promise<Record<string, unknown>>; }
export class PaymentValidator { constructor(options?: Record<string, unknown>); validate(operation: string, data: unknown, options?: Record<string, unknown>): { value: Record<string, unknown>; issues: Array<Record<string, unknown>> }; }
export class RetryPolicy { constructor(options?: Record<string, unknown>); execute<T>(callback: (context: { attempt: number; maxAttempts: number }) => T | Promise<T>, context?: Record<string, unknown>): Promise<{ value: T; attempts: number }>; }
export class CircuitBreaker { constructor(options?: Record<string, unknown>); execute<T>(callback: () => T | Promise<T>, context?: Record<string, unknown>): Promise<T>; snapshot(): Record<string, unknown>; }
export class CircuitBreakerRegistry { constructor(options?: Record<string, unknown>); get(key: string): CircuitBreaker; snapshot(): Record<string, unknown>; }
export class Bulkhead { constructor(options?: Record<string, unknown>); run<T>(callback: () => T | Promise<T>, options?: Record<string, unknown>): Promise<T>; close(options?: Record<string, unknown>): Promise<void>; snapshot(): Record<string, unknown>; }
export class FailureClassifier { classify(error: unknown, context?: Record<string, unknown>): Record<string, unknown>; }
export class IdempotencyManager { constructor(store: object, options?: Record<string, unknown>); execute<T>(request: Record<string, unknown>, callback: () => T | Promise<T>): Promise<T>; }
export class PaymentReportService { constructor(options?: Record<string, unknown>); summary(options?: Record<string, unknown>): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; }
export class ReconciliationService { constructor(options?: Record<string, unknown>); reconcile(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class ExchangeRateManager { constructor(options?: Record<string, unknown>); quote(from: string, to: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; convert(money: Money, to: string, options?: Record<string, unknown>): Promise<Money>; }
export class StaticExchangeRateProvider { constructor(rates?: Record<string, number>); getRate(from: string, to: string): Promise<number>; }
export class StripeWebhookVerifier { constructor(options?: Record<string, unknown>); verify(rawBody: Uint8Array | string, headers?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>> | Record<string, unknown>; }
export class WebhookOrderingGuard { constructor(options?: Record<string, unknown>); accept(event: Record<string, unknown>, context?: Record<string, unknown>): boolean | Promise<boolean>; }
export class WebhookProcessor { constructor(options?: Record<string, unknown>); ingest(provider: string, rawBody: Uint8Array | string, headers?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>; process(provider: string, eventId: string, tenantId?: string | null): Promise<Record<string, unknown>>; replay(provider: string, eventId: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; }
export class PaymentWebhookController { constructor(processor: WebhookProcessor, options?: Record<string, unknown>); handle(req: object, res: object): Promise<unknown>; }
export function readRawBody(req: object, maxBytes?: number): Promise<Uint8Array>;

export class StripeProvider extends PaymentProvider { static capabilities: readonly string[]; constructor(config?: Record<string, unknown>, options?: Record<string, unknown>); }
export class FakePaymentProvider extends PaymentProvider { static capabilities: readonly string[]; constructor(options?: Record<string, unknown>); enqueue(outcome: unknown): this; count(operation?: string): number; reset(): this; }
export const STRIPE_CAPABILITIES: readonly string[];
export const FAKE_PAYMENT_CAPABILITIES: readonly string[];

export class MemoryIdempotencyStore { constructor(options?: Record<string, unknown>); }
export class MemoryPaymentStore { constructor(options?: Record<string, unknown>); }
export class MemoryPaymentAttemptStore { constructor(options?: Record<string, unknown>); }
export class MemoryLedgerStore { constructor(options?: Record<string, unknown>); }
export class MemoryWebhookInboxStore { constructor(options?: Record<string, unknown>); }
export class MemoryOutboxStore { constructor(options?: Record<string, unknown>); }
export class RawMongoPaymentStore { constructor(database: object, options?: Record<string, unknown>); }
export class RawMongoPaymentAttemptStore { constructor(database: object, options?: Record<string, unknown>); }
export class RawMongoLedgerStore { constructor(database: object, options?: Record<string, unknown>); }
export class RawMongoWebhookInboxStore { constructor(database: object, options?: Record<string, unknown>); }
export class RawMongoOutboxStore { constructor(database: object, options?: Record<string, unknown>); }
export class RawMongoIdempotencyStore { constructor(database: object, options?: Record<string, unknown>); }
export class RedisIdempotencyStore { constructor(client: object, options?: Record<string, unknown>); }
export class BoundedCache { constructor(options?: Record<string, unknown>); get<T = unknown>(key: string): T | null; set<T = unknown>(key: string, value: T, ttlMs?: number): T; delete(key: string): boolean; clear(): void; snapshot(): Record<string, unknown>; }
export class MemoryPaymentCache extends BoundedCache {}
export class Clock { now(): number; iso(): string; sleep(ms: number, signal?: AbortSignal): Promise<void>; }
export class IdGenerator { constructor(options?: Record<string, unknown>); generate(prefix?: string): string; correlation(prefix?: string): string; }

export class PaymentServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: object);
  register(): void;
  boot(): Promise<Record<string, unknown>>;
  terminate(): Promise<void>;
}

export class PaymentError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  ambiguous: boolean;
  provider: string | null;
  operation: string | null;
  details: Record<string, unknown> | null;
  toJSON(): Record<string, unknown>;
}
export class PaymentConfigurationError extends PaymentError {}
export class PaymentValidationError extends PaymentError { issues: Array<Record<string, unknown>>; }
export class PaymentPersistenceError extends PaymentError {}
export class PaymentSecurityError extends PaymentError {}
export class ProviderError extends PaymentError {}
export class ProviderUnavailableError extends ProviderError {}
export class ProviderTimeoutError extends ProviderError {}
export class ProviderRateLimitError extends ProviderError {}
export class ProviderCapabilityError extends ProviderError {}
export class IdempotencyRequiredError extends PaymentError {}
export class IdempotencyConflictError extends PaymentError {}
export class IdempotencyInProgressError extends PaymentError {}
export class IdempotencyWaitTimeoutError extends PaymentError {}
export class WebhookSignatureError extends PaymentError {}
export class WebhookReplayError extends PaymentError {}
export class QueueOverloadedError extends PaymentError {}
export class QueueTimeoutError extends PaymentError {}
export class CircuitOpenError extends PaymentError {}
export class PaymentStateConflictError extends PaymentError {}
export class PaymentAbortError extends PaymentError {}

export const PAYMENT_COMPATIBILITY_PROFILES: Readonly<Record<PaymentProfileName, Readonly<Record<string, unknown>>>>;
export function resolvePaymentCompatibilityProfile(profile?: PaymentProfileName | Record<string, unknown>, overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export function paymentDefaults(env?: Record<string, string | undefined>): PaymentConfigurationInput;
export const PaymentStatus: Readonly<Record<string, string>>;
export function assertPaymentTransition(from: string, to: string): string;
export function canonicalPaymentOperation(operation: string): string;
export function canonicalOperation(operation: string): string;
export function operationDescriptor(operation: string): Record<string, unknown> | null;
export function knownOperations(): string[];
export const PAYMENT_OPERATION_DEFINITIONS: Readonly<Record<string, Record<string, unknown>>>;
export const PAYMENT_OPERATION_ALIASES: Readonly<Record<string, string>>;
export class OperationExecutor { constructor(options?: Record<string, unknown>); execute(input?: Record<string, unknown>): Promise<PaymentResult>; }

export default PaymentManager;
