import { pathToFileURL } from 'node:url';
import { MongoClient } from '#rawmongo';
import { MemoryMongoClient } from '#rawmongo/testing';
import { Product } from './models/Product.js';
import { Inventory } from './models/Inventory.js';
import { Order } from './models/Order.js';
import { OrderItem } from './models/OrderItem.js';
import { ProductRepository } from './repositories/ProductRepository.js';
import { CheckoutService } from './services/CheckoutService.js';
import { CheckoutController } from './controllers/CheckoutController.js';

export async function createCommercePlatform(options = {}) {
  const database = options.database || 'commerce_platform';
  const client = options.client || (options.uri
    ? new MongoClient(options.uri, { profile: options.profile || 'production', retryReads: true, retryWrites: true })
    : new MemoryMongoClient({ defaultDb: database }));
  await client.connect();
  // MemoryMongoClient exposes session.withTransaction(); UnitOfWork expects the
  // production MongoClient convenience. Adapt only the test client contract.
  if (typeof client.withTransaction !== 'function' && typeof client.withSession === 'function') {
    client.withTransaction = (callback) => client.withSession((session) => session.withTransaction(callback));
  }
  for (const model of [Product, Inventory, Order, OrderItem]) { model.setClient(client); model.setDatabase(database); }
  const service = new CheckoutService(client, { ...options, database });
  const controller = new CheckoutController(service);
  return {
    client, database, models: { Product, Inventory, Order, OrderItem }, service, controller,
    productRepository(tenantId) { return new ProductRepository(tenantId); },
    async close() { await client.close?.({ force: true }); },
  };
}

export async function main() {
  const app = await createCommercePlatform();
  try {
    const tenantId = 'tenant-a';
    const product = await Product.create({ tenant_id: tenantId, sku: 'RAW-001', name: 'RawNode License', price_minor: 9900, currency: 'USD' });
    await Inventory.create({ tenant_id: tenantId, product_id: String(product.id), available: 10, reserved: 0 });
    const result = await app.service.placeOrder({
      tenantId, idempotencyKey: 'demo-order-1', customerId: 'customer-1',
      customerEmail: 'customer@example.test', sku: 'RAW-001', quantity: 2,
    });
    process.stdout.write(`${JSON.stringify({ ok: true, replayed: result.replayed, order: result.order.toObject(), report: result.report }, null, 2)}
`);
  } finally { await app.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();

export { Product, Inventory, Order, OrderItem, CheckoutService, CheckoutController };
