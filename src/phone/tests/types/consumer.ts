import Phone, {
  PhoneManager,
  PhoneMessage,
  MessageResult,
  ProviderContract,
  PhoneFake,
  PhoneServiceProvider,
  AmbiguousDeliveryError,
} from 'phone';
import { TwilioProvider, BandwithProvider, BandwidthProvider } from 'phone/providers';
import { createPhoneFake } from 'phone/testing';
import type { PhoneOptions } from 'phone';
import { InboundProcessor } from 'phone/inbound';
import { PhoneOutbox } from 'phone/outbox';
import { SignatureVerifier } from 'phone/webhooks';
import { VerificationManager } from 'phone/verification';
import { PhoneMetrics } from 'phone/observability';
import { RedisIdempotencyStore, RawMongoIdempotencyStore } from 'phone/reliability';
import type { IdempotencyStoreContract } from 'phone/reliability';

const custom: ProviderContract<{ id: string }> = {
  name: 'custom',
  async send(message: PhoneMessage) {
    return new MessageResult({ provider: 'custom', messageId: message.id, raw: { id: 'x' } });
  },
};

const options: PhoneOptions = {
  defaultProvider: 'custom',
  providers: { custom: {} },
  customProviders: { custom },
};

const phone = new Phone(options);
const manager = new PhoneManager(options);
const result: Promise<{ id: string } | { id: string }[]> = phone.sendSMS<{ id: string }>({ to: '+15551234567', message: 'hello' });
const detailed = phone.sendDetailed<{ id: string }>({ to: '+15551234567', message: 'hello' });
const builder = phone.to('+15551234567').text('hello').idempotent('key').sendDetailed();
const fake: PhoneFake = createPhoneFake();
void result;
void detailed;
void builder;
void fake;
void manager;
void TwilioProvider;
void BandwithProvider;
void BandwidthProvider;
void PhoneServiceProvider;
void AmbiguousDeliveryError;

void InboundProcessor;
void PhoneOutbox;
void SignatureVerifier;
void VerificationManager;
void PhoneMetrics;
const distributedStore: IdempotencyStoreContract = new RedisIdempotencyStore({});
void distributedStore;
void RawMongoIdempotencyStore;
