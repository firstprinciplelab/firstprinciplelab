"use strict";

const { Phone } = require('./Phone.cjs');
const { PhoneManager } = require('./PhoneManager.cjs');
const { PhoneMessage } = require('./message/PhoneMessage.cjs');
const { MessageBuilder } = require('./message/MessageBuilder.cjs');
const { MessageResult } = require('./message/MessageResult.cjs');
const SegmentCounter = require('./message/SegmentCounter.cjs');
const EncodingDetector = require('./message/EncodingDetector.cjs');
const { PhoneServiceProvider, PhoneDoctorCommand, PhoneProvidersCommand } = require('./PhoneServiceProvider.cjs');
const { PhoneFacade } = require('./PhoneFacade.cjs');
const { ConfigValidator, Configuration } = require('./support/Configuration.cjs');
const { resolveCompatibilityProfile, PROFILES } = require('./support/CompatibilityProfile.cjs');
const { Logger } = require('./observability/Logger.cjs');
const { MetricsCollector } = require('./observability/MetricsCollector.cjs');
const { PhoneHealth } = require('./observability/PhoneHealth.cjs');
const { HttpTransport } = require('./transport/HttpTransport.cjs');
const { RateLimiter, MemoryRateLimitStore } = require('./reliability/RateLimiter.cjs');
const { RetryPolicy } = require('./reliability/RetryPolicy.cjs');
const { CircuitBreaker } = require('./reliability/CircuitBreaker.cjs');
const { Bulkhead } = require('./reliability/Bulkhead.cjs');
const { IdempotencyManager, MemoryIdempotencyStore } = require('./reliability/IdempotencyManager.cjs');
const { RedisIdempotencyStore } = require('./reliability/RedisIdempotencyStore.cjs');
const { RawMongoIdempotencyStore } = require('./reliability/RawMongoIdempotencyStore.cjs');
const providers = require('./providers/index.cjs');
const queue = require('./queue/index.cjs');
const receipts = require('./receipts/index.cjs');
const verification = require('./verification/index.cjs');
const { SuppressionManager, MemorySuppressionStore } = require('./policy/SuppressionManager.cjs');
const { QuietHoursPolicy } = require('./policy/QuietHoursPolicy.cjs');
const { SignatureVerifier } = require('./webhooks/SignatureVerifier.cjs');
const { ReplayGuard } = require('./webhooks/ReplayGuard.cjs');
const { WebhookProcessor } = require('./webhooks/WebhookProcessor.cjs');
const inbound = require('./inbound/index.cjs');
const { PhoneEventBus } = require('./events/PhoneEventBus.cjs');
const outbox = require('./outbox/index.cjs');
const testing = require('./testing/index.cjs');
const errors = require('./errors/index.cjs');

function createPhone(options) { return new Phone(options); }

module.exports = Phone;
Object.assign(module.exports, {
  Phone,
  PhoneManager,
  PhoneMessage,
  MessageBuilder,
  MessageResult,
  SegmentCounter,
  EncodingDetector,
  PhoneServiceProvider,
  PhoneDoctorCommand,
  PhoneProvidersCommand,
  PhoneFacade,
  createPhone,
  ConfigValidator,
  Configuration,
  resolveCompatibilityProfile,
  COMPATIBILITY_PROFILES: PROFILES,
  Logger,
  MetricsCollector,
  PhoneHealth,
  HttpTransport,
  RateLimiter,
  MemoryRateLimitStore,
  RetryPolicy,
  CircuitBreaker,
  Bulkhead,
  IdempotencyManager,
  MemoryIdempotencyStore,
  RedisIdempotencyStore,
  RawMongoIdempotencyStore,
  ...providers,
  ...queue,
  ...receipts,
  ...verification,
  SuppressionManager,
  MemorySuppressionStore,
  QuietHoursPolicy,
  SignatureVerifier,
  ReplayGuard,
  WebhookProcessor,
  ...inbound,
  PhoneEventBus,
  ...outbox,
  ...testing,
  errors,
  ...errors,
});
