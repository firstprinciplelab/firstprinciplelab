import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommercePlatform, Product, Inventory } from '../src/index.js';
import { TenantContext } from '#rawmongo/orm';

async function seed(tenantId, sku, price, available) {
  const product = await Product.create({ tenant_id: tenantId, sku, name: `${sku} product`, price_minor: price, currency: 'USD' });
  await Inventory.create({ tenant_id: tenantId, product_id: String(product.id), available, reserved: 0 });
  return product;
}

test('checkout is tenant-scoped, transactional, protected, audited, and idempotent', async () => {
  const app = await createCommercePlatform();
  try {
    await seed('tenant-a', 'SKU-A', 1200, 5);
    await seed('tenant-b', 'SKU-A', 9900, 5);
    const input = { tenantId: 'tenant-a', idempotencyKey: 'order-1', customerId: 'c1', customerEmail: 'C1@EXAMPLE.TEST', sku: 'SKU-A', quantity: 2 };
    const first = await app.service.placeOrder(input);
    assert.equal(first.order.get('total_minor'), 2400);
    assert.equal(first.inventory.get('available'), 3);
    assert.equal(first.order.get('customer_email')?.__rawmongoProtected, 1);
    assert.equal(first.report.outbox, 1);
    assert.equal(first.report.audit >= 2, true);
    const replay = await app.service.placeOrder(input);
    assert.equal(replay.replayed, true);
    assert.equal(String(replay.order.id), String(first.order.id));
    assert.equal(TenantContext.get(), null);
  } finally { await app.close(); }
});

test('tenant repositories never expose another tenant product', async () => {
  const app = await createCommercePlatform();
  try {
    await seed('tenant-a', 'ISOLATED', 100, 1);
    assert.equal(await app.productRepository('tenant-b').bySku('ISOLATED'), null);
  } finally { await app.close(); }
});
