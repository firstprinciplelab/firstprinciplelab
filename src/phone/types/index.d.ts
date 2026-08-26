export type PhoneProfileName = 'v1' | 'strict' | 'production';
export type DeliveryStatus = 'unknown' | 'queued' | 'sending' | 'accepted' | 'sent' | 'delivered' | 'failed' | 'ambiguous' | 'cancelled';
export type MessageEncoding = 'GSM-7' | 'UCS-2' | 'gsm7' | 'ucs2' | string;

export interface CompatibilityProfile {
  readonly name: PhoneProfileName | string;
  readonly hookErrorPolicy: 'isolate' | 'propagate';
  readonly strictPhoneNumbers?: boolean;
  readonly strictValidation?: boolean;
  readonly scheduleMode?: 'wait' | 'queue';
  readonly durableScheduling?: boolean;
  readonly durableSchedulingRequired?: boolean;
  readonly retryAmbiguous?: boolean;
  readonly fallbackAfterAmbiguous?: boolean;
  readonly failOnUnsupportedCapability?: boolean;
  readonly [key: string]: unknown;
}

export interface ProviderConfiguration {
  enabled?: boolean;
  fromNumber?: string;
  timeoutMs?: number;
  [key: string]: unknown;
}

export interface PhoneOptions {
  profile?: PhoneProfileName | CompatibilityProfile;
  compatibility?: Record<string, unknown>;
  defaultProvider: string;
  fallbackProviders?: string[];
  providers: Record<string, ProviderConfiguration>;
  customProviders?: Record<string, ProviderDefinition>;
  retryOptions?: {
    attempts?: number;
    delay?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    factor?: number;
    jitter?: number;
    retryAmbiguous?: boolean;
  };
  rateLimit?: Record<string, unknown>;
  transport?: Record<string, unknown>;
  circuitBreaker?: Record<string, unknown>;
  bulkhead?: Record<string, unknown>;
  queue?: Record<string, unknown>;
  outbox?: Record<string, unknown>;
  inbound?: Record<string, unknown>;
  receipts?: Record<string, unknown>;
  idempotency?: Record<string, unknown>;
  security?: Record<string, unknown>;
  webhooks?: Record<string, unknown>;
  verification?: Record<string, unknown>;
  observability?: Record<string, unknown>;
  metrics?: unknown;
  logging?: Record<string, unknown>;
  audit?: Record<string, unknown>;
  limits?: Record<string, unknown>;
  routing?: Record<string, unknown>;
  policies?: Record<string, unknown>;
  alertCallback?: (error: Error, message?: PhoneMessage) => unknown | Promise<unknown>;
  metricsUpdateCallback?: (metrics: LegacyPhoneMetrics, context?: unknown) => unknown | Promise<unknown>;
  onSuccess?: (result: MessageResult, message: PhoneMessage) => unknown | Promise<unknown>;
  onFailure?: (error: Error, message: PhoneMessage) => unknown | Promise<unknown>;
  logger?: PhoneLoggerLike;
  metricsCollector?: unknown;
  events?: unknown;
  externalEvents?: unknown;
  transportInstance?: HttpTransport;
  queueStore?: QueueStoreContract;
  rateLimitStore?: unknown;
  idempotencyStore?: unknown;
  receiptStore?: unknown;
  inboundStore?: unknown;
  keywordRouter?: KeywordRouter;
  outboxStore?: unknown;
  verificationRepository?: unknown;
  verificationStore?: unknown;
  suppressionStore?: unknown;
  [key: string]: unknown;
}

export interface PhoneLoggerLike {
  log?(message: string, context?: unknown): unknown;
  info?(message: string, context?: unknown): unknown;
  warn?(message: string, context?: unknown): unknown;
  error?(message: string, context?: unknown): unknown;
  debug?(message: string, context?: unknown): unknown;
  child?(context: Record<string, unknown>): PhoneLoggerLike;
}

export interface PhoneMessageInput {
  id?: string;
  to: string | string[];
  from?: string;
  message?: string;
  text?: string;
  body?: string;
  mediaUrls?: string[];
  media?: string[];
  provider?: string;
  fallbackProviders?: string[];
  isUnicode?: boolean;
  scheduleTime?: number | string | Date;
  scheduleAt?: number | string | Date;
  availableAt?: number | string | Date;
  expiresAt?: number | string | Date;
  validUntil?: number | string | Date;
  priority?: number;
  idempotencyKey?: string;
  clientReference?: string;
  tenantId?: string | number;
  userId?: string | number;
  locale?: string;
  template?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  providerOptions?: Record<string, unknown>;
  callbackUrl?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  allowAmbiguousRetry?: boolean;
  bypassSuppression?: boolean;
  bypassQuietHours?: boolean;
  createdAt?: number;
  [key: string]: unknown;
}

export interface EncodingResult {
  encoding: MessageEncoding;
  unicode: boolean;
  segments: number;
  characters?: number;
  units?: number;
  perSegment?: number;
  remaining?: number;
}

