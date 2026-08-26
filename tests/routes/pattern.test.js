'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RoutePattern from '../../src/routes/support/RoutePattern.js';
import { ProtocolRouteCollection } from '../../src/routes/core/ProtocolRouteCollection.js';
import UdpRoute from '../../src/routes/udp/UdpRoute.js';

test('route patterns compile parameters and constraints once', () => {
  const pattern = new RoutePattern('tenant.:tenantId.device.:deviceId', { separator: '.' });
  const params = pattern.match('tenant.acme.device.42', new Map([['deviceId', /^\d+$/]]));
  assert.deepEqual({ ...params }, { tenantId: 'acme', deviceId: '42' });
  assert.equal(pattern.match('tenant.acme.device.bad', new Map([['deviceId', /^\d+$/]])), null);
});

test('route collections reject duplicates and seal deterministically', () => {
  const routes = new ProtocolRouteCollection('udp');
  const route = new UdpRoute('ping', () => true).name('udp.ping');
  routes.add(route);
  routes.seal();
  assert.equal(routes.named('udp.ping'), route);
  assert.equal(routes.fingerprint().length, 64);
  assert.throws(() => routes.add(new UdpRoute('other', () => true)), /frozen/i);
});
