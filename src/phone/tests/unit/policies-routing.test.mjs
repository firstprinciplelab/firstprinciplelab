
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import Phone, { FakeProvider, TenantQuotaExceededError } from '../../index.mjs';
import { silentLogger } from '../helpers.mjs';

test('tenant segment quotas are enforced before provider admission', async () => {
  const fake = new FakeProvider({ name: 'fake' });
  const phone = new Phone({ profile: 'production', defaultProvider: 'fake', providers: { fake: {} }, customProviders: { fake }, policies: { enabled: true, tenantQuota: { enabled: true, maxMessages: 1, maxSegments: 1, intervalMs: 60_000 } }, verification: { secret: 'verification-secret' }, retryOptions: { attempts: 1, delay: 0 }, logger: silentLogger });
  try {
    await phone.sendDetailed({ to: '+15555550123', message: 'one', tenantId: 'tenant-a' });
    await assert.rejects(() => phone.sendDetailed({ to: '+15555550124', message: 'two', tenantId: 'tenant-a' }), TenantQuotaExceededError);
    assert.equal(fake.sent.length, 1);
  } finally { await phone.close(); }
});

test('geo preferences and sticky routing keep a recipient on the successful provider', async () => {
  const a = new FakeProvider({ name: 'a' }); const b = new FakeProvider({ name: 'b' });
  const phone = new Phone({ profile: 'production', defaultProvider: 'a', fallbackProviders: ['b'], providers: { a: {}, b: {} }, customProviders: { a, b }, routing: { strategy: 'ordered', geoRules: [{ prefix: '+44', providers: ['b', 'a'] }], sticky: { enabled: true } }, verification: { secret: 'verification-secret' }, retryOptions: { attempts: 1, delay: 0 }, logger: silentLogger });
  try {
    const first = await phone.sendDetailed({ to: '+447700900123', message: 'first' }); assert.equal(first.provider, 'b');
    phone.manager.router.geoRules = [];
    const second = await phone.sendDetailed({ to: '+447700900123', message: 'second' }); assert.equal(second.provider, 'b');
  } finally { await phone.close(); }
});