export class PhoneMessage {
  constructor(input: PhoneMessageInput, options?: Record<string, unknown>);
  readonly id: string;
  readonly to: string | readonly string[];
  readonly from: string | null;
  readonly text: string;
  readonly body?: string;
  readonly mediaUrls: readonly string[];
  readonly encoding: EncodingResult | MessageEncoding;
  readonly provider: string | null;
  readonly fallbackProviders: readonly string[] | null;
  readonly scheduleTime?: number | null;
  readonly scheduleAt?: number | null;
  readonly expiresAt: number | null;
  readonly priority: number;
  readonly idempotencyKey: string | null;
  readonly clientReference: string | null;
  readonly tenantId: string | null;
  readonly userId: string | null;
  readonly locale: string | null;
  readonly template: string | null;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly providerOptions: Readonly<Record<string, unknown>>;
  readonly callbackUrl: string | null;
  readonly signal: AbortSignal | null;
  readonly timeoutMs: number | null;
  readonly allowAmbiguousRetry: boolean;
  readonly bypassSuppression: boolean;
  readonly bypassQuietHours: boolean;
  readonly isMms: boolean;
  readonly isUnicode: boolean;
  toJSON(): PhoneMessageInput & Record<string, unknown>;
}

export interface ProviderAttempt {
  provider: string;
  attempt: number;
  ok?: boolean;
  success?: boolean;
  durationMs: number;
  classification?: string;
  retryable?: boolean;
  ambiguous?: boolean;
  error?: Record<string, unknown>;
}

export class MessageResult<Raw = unknown> {
  constructor(data?: Partial<MessageResult<Raw>> & Record<string, unknown>);
  readonly ok: boolean;
  readonly status: DeliveryStatus | string;
  readonly messageId: string | null;
  readonly provider: string | null;
  readonly providerMessageId: string | null;
  readonly to: string | readonly string[] | null;
  readonly from: string | null;
  readonly acceptedAt: number | null;
  readonly durationMs: number;
  readonly attempts: readonly ProviderAttempt[];
  readonly segments: number;
  readonly encoding: MessageEncoding | null;
  readonly cost: unknown;
  readonly raw: Raw;
  readonly metadata: unknown;
  readonly queued: boolean;
  readonly jobId: string | null;
  readonly scheduledAt: number | null;
  with?(values: Record<string, unknown>): MessageResult<Raw>;
  toJSON(options?: { includeRaw?: boolean }): Record<string, unknown> & { raw?: Raw };
}

export interface ProviderSendContext {
  attempt?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  idempotencyKey?: string | null;
  [key: string]: unknown;
}

export interface ProviderContract<Raw = unknown> {
  name: string;
  capabilities?(): Set<string> | string[];
  supports?(capability: string): boolean;
  validateConfig?(config?: ProviderConfiguration): boolean | void;
  send(message: PhoneMessage, context?: ProviderSendContext): Promise<MessageResult<Raw> | Record<string, unknown>>;
  sendSMS?(to: string, message: string, options?: Record<string, unknown>): Promise<Raw>;
  parseWebhook?(payload: unknown, options?: Record<string, unknown>): unknown | Promise<unknown>;
  verifyWebhook?(request: unknown, config?: Record<string, unknown>): boolean | Promise<boolean>;
  health?(options?: Record<string, unknown>): unknown | Promise<unknown>;
  close?(): unknown | Promise<unknown>;
}

export type ProviderConstructor = new (config?: ProviderConfiguration, context?: Record<string, unknown>) => ProviderContract;
export type ProviderDefinition = ProviderContract | ProviderConstructor;

export class BaseProvider implements ProviderContract {
  static providerName?: string;
  static capabilities?: readonly string[];
  constructor(config?: ProviderConfiguration, context?: Record<string, unknown>);
  name: string;
  config: ProviderConfiguration;
  capabilities(): Set<string>;
  supports(capability: string): boolean;
  send(message: PhoneMessage, context?: ProviderSendContext): Promise<MessageResult>;
  health(options?: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}

export class LegacyProviderAdapter implements ProviderContract {
  constructor(name: string, provider: ProviderContract, options?: Record<string, unknown>);
  name: string;
  send(message: PhoneMessage, context?: ProviderSendContext): Promise<MessageResult>;
  capabilities(): Set<string>;
  supports(capability: string): boolean;
}

export class ProviderRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, provider: ProviderDefinition, options?: { replace?: boolean; aliases?: string[]; capabilities?: Iterable<string> }): this;
  register(provider: ProviderDefinition, options?: { name?: string; replace?: boolean; aliases?: string[] }): this;
  alias(alias: string, target: string): this;
  resolveName(name: string): string;
  has(name: string): boolean;
  names(): string[];
  get(name: string): ProviderContract;
  set?(name: string, provider: ProviderContract): this;
  create(name: string, config?: ProviderConfiguration, context?: Record<string, unknown>): ProviderContract;
  close?(): Promise<void>;
}

export class TwilioProvider extends BaseProvider {}
export class VonageProvider extends BaseProvider {}
export class BandwidthProvider extends BaseProvider {}
/** @deprecated Use BandwidthProvider. Retained for backward compatibility. */
export { BandwidthProvider as BandwithProvider };
export class PlivoProvider extends BaseProvider {}
export class InfobipProvider extends BaseProvider {}
export class TelnyxProvider extends BaseProvider {}
export class MessageBirdProvider extends BaseProvider {}
export class LogProvider extends BaseProvider {}
export class NullProvider extends BaseProvider {}

