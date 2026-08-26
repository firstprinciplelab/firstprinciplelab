'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Payment = require('../../index.cjs');

test('CommonJS legacy constructor and public methods keep their historical behavior', async () => {
  const calls = [];
  const provider = {
    async processPayment(data) { calls.push(['processPayment', data]); return { id: 'legacy-charge', ...data }; },
    async createInvoice(data) { calls.push(['createInvoice', data]); return { id: 'legacy-invoice', ...data }; },
    async billCustomer(data) { calls.push(['billCustomer', data]); return { id: 'legacy-customer', ...data }; },
    async refundPayment(data) { calls.push(['refundPayment', data]); return { id: 'legacy-refund', ...data }; },
    async createSubscription(data) { calls.push(['createSubscription', data]); return { id: 'legacy-subscription', ...data }; },
    async cancelSubscription(id) { calls.push(['cancelSubscription', id]); return { id, status: 'canceled' }; },
  };

  const payment = new Payment({ fake: {} }, { providers: { fake: provider }, concurrency: 1 });
  try {
    assert.deepEqual(await payment.processPayment('fake', { amount: 100 }), { id: 'legacy-charge', amount: 100 });
    assert.deepEqual(await payment.createInvoice('fake', { customer: 'cus_1' }), { id: 'legacy-invoice', customer: 'cus_1' });
    assert.deepEqual(await payment.billCustomer('fake', { email: 'person@example.com' }), { id: 'legacy-customer', email: 'person@example.com' });
    assert.equal((await payment.asyncProcessPayment('fake', { amount: 200 })).id, 'legacy-charge');
    assert.equal((await payment.asyncCreateInvoice('fake', { customer: 'cus_2' })).id, 'legacy-invoice');
    assert.equal((await payment.asyncBillCustomer('fake', { email: 'second@example.com' })).id, 'legacy-customer');
    assert.equal((await payment.using('fake').refund({ amount: 50 })).id, 'legacy-refund');
    assert.equal((await payment.using('fake').subscription({ customer: 'cus_3' })).id, 'legacy-subscription');
    assert.equal(payment.driver('fake'), provider);
    assert.equal(payment.using('fake').raw(), provider);
    assert.ok(calls.length >= 8);
  } finally {
    await payment.close();
  }
});

test('legacy provider error string and customer cache remain compatible', async () => {
  const payment = new Payment({}, { providers: {} });
  try {
    assert.throws(() => payment.getProvider('missing'), /Payment provider missing not configured\./);
    let fetches = 0;
    const first = await payment.getCachedCustomer('cus_cache', async () => ({ id: 'cus_cache', fetch: ++fetches }), 1_000);
    const second = await payment.getCachedCustomer('cus_cache', async () => ({ id: 'cus_cache', fetch: ++fetches }), 1_000);
    assert.deepEqual(second, first);
    assert.equal(fetches, 1);
  } finally {
    await payment.close();
  }
});

test('CommonJS users can opt into the ESM enterprise manager without changing require()', async () => {
  assert.equal(typeof Payment.loadEnterprise, 'function');
  const root = require('../../index.cjs');
  const enterprise = await root.loadEnterprise();
  assert.equal(typeof enterprise.PaymentManager, 'function');
  assert.equal(typeof enterprise.PaymentManager.fake, 'function');
});
