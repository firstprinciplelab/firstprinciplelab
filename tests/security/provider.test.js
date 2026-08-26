'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { SecurityServiceProvider } from '../../src/security/integrations/SecurityServiceProvider.js';

class TestApplication {
  constructor() { this.container = this; this.bindings = new Map(); this.instances = new Map(); this.tags = new Map(); this.rootPath = process.cwd(); }
  singleton(key, factory) { this.bindings.set(key, factory); return this; }
  instance(key, value) { this.instances.set(key, value); return this; }
  has(key) { return this.instances.has(key) || this.bindings.has(key); }
  bound(key) { return this.has(key); }
  resolve(key) { if (this.instances.has(key)) return this.instances.get(key); if (!this.bindings.has(key)) return undefined; const value = this.bindings.get(key)(this); this.instances.set(key, value); return value; }
  tag(key, ...tags) { for (const tag of tags.flat()) { const set = this.tags.get(tag) || new Set(); set.add(key); this.tags.set(tag, set); } }
  keysTagged(tag) { return [...(this.tags.get(tag) || [])]; }
}

test('provider registers canonical bindings, middleware, and console commands', async () => {
  const app = new TestApplication();
  app.instance('config', { get(key) { if (key === 'security') return { profile: 'compat', audit: { sinks: ['memory'], chain: { enabled: false } }, posture: { runOnBoot: false }, context: { fingerprintKey: 'provider-test-key-provider-test-key' } }; return undefined; } });
  app.instance('events', new EventEmitter());
  app.instance('logger', { info() {}, warn() {}, error() {} });
  const provider = new SecurityServiceProvider(app);
  provider.register();
  assert.ok(app.has('security'));
  assert.ok(app.has('security.audit'));
  assert.ok(app.has('middleware.security.context'));
  assert.ok(app.keysTagged('console.command').length >= 15);
  const security = app.resolve('security');
  await security.start({ posture: false, cluster: false, events: false });
  assert.equal(security.started, true);
  await provider.teardown();
});

test('provider preserves rawnode-http security alias and skips expensive development boot work', async () => {
  const app = new TestApplication();
  const httpSecurityHeaders = { name: 'http-security-headers' };
  const router = {
    middlewareMap: Object.assign(Object.create(null), { security: httpSecurityHeaders }),
    alias(name, middleware) {
      this.middlewareMap[String(name)] = middleware;
      return this;
    },
  };

  app.instance('router', router);
  app.instance('config', {
    get(key) {
      if (key === 'security') {
        return {
          profile: 'compat',
          bootSummary: false,
          audit: { sinks: ['memory'], chain: { enabled: false } },
          eventBridge: { enabled: false },
          posture: { enabled: true, runOnBoot: false },
          keys: { discoverOnBoot: false },
          context: { fingerprintKey: 'provider-alias-test-key-provider-alias-test-key' },
        };
      }
      return undefined;
    },
  });
  app.instance('events', new EventEmitter());
  app.instance('logger', { info() {}, warn() {}, error() {} });

  const provider = new SecurityServiceProvider(app);
  provider.register();
  await provider.boot();

  const security = app.resolve('security');
  assert.equal(router.middlewareMap.security, httpSecurityHeaders);
  assert.ok(router.middlewareMap['security.context']);
  assert.ok(router.middlewareMap['security.mfa']);
  assert.equal(security.eventBridge.started, false);
  assert.equal(security.postureEngine.lastReport, null);
  assert.equal(security.keys.stats.discovered, 0);

  await provider.teardown();
});