export interface LegacyPhoneMetrics {
  totalSends: number;
  totalSuccesses: number;
  totalFailures: number;
  totalResponseTime: number;
  totalCompleted?: number;
  providerAttempts?: number;
  retries?: number;
  fallbacks?: number;
  ambiguous?: number;
  queued?: number;
  delivered?: number;
  receipts?: number;
  webhookFailures?: number;
  idempotencyHits?: number;
  suppressed?: number;
  rateLimitWaits?: number;
  hookFailures?: number;
  averageResponseTime: number;
  providers?: Record<string, Record<string, number>>;
  [key: string]: unknown;
}

export class MetricsCollector {
  constructor(options?: Record<string, unknown>);
  getMetrics(): LegacyPhoneMetrics;
  snapshot(): LegacyPhoneMetrics & Record<string, unknown>;
  prometheus(): string;
}
export class PhoneMetrics extends MetricsCollector {}

export class MessageBuilder {
  constructor(manager: PhoneManager, seed?: PhoneMessageInput);
  clone(): MessageBuilder;
  to(value: string | string[]): this;
  from(value: string): this;
  text(value: string): this;
  body(value: string): this;
  media(...values: Array<string | string[]>): this;
  via(provider: string): this;
  fallback(...providers: Array<string | string[]>): this;
  unicode(value?: boolean): this;
  callback(url: string): this;
  reference(value: string): this;
  idempotent(value: string): this;
  idempotencyKey(value: string): this;
  tenant(value: string | number): this;
  user(value: string | number): this;
  locale(value: string): this;
  template(value: string): this;
  priority(value: number): this;
  tag(...values: Array<string | string[]>): this;
  meta(value: Record<string, unknown>): this;
  providerOptions(value: Record<string, unknown>): this;
  later(value: number | string | Date): this;
  scheduleAt(value: number | string | Date): this;
  expiresAt(value: number | string | Date): this;
  timeout(value: number): this;
  signal(value: AbortSignal): this;
  allowAmbiguousRetry(value?: boolean): this;
  bypassSuppression(value?: boolean): this;
  bypassQuietHours(value?: boolean): this;
  send<Raw = unknown>(): Promise<Raw>;
  sendDetailed<Raw = unknown>(): Promise<MessageResult<Raw>>;
  queue(): Promise<MessageResult>;
}

export interface SendManyResult<Raw = unknown> {
  ok: boolean;
  result?: MessageResult<Raw>;
  error?: Error;
}

