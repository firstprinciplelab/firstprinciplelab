import PaymentManager, {
  Money,
  PaymentResult,
  FakePaymentProvider,
  PaymentServiceProvider,
  type PaymentExecutionOptions,
} from 'payment';
import paymentConfig from 'payment/config';
import { MemoryPaymentQueue } from 'payment/testing';

const options: PaymentExecutionOptions = { idempotencyKey: 'order-1', tenantId: 'tenant-1' };
const provider = new FakePaymentProvider();
const manager = new PaymentManager({ ...paymentConfig, profile: 'strict', default: 'fake', providers: { fake: { enabled: true } } }, { providers: { fake: provider } });
const money = Money.usd(1999);
const builder = manager.using('fake').forTenant('tenant-1').withIdempotencyKey('order-1').charge(money).customer('cus_1');
const resultPromise: Promise<PaymentResult | unknown> = builder.capture(options);
const queue = new MemoryPaymentQueue({ concurrency: 2 });
const providerClass: typeof PaymentServiceProvider = PaymentServiceProvider;
void resultPromise;
void queue;
void providerClass;
void manager.close();