export class PhoneManager {
  constructor(options: PhoneOptions);
  readonly config: Record<string, unknown>;
  readonly profile: CompatibilityProfile;
  readonly registry: ProviderRegistry;
  readonly metrics: MetricsCollector | PhoneMetrics;
  readonly queue: PhoneQueue | ((input: PhoneMessageInput, options?: Record<string, unknown>) => Promise<MessageResult>);
  readonly queueManager?: PhoneQueue;
  readonly receipts: ReceiptProcessor;
  readonly inbound: InboundProcessor;
  readonly outbox: PhoneOutbox;
  readonly verification: VerificationManager;
  readonly policy?: DeliveryPolicy;
  readonly closed: boolean;
  createMessage(input: PhoneMessageInput): PhoneMessage;
  to(recipient: string | string[]): MessageBuilder;
  message(input?: PhoneMessageInput): MessageBuilder;
  send<Raw = unknown>(input: PhoneMessageInput, context?: Record<string, unknown>): Promise<MessageResult<Raw> | MessageResult<Raw>[]>;
  sendLegacy<Raw = unknown>(input: PhoneMessageInput, context?: Record<string, unknown>): Promise<Raw | Raw[]>;
  sendMany<Raw = unknown>(messages: PhoneMessageInput[] | PhoneMessageInput, options?: Record<string, unknown>): Promise<Array<SendManyResult<Raw>> | MessageResult<Raw>[]>;
  queueMessage?(input: PhoneMessageInput, options?: Record<string, unknown>): Promise<MessageResult>;
  provider(name: string): ProviderContract | null;
  providerNames(): string[];
  registerProvider?(name: string, definition: ProviderDefinition, options?: Record<string, unknown>): this;
  registerDeliveryReceiptHandler(callback: DeliveryReceiptHandler): this;
  processReceipt(provider: string, payload: unknown, options?: Record<string, unknown>): Promise<ReceiptProcessingResult>;
  processWebhook(provider: string, request: unknown, config?: Record<string, unknown>): Promise<ReceiptProcessingResult>;
  processInboundWebhook(provider: string, request: unknown, options?: Record<string, unknown>): Promise<InboundProcessingResult>;
  processInbound(provider: string, request: unknown, options?: Record<string, unknown>): Promise<InboundProcessingResult>;
  recordOutbox(input: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<OutboxRecord>;
  outboxMessage(input: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<OutboxRecord>;
  flushOutbox(options?: Record<string, unknown>): Promise<OutboxFlushResult[]>;
  metricsSnapshot(): Record<string, unknown>;
  prometheus(): string;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  healthCheck?(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(): Promise<Record<string, unknown>>;
  startWorker(): PhoneWorker;
  stopWorker(): Promise<void>;
  close(options?: Record<string, unknown>): Promise<void>;
}

export type DeliveryReceiptHandler = (payload: unknown, receipt?: NormalizedReceipt, transition?: ReceiptTransition) => unknown | Promise<unknown>;

export default class Phone {
  constructor(options: PhoneOptions | PhoneManager);
  static fake(options?: PhoneFakeOptions): PhoneFake;
  readonly manager: PhoneManager;
  readonly defaultProvider: string;
  readonly fallbackChain: string[];
  readonly providers: Record<string, ProviderContract>;
  readonly retryOptions: Record<string, unknown>;
  to(recipient: string | string[]): MessageBuilder;
  message(input?: PhoneMessageInput): MessageBuilder;
  provider(name: string): ProviderContract | null;
  registerProvider?(name: string, definition: ProviderDefinition, options?: Record<string, unknown>): this;
  sendSMS<Raw = unknown>(params: PhoneMessageInput): Promise<Raw | Raw[]>;
  sendDetailed<Raw = unknown>(params: PhoneMessageInput): Promise<MessageResult<Raw> | MessageResult<Raw>[]>;
  send<Raw = unknown>(params: PhoneMessageInput): Promise<MessageResult<Raw> | MessageResult<Raw>[]>;
  sendMany<Raw = unknown>(messages: PhoneMessageInput[] | PhoneMessageInput, options?: Record<string, unknown>): Promise<Array<SendManyResult<Raw>> | MessageResult<Raw>[]>;
  queue(params: PhoneMessageInput, options?: Record<string, unknown>): Promise<MessageResult>;
  registerDeliveryReceiptHandler(callback: DeliveryReceiptHandler): this;
  processDeliveryReceipt(receiptData: unknown, provider?: string): Promise<ReceiptProcessingResult>;
  processVerifiedReceipt(provider: string, payload: unknown, options?: Record<string, unknown>): Promise<ReceiptProcessingResult>;
  processWebhook(provider: string, request: unknown, config?: Record<string, unknown>): Promise<ReceiptProcessingResult>;
  processInboundWebhook(provider: string, request: unknown, options?: Record<string, unknown>): Promise<InboundProcessingResult>;
  processInbound(provider: string, request: unknown, options?: Record<string, unknown>): Promise<InboundProcessingResult>;
  recordOutbox(input: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<OutboxRecord>;
  outboxMessage(input: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<OutboxRecord>;
  flushOutbox(options?: Record<string, unknown>): Promise<OutboxFlushResult[]>;
  sendRegistrationSMS<Raw = unknown>(to: string, verificationCode: string | number, extraOptions?: Partial<PhoneMessageInput>): Promise<Raw>;
  sendVerificationSMS<Raw = unknown>(to: string, verificationCode: string | number, extraOptions?: Partial<PhoneMessageInput>): Promise<Raw>;
  sendPasswordResetSMS<Raw = unknown>(to: string, resetCode: string | number, extraOptions?: Partial<PhoneMessageInput>): Promise<Raw>;
  sendNotificationSMS<Raw = unknown>(to: string, notificationText: string, extraOptions?: Partial<PhoneMessageInput>): Promise<Raw>;
  sendInvoiceSMS<Raw = unknown>(to: string, invoiceDetails: string, extraOptions?: Partial<PhoneMessageInput>): Promise<Raw>;
  verification(): VerificationManager;
  suppress(recipient: string, metadata?: Record<string, unknown>): unknown | Promise<unknown>;
  unsuppress(recipient: string, options?: Record<string, unknown>): unknown | Promise<unknown>;
  metrics(): LegacyPhoneMetrics;
  metricsSnapshot?(): Record<string, unknown>;
  prometheus(): string;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(): Promise<Record<string, unknown>>;
  startWorker(): PhoneWorker;
  stopWorker(): Promise<void>;
  close(options?: Record<string, unknown>): Promise<void>;
  _sendSMS<Raw = unknown>(params: PhoneMessageInput): Promise<Raw>;
  _attemptSend<Raw = unknown>(params: PhoneMessageInput): Promise<Raw>;
}

export { Phone };
export function createPhone(options: PhoneOptions): Phone;

export interface QueueJob<T = PhoneMessageInput> {
  id: string;
  streamId?: string;
  payload?: T;
  message?: T;
  status: string;
  priority: number;
  availableAt?: number;
  available_at?: Date;
  attempts: number;
  maxAttempts?: number;
  max_attempts?: number;
  leaseUntil?: number;
  lease_until?: Date | null;
  leaseOwner?: string | null;
  lease_owner?: string | null;
  [key: string]: unknown;
}

export interface QueueStoreContract {
  enqueue(payload: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<QueueJob>;
  claim?(options?: Record<string, unknown>): Promise<QueueJob[]>;
  reserve?(options?: Record<string, unknown>): Promise<QueueJob[]>;
  ack(id: string, ownerOrResult?: unknown): Promise<boolean | number>;
  fail(idOrJob: string | QueueJob, error: unknown, options?: Record<string, unknown>): Promise<unknown>;
  heartbeat?(id: string, owner: string, leaseMs?: number): Promise<boolean>;
  close?(): Promise<void>;
  snapshot?(): Record<string, unknown>;
}

export class MemoryQueueStore implements QueueStoreContract {
  constructor(options?: Record<string, unknown>);
  enqueue(payload: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<QueueJob>;
  claim(options?: Record<string, unknown>): Promise<QueueJob[]>;
  reserve?(options?: Record<string, unknown>): Promise<QueueJob[]>;
  ack(id: string, owner?: string | null): Promise<boolean>;
  fail(id: string, error: unknown, options?: Record<string, unknown>): Promise<unknown>;
  failed(): Promise<QueueJob[]>;
  retryFailed(id: string, options?: Record<string, unknown>): Promise<QueueJob | null>;
  size(): Promise<number>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class RedisStreamQueueStore implements QueueStoreContract {
  constructor(client: unknown, options?: Record<string, unknown>);
  ensureGroup(): Promise<boolean>;
  enqueue(payload: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<QueueJob>;
  claim(options?: Record<string, unknown>): Promise<QueueJob[]>;
  reserve?(options?: Record<string, unknown>): Promise<QueueJob[]>;
  ack(id: string): Promise<boolean | number>;
  fail(idOrJob: string | QueueJob, error: unknown, options?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class RawMongoQueueStore implements QueueStoreContract {
  constructor(collection: unknown, options?: Record<string, unknown>);
  enqueue(payload: PhoneMessageInput | PhoneMessage, options?: Record<string, unknown>): Promise<QueueJob>;
  claim(options?: Record<string, unknown>): Promise<QueueJob[]>;
  reserve?(options?: Record<string, unknown>): Promise<QueueJob[]>;
  ack(id: string, owner?: string | null): Promise<boolean>;
  fail(id: string, error: unknown, options?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class PhoneQueue {
  constructor(store: QueueStoreContract, dependencies?: Record<string, unknown>);
  enqueue(message: PhoneMessage, options?: Record<string, unknown>): Promise<MessageResult>;
  failed(): Promise<QueueJob[]>;
  retryFailed(id: string, options?: Record<string, unknown>): Promise<QueueJob | null>;
  size(): Promise<number>;
  snapshot(): Record<string, unknown> | null;
  close(): Promise<void>;
}
export class PhoneWorker {
  constructor(store: QueueStoreContract, handler: (payload: PhoneMessageInput, context: Record<string, unknown>) => Promise<unknown>, options?: Record<string, unknown>);
  constructor(options: Record<string, unknown>);
  running: boolean;
  start(): this | Promise<this>;
  runOnce(options?: Record<string, unknown>): Promise<number>;
  stop(options?: Record<string, unknown>): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export interface NormalizedReceipt {
  eventId: string | null;
  providerMessageId: string | null;
  messageId?: string | null;
  provider: string;
  status: string;
  errorCode?: string | null;
  raw?: unknown;
  [key: string]: unknown;
}
export interface ReceiptTransition {
  applied: boolean;
  reason?: string;
  state?: Record<string, unknown>;
  current?: Record<string, unknown> | null;
  incoming?: NormalizedReceipt;
}
export interface ReceiptProcessingResult {
  duplicate: boolean;
  receipt: NormalizedReceipt;
  transition?: ReceiptTransition;
}
export class MemoryReceiptStore {
  constructor(options?: Record<string, unknown>);
  hasEvent(id: string): Promise<boolean>;
  markEvent(id: string, ttlMs?: number): Promise<void>;
  getState(provider: string, providerMessageId: string): Promise<Record<string, unknown> | null>;
  setState(provider: string, providerMessageId: string, state: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class ReceiptStateMachine {
  apply(current: Record<string, unknown> | null, incoming: NormalizedReceipt): ReceiptTransition;
}
export class ReceiptProcessor {
  constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>);
  registerHandler(callback: DeliveryReceiptHandler): this;
  process(providerName: string, payload: unknown, options?: Record<string, unknown>): Promise<ReceiptProcessingResult>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class VerificationManager {
  constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>);
  create(options: Record<string, unknown> & { to?: string; recipient?: string }): Promise<{ id: string; code?: string; to?: string; recipient?: string; purpose: string; expiresAt: number | Date; result?: unknown }>;
  send?(options: Record<string, unknown> & { to: string }): Promise<{ id: string; to: string; purpose: string; expiresAt: number }>;
  verify(id: string, code: string | number, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  verify(options: { id: string; code: string | number; [key: string]: unknown }): Promise<Record<string, unknown>>;
  canResend?(id: string): Promise<boolean>;
  cancel?(id: string): Promise<boolean>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class MemoryVerificationStore {
  constructor(options?: Record<string, unknown>);
  get(id: string): Promise<Record<string, unknown> | null>;
  set(id: string, record: Record<string, unknown>): Promise<void>;
  delete(id: string): Promise<boolean>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class MemoryVerificationRepository {
  constructor(options?: Record<string, unknown>);
  get(id: string): Promise<Record<string, unknown> | null>;
  set(id: string, record: Record<string, unknown>): Promise<void>;
  delete(id: string): Promise<boolean>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class HttpTransport {
  constructor(options?: Record<string, unknown>);
  request(input: {
    url?: string | URL;
    protocol?: string;
    hostname?: string;
    host?: string;
    port?: number;
    path?: string;
    method?: string;
    headers?: Record<string, string | number>;
    auth?: string;
    body?: string | Uint8Array;
    signal?: AbortSignal;
    timeoutMs?: number;
    connectTimeoutMs?: number;
    maxResponseBytes?: number;
    [key: string]: unknown;
  }): Promise<{
    statusCode: number;
    headers: Record<string, unknown>;
    body: Uint8Array;
    text: string;
    json: unknown;
    durationMs: number;
    requestId: string | null;
    url: string;
  }>;
  close(): Promise<void>;
}

export class RateLimiter { constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>); schedule?(context?: Record<string, unknown>): Promise<void>; acquire?(scope?: Record<string, unknown>, options?: Record<string, unknown>): Promise<void>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class MemoryRateLimitStore {}
export class RedisRateLimitStore { constructor(client: unknown, options?: Record<string, unknown>); snapshot?(): Record<string, unknown>; close?(): Promise<void>; }
export class ErrorClassifier { classify(error: unknown, context?: Record<string, unknown>): { classification?: string; retryable: boolean; ambiguous: boolean; status?: number | null; retryAfterMs?: number | null; [key: string]: unknown }; }
export class RetryPolicy { constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>); execute<T>(fn: (context: { attempt: number; signal?: AbortSignal }) => Promise<T>, context?: Record<string, unknown>): Promise<{ value: T; history: ProviderAttempt[] }>; wait?(attempt: number, error: Error, context?: Record<string, unknown>): Promise<number>; }
export class CircuitBreaker { constructor(nameOrOptions?: string | Record<string, unknown>, options?: Record<string, unknown>); snapshot(): Record<string, unknown>; }
export class Bulkhead { constructor(nameOrOptions?: string | Record<string, unknown>, options?: Record<string, unknown>); run<T>(...args: unknown[]): Promise<T>; snapshot(): Record<string, unknown>; close?(): void; }
export interface IdempotencyRecord<T = unknown> {
  state: 'pending' | 'fulfilled';
  owner?: string | null;
  value?: T;
  startedAt?: number | null;
  completedAt?: number | null;
  expiresAt: number;
}
export interface IdempotencyStoreContract {
  get<T = unknown>(key: string): Promise<T | IdempotencyRecord<T> | null>;
  inspect?(key: string): Promise<IdempotencyRecord | null>;
  set<T = unknown>(key: string, value: T | IdempotencyRecord<T>, ttlMs?: number): Promise<T | IdempotencyRecord<T>>;
  begin?(key: string, owner: string, leaseMs?: number): Promise<{ acquired: boolean; record: IdempotencyRecord | null }>;
  complete?<T = unknown>(key: string, owner: string, value: T, ttlMs?: number): Promise<boolean>;
  extend?(key: string, owner: string, leaseMs?: number): Promise<boolean>;
  release?(key: string, owner: string): Promise<boolean>;
  delete?(key: string): Promise<boolean>;
  snapshot?(): Record<string, unknown>;
  close?(): Promise<void>;
}
export class IdempotencyManager { constructor(options?: Record<string, unknown>, dependencies?: { store?: IdempotencyStoreContract; metrics?: unknown }); execute<T>(key: string | null, fn: () => Promise<T>, options?: { signal?: AbortSignal; maxWaitMs?: number }): Promise<T>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class MemoryIdempotencyStore implements IdempotencyStoreContract { constructor(options?: Record<string, unknown>); get<T = unknown>(key: string): Promise<T | IdempotencyRecord<T> | null>; inspect(key: string): Promise<IdempotencyRecord | null>; set<T = unknown>(key: string, value: T | IdempotencyRecord<T>, ttlMs?: number): Promise<T | IdempotencyRecord<T>>; begin(key: string, owner: string, leaseMs?: number): Promise<{ acquired: boolean; record: IdempotencyRecord | null }>; complete<T = unknown>(key: string, owner: string, value: T, ttlMs?: number): Promise<boolean>; extend(key: string, owner: string, leaseMs?: number): Promise<boolean>; release(key: string, owner: string): Promise<boolean>; delete(key: string): Promise<boolean>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class RedisIdempotencyStore implements IdempotencyStoreContract { constructor(client: unknown, options?: Record<string, unknown>); get<T = unknown>(key: string): Promise<T | IdempotencyRecord<T> | null>; inspect<T = unknown>(key: string): Promise<IdempotencyRecord<T> | null>; set<T = unknown>(key: string, value: T | IdempotencyRecord<T>, ttlMs?: number): Promise<T | IdempotencyRecord<T>>; begin(key: string, owner: string, leaseMs?: number): Promise<{ acquired: boolean; record: IdempotencyRecord | null }>; complete<T = unknown>(key: string, owner: string, value: T, ttlMs?: number): Promise<boolean>; extend(key: string, owner: string, leaseMs?: number): Promise<boolean>; release(key: string, owner: string): Promise<boolean>; delete(key: string): Promise<boolean>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class RawMongoIdempotencyStore implements IdempotencyStoreContract { constructor(collection: unknown, options?: Record<string, unknown>); get<T = unknown>(key: string): Promise<T | IdempotencyRecord<T> | null>; inspect<T = unknown>(key: string): Promise<IdempotencyRecord<T> | null>; set<T = unknown>(key: string, value: T | IdempotencyRecord<T>, ttlMs?: number): Promise<T | IdempotencyRecord<T>>; begin(key: string, owner: string, leaseMs?: number): Promise<{ acquired: boolean; record: IdempotencyRecord | null }>; complete<T = unknown>(key: string, owner: string, value: T, ttlMs?: number): Promise<boolean>; extend(key: string, owner: string, leaseMs?: number): Promise<boolean>; release(key: string, owner: string): Promise<boolean>; delete(key: string): Promise<boolean>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class ProviderRouter {}
export class DeliveryPipeline {}
export class DeliveryPolicy { constructor(options?: Record<string, unknown>); evaluate(message: PhoneMessage, context?: Record<string, unknown>): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close?(): Promise<void>; }

export class SuppressionManager { constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>); suppress(recipient: string, metadata?: Record<string, unknown>): Promise<unknown>; release(recipient: string, options?: Record<string, unknown>): Promise<unknown>; check(recipient: string, options?: Record<string, unknown>): Promise<unknown>; close(): Promise<void>; }
export class MemorySuppressionStore {}
export class QuietHoursPolicy { constructor(options?: Record<string, unknown>); evaluate(message: PhoneMessage): Record<string, unknown>; }
export class SignatureVerifier { verify(provider: string, request: unknown, config?: Record<string, unknown>, providerInstance?: ProviderContract | null): boolean | Promise<boolean>; verifyHmac(request: unknown, config?: Record<string, unknown>): boolean; verifyTwilio(request: unknown, authToken: string): boolean; }
export class ReplayGuard { constructor(options?: Record<string, unknown>); assert(id: string | null, timestamp?: number): boolean; }
export class WebhookProcessor { constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>); process(providerName: string, request?: unknown, providerConfig?: Record<string, unknown>): Promise<ReceiptProcessingResult>; }
export interface InboundMessageInput {
  id?: string;
  provider?: string;
  providerMessageId?: string | null;
  from?: string | null;
  to?: string | null;
  body?: string;
  text?: string;
  mediaUrls?: string[];
  receivedAt?: number | string | Date;
  tenantId?: string | number | null;
  metadata?: Record<string, unknown>;
  raw?: unknown;
  [key: string]: unknown;
}
export class InboundMessage {
  constructor(input?: InboundMessageInput);
  readonly id: string;
  readonly provider: string;
  readonly providerMessageId: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly body: string;
  readonly mediaUrls: readonly string[];
  readonly receivedAt: Date;
  readonly tenantId: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly raw: unknown;
  toJSON(): Record<string, unknown>;
}
export interface InboundProcessingResult {
  duplicate: boolean;
  verified: boolean;
  id?: string;
  message?: InboundMessage;
  routed?: unknown;
}
export class MemoryInboundStore {
  constructor(options?: Record<string, unknown>);
  seen(id: string): Promise<boolean>;
  put(message: InboundMessage): Promise<InboundMessage>;
  get(id: string): Promise<Record<string, unknown> | null>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class KeywordRouter {
  constructor(options?: Record<string, unknown>);
  register?(keyword: string, handler: (...args: unknown[]) => unknown): this;
  on(keyword: string | RegExp, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  keyword(keyword: string | RegExp, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  prefix(prefix: string, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  regex(pattern: RegExp | string, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  fallback(handler: (...args: unknown[]) => unknown): this;
  dispatch(message: InboundMessage, context?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
}
export class InboundProcessor {
  constructor(options?: Record<string, unknown>, dependencies?: Record<string, unknown>);
  keyword(pattern: string | RegExp, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  on?(pattern: string | RegExp, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  prefix(pattern: string, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  regex(pattern: RegExp | string, handler: (...args: unknown[]) => unknown, options?: Record<string, unknown>): this;
  fallback(handler: (...args: unknown[]) => unknown): this;
  process(providerName: string, request: unknown, options?: Record<string, unknown>): Promise<InboundProcessingResult>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export interface OutboxRecord {
  id: string;
  message: PhoneMessageInput;
  status: 'pending' | 'reserved' | 'published' | 'failed' | string;
  availableAt: number | Date;
  attempts: number;
  maxAttempts: number;
  leaseUntil: number | Date | null;
  workerId: string | null;
  metadata: Record<string, unknown>;
  lastError: unknown;
  result: unknown;
  createdAt: number | Date;
  updatedAt: number | Date;
  publishedAt: number | Date | null;
  [key: string]: unknown;
}
export interface OutboxFlushResult { id: string; published: boolean; result?: unknown; error?: Error; }
export class MemoryOutboxStore {
  constructor(options?: Record<string, unknown>);
  insert(record: OutboxRecord, options?: Record<string, unknown>): Promise<OutboxRecord>;
  reserve(options?: Record<string, unknown>): Promise<OutboxRecord[]>;
  published(id: string, result: unknown): Promise<boolean>;
  failed(id: string, error: unknown, options?: Record<string, unknown>): Promise<boolean>;
  get(id: string): Promise<OutboxRecord | null>;
  list(options?: Record<string, unknown>): Promise<OutboxRecord[]>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class RawMongoOutboxStore extends MemoryOutboxStore {
  constructor(collection: unknown, options?: Record<string, unknown>);
}
export class PhoneOutbox {
  constructor(options?: Record<string, unknown>);
  constructor(store: QueueStoreContract, options?: Record<string, unknown>);
  readonly enabled: boolean;
  record(message: PhoneMessage | PhoneMessageInput, options?: Record<string, unknown>): Promise<OutboxRecord>;
  add(message: PhoneMessage | PhoneMessageInput, options?: Record<string, unknown>): Promise<unknown>;
  flush(options?: Record<string, unknown>): Promise<OutboxFlushResult[]>;
  get(id: string): Promise<OutboxRecord | null>;
  list(options?: Record<string, unknown>): Promise<OutboxRecord[]>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class PhoneEventBus {}
export class PhoneHealth { constructor(manager: PhoneManager); check(options?: Record<string, unknown>): Promise<Record<string, unknown>>; doctor(): Promise<Record<string, unknown>>; }
export class Logger implements PhoneLoggerLike {}
export class PhoneAudit {}
export class PhoneEvents {}
export const PHONE_EVENTS: Readonly<Record<string, string>>;

export class Configuration { constructor(options?: PhoneOptions); get(path: string, fallback?: unknown): unknown; toJSON(): PhoneOptions & Record<string, unknown>; }
export class ConfigValidator { static validate(options: PhoneOptions): true; static validateProviderConfig(name: string, config: ProviderConfiguration, options?: Record<string, unknown>): true; }
export const COMPATIBILITY_PROFILES: Readonly<Record<string, CompatibilityProfile>>;
export function resolveCompatibilityProfile(profile?: PhoneProfileName | CompatibilityProfile, overrides?: Record<string, unknown>): CompatibilityProfile;

export interface PhoneFakeOptions extends Record<string, unknown> {
  name?: string;
  provider?: FakeProvider;
  profile?: PhoneProfileName;
}
export class FakeProvider implements ProviderContract {
  constructor(options?: Record<string, unknown>);
  name: string;
  sent: Array<{ message: PhoneMessage; context: ProviderSendContext; at: number }>;
  failures: Error[];
  capabilities(): Set<string>;
  supports(capability: string): boolean;
  failNext(error?: Error): this;
  respondWith(handler: (...args: unknown[]) => unknown): this;
  reset(): this;
  send(message: PhoneMessage, context?: ProviderSendContext): Promise<MessageResult>;
  sendSMS(to: string, message: string, options?: Record<string, unknown>): Promise<unknown>;
}
export class PhoneFake extends Phone {
  constructor(options?: PhoneFakeOptions);
  readonly fakeProvider: FakeProvider;
  readonly sent: Array<{ message: PhoneMessage; context: ProviderSendContext; at: number }> | (() => Array<{ message: PhoneMessage; context: ProviderSendContext; at: number }>);
  assertSent(predicate?: string | ((message: PhoneMessage, context?: ProviderSendContext) => boolean), message?: string): this;
  assertSentTo?(recipient: string): this;
  assertNothingSent(): this;
  reset(): this;
}
export function createPhoneFake(options?: PhoneFakeOptions): PhoneFake;

export class PhoneServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  tearDown(): Promise<void>;
  close(): Promise<void>;
}
export class PhoneFacade {
  static setApplication(app: unknown): typeof PhoneFacade;
  static sendSMS<Raw = unknown>(params: PhoneMessageInput): Promise<Raw>;
  static sendDetailed<Raw = unknown>(params: PhoneMessageInput): Promise<MessageResult<Raw>>;
  static to(value: string): MessageBuilder;
  static queue(params: PhoneMessageInput, options?: Record<string, unknown>): Promise<MessageResult>;
  static metrics(): LegacyPhoneMetrics;
  static health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class PhoneDoctorCommand {}
export class PhoneProvidersCommand {}

export class PhoneError extends Error { code: string; status: number; retryable: boolean; ambiguous: boolean; provider?: string | null; details?: unknown; }
export class PhoneConfigurationError extends PhoneError {}
export class PhoneValidationError extends PhoneError {}
export class ProviderError extends PhoneError {}
export class TransportError extends ProviderError {}
export class RateLimitError extends PhoneError {}
export class CircuitOpenError extends PhoneError {}
export class BulkheadRejectedError extends PhoneError {}
export class DeliveryTimeoutError extends PhoneError {}
export class AmbiguousDeliveryError extends PhoneError {}
export class AllProvidersFailedError extends PhoneError { attempts: ProviderAttempt[]; }
export class QueueFullError extends PhoneError {}
export class WebhookVerificationError extends PhoneError {}
export class VerificationError extends PhoneError {}

export const DELIVERY_STATUS: Readonly<Record<string, string>>;
export const BUILTIN_PROVIDERS: Readonly<Record<string, ProviderDefinition>>;
