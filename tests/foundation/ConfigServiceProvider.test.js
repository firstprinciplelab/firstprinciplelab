'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ConfigServiceProvider,
  CONFIG_PROVIDER_STATES,
} from '../../../src/foundation/providers/ConfigServiceProvider.js';

class MockReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(name, { check, options }); return this; }
  unregister(name) { return this.checks.delete(name); }
  async check(name) { return this.checks.get(name)?.check?.(); }
}

class MockApp {
  constructor(rootPath, options = {}) {
    this.rootPath = rootPath;
    this.environment = options.environment || 'development';
    this.options = options;
    this._configReal = null;
    this.bindings = new Map();
    this.singletons = new Map();
    this.singletonValues = new Map();
    this.tags = new Map();
    this.logs = [];
    this.logger = {
      info: (...args) => this.logs.push(['info', ...args]),
      warn: (...args) => this.logs.push(['warn', ...args]),
      error: (...args) => this.logs.push(['error', ...args]),
      debug: (...args) => this.logs.push(['debug', ...args]),
      log: (...args) => this.logs.push(['log', ...args]),
    };
    this.eventsBus = new EventEmitter();
    this.readiness = new MockReadinessRegistry();
    this.instance('app', this);
    this.instance('logger', this.logger);
    this.instance('events', this.eventsBus);
    this.instance('app.readiness', this.readiness);
    this.container = this;
  }
  instance(key, value) { this.bindings.set(key, value); this.singletonValues.delete(key); return value; }
  singleton(key, factory) { this.singletons.set(key, factory); this.singletonValues.delete(key); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  resolve(key) {
    if (this.bindings.has(key)) return this.bindings.get(key);
    if (this.singletonValues.has(key)) return this.singletonValues.get(key);
    if (this.singletons.has(key)) {
      const value = this.singletons.get(key)(this);
      this.singletonValues.set(key, value);
      return value;
    }
    throw new Error(`missing binding: ${key}`);
  }
  has(key) { return this.bindings.has(key) || this.singletons.has(key); }
  bound(key) { return this.has(key); }
  tag(key, tag) {
    const set = this.tags.get(tag) || new Set();
    set.add(key);
    this.tags.set(tag, set);
    return this;
  }
}

const ENV_KEYS = [
  'APP_ENV', 'NODE_ENV', 'RAWNODE_CONFIG_PROFILE', 'RAWNODE_CONFIG_WATCH',
  'RAWNODE_CONFIG_STRICT', 'RAWNODE_CONFIG_ENV_OVERLAY', 'RAWNODE_CONFIG_ENV_PREFIX',
  'RAWNODE_CONFIG_PROVIDER_POLICY_MODE', 'RAWNODE_CONFIG_LKG_ENABLED',
  'RAWNODE_CONFIG_SNAPSHOT_PATH', 'RAWNODE_CONFIG_BOOT_MODE',
  'RAWNODE_CONFIG_SNAPSHOT_REQUIRE_SIGNATURE', 'RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY',
  'RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT', 'RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY',
  'RAWNODE_CONFIG_GLOBAL_HELPER', 'RAWNODE_CONFIG_GLOBAL_REPLACE',
];

function snapshotEnvironment() {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}
function restoreEnvironment(snapshot) {
  for (const key of ENV_KEYS) {
    if (snapshot[key] === undefined) delete process.env[key];
    else process.env[key] = snapshot[key];
  }
}

async function makeRoot() {
  return mkdtemp(path.join(os.tmpdir(), 'rawnode-config-provider-'));
}

async function writeModule(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `'use strict';\nexport default ${JSON.stringify(value, null, 2)};\n`, 'utf8');
}

function stableStringify(value) {
  const seen = new WeakSet();
  const normalize = (input) => {
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) throw new Error('cycle');
    seen.add(input);
    if (Array.isArray(input)) return input.map(normalize);
    const output = {};
    for (const key of Object.keys(input).sort()) output[key] = normalize(input[key]);
    return output;
  };
  return JSON.stringify(normalize(value));
}

test('register preserves callable config, Application proxy hydration, legacy global helper, bindings, and teardown', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.APP_ENV = 'development';
    process.env.NODE_ENV = 'development';
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';

    await writeModule(path.join(root, 'config/app.js'), { name: 'base', debug: false, key: 'a'.repeat(32) });
    await writeModule(path.join(root, 'app/config/app.js'), { name: 'override', nested: { enabled: true } });

    const app = new MockApp(root, { environment: 'development' });
    const originalProxy = { get: (_key, fallback) => fallback, has: () => false };
    app.instance('config', originalProxy);
    const provider = new ConfigServiceProvider(app);
    await provider.register();
    await provider.register();

    const config = app.resolve('config');
    assert.equal(typeof config, 'function');
    assert.equal(config.get('app.name'), 'override');
    assert.equal(config('app').get('nested.enabled'), true);
    assert.equal(app._configReal, config);
    assert.equal(globalThis.config('app.name'), 'override');
    assert.equal(globalThis.config.get('app.name'), 'override');
    assert.equal(app.resolve('config.provider'), provider);
    assert.equal(typeof app.resolve('config.reload'), 'function');
    assert.equal(typeof app.resolve('config.prometheus'), 'function');
    assert.equal(typeof app.resolve('middleware.config.context').handle, 'function');

    await provider.boot();
    await provider.boot();
    assert.equal(provider.state, CONFIG_PROVIDER_STATES.READY);
    assert.equal(provider._metrics.registerTotal, 1);
    assert.equal(provider._metrics.bootTotal, 1);
    assert.ok(app.readiness.checks.has('config'));
    const readiness = await app.readiness.check('config');
    assert.equal(readiness.ok, true);

    const doctor = await provider.doctor();
    assert.equal(doctor.ok, true, JSON.stringify(doctor, null, 2));

    await provider.teardown();
    assert.equal(provider.state, CONFIG_PROVIDER_STATES.CLOSED);
    assert.equal(app._configReal, null);
    assert.equal(app.resolve('config'), originalProxy);
    assert.equal(Object.prototype.hasOwnProperty.call(app, 'configHealth'), false);
    assert.equal(globalThis.config, previousGlobal);
    assert.equal(app.readiness.checks.has('config'), false);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('missing config directories preserve compatibility no-op behavior', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, { global: { enabled: false } });
    await provider.register();
    assert.deepEqual(provider.config.snapshot(), {});
    assert.equal(provider.settings.dirs[0], 'config');
    await provider.boot();
    assert.equal((await provider.readiness()).ok, true);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('reload is single-flight, publishes changes, and returns a redacted summary', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const file = path.join(root, 'config/app.js');
    await writeModule(file, { name: 'before', debug: false, key: 'b'.repeat(32) });
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, { global: { enabled: false } });
    await provider.register();
    await provider.boot();

    await new Promise((resolve) => setTimeout(resolve, 15));
    await writeModule(file, { name: 'after', debug: false, key: 'b'.repeat(32) });
    const [first, second] = await Promise.all([provider.reload(), provider.reload()]);
    assert.equal(first, second);
    assert.equal(provider.config.get('app.name'), 'after');
    assert.ok(first.changedPaths.includes('app.name'));
    assert.equal(provider._metrics.reloadTotal, 1);
    assert.equal(provider.state, CONFIG_PROVIDER_STATES.READY);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('snapshot-required mode verifies manifest and HMAC before hydration', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const snapshotPath = path.join(root, 'storage/framework/config/app.snapshot.json');
    const snapshot = { app: { name: 'snapshot-app', debug: false, key: 'c'.repeat(32) } };
    const canonical = stableStringify(snapshot);
    const hash = crypto.createHash('sha256').update(canonical).digest('hex');
    const key = 'snapshot-test-key-that-is-not-production';
    const signature = `hmac-sha256=${crypto.createHmac('sha256', key).update(canonical).digest('hex')}`;
    await mkdir(path.dirname(snapshotPath), { recursive: true });
    await writeFile(snapshotPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
    await writeFile(`${snapshotPath}.manifest.json`, `${JSON.stringify({ env: 'development', hash, redacted: false })}\n`, 'utf8');
    await writeFile(`${snapshotPath}.sig`, `${signature}\n`, 'utf8');

    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      snapshot: {
        mode: 'snapshot-required',
        path: snapshotPath,
        verifyManifest: true,
        requireSignature: true,
        hmacKey: key,
      },
    });
    await provider.register();
    assert.equal(provider.config.get('app.name'), 'snapshot-app');
    assert.equal(provider.snapshotMetadata.signed, true);
    assert.equal(provider._metrics.snapshotBoots, 1);
    await provider.boot();
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('policy warn degrades status without blocking readiness; enforce rejects before publication', async () => {
  const env = snapshotEnvironment();
  const previousGlobal = globalThis.config;
  const roots = [];
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    process.env.RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT = 'false';

    const rootWarn = await makeRoot(); roots.push(rootWarn);
    await writeModule(path.join(rootWarn, 'config/app.js'), { debug: true, key: 'weak' });
    const appWarn = new MockApp(rootWarn, { environment: 'production' });
    const warn = new ConfigServiceProvider(appWarn, {
      global: { enabled: false },
      profile: 'compat',
      policyMode: 'warn',
      healthCheckOnBoot: true,
      failFast: true,
    });
    await warn.register();
    await warn.boot();
    assert.equal(warn.state, CONFIG_PROVIDER_STATES.DEGRADED);
    const warnHealth = await warn.health();
    assert.equal(warnHealth.ok, true);
    assert.equal(warnHealth.status, 'degraded');
    await warn.teardown();

    const rootEnforce = await makeRoot(); roots.push(rootEnforce);
    await writeModule(path.join(rootEnforce, 'config/app.js'), { debug: true, key: 'weak' });
    const appEnforce = new MockApp(rootEnforce, { environment: 'production' });
    const enforce = new ConfigServiceProvider(appEnforce, {
      global: { enabled: false },
      profile: 'compat',
      policyMode: 'enforce',
      healthCheckOnBoot: false,
      envAudit: { enabled: false },
      lastKnownGood: { enabled: false },
      enterprise: { patch: { requireSignature: false } },
    });
    await assert.rejects(() => enforce.register(), /policy/i);
    assert.equal(enforce.state, CONFIG_PROVIDER_STATES.FAILED);
    assert.equal(enforce.config, null);
    await enforce.teardown().catch(() => {});
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    for (const root of roots) await rm(root, { recursive: true, force: true });
  }
});

test('strict profile defaults remain effective when RAWNODE_CONFIG_STRICT is not explicitly supplied', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    delete process.env.RAWNODE_CONFIG_STRICT;
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    await writeModule(path.join(root, 'config/app.js'), { name: 'strict-app' });
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      profile: 'strict',
      policyMode: 'off',
      global: { enabled: false },
    });
    await provider.register();
    assert.equal(provider.config._service.options.strict, true);
    assert.throws(() => provider.config.get('missing.path'), /Missing config key/i);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('enforced policy rejects a reload candidate before the active snapshot is swapped', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    process.env.RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT = 'false';
    const file = path.join(root, 'config/app.js');
    await writeModule(file, { debug: false, key: 'k'.repeat(40) });
    await writeModule(path.join(root, 'config/session.js'), { cookieOptions: { secure: 'auto' } });

    const app = new MockApp(root, { environment: 'production' });
    const provider = new ConfigServiceProvider(app, {
      profile: 'compat',
      policyMode: 'enforce',
      allowJSConfig: true,
      global: { enabled: false },
      envAudit: { enabled: false },
      lastKnownGood: { enabled: false },
      enterprise: { patch: { requireSignature: false } },
    });
    await provider.register();
    await provider.boot();
    assert.equal(provider.config.get('app.debug'), false);

    await new Promise((resolve) => setTimeout(resolve, 15));
    await writeModule(file, { debug: true, key: 'k'.repeat(40) });
    await assert.rejects(() => provider.reload(), /candidate|policy/i);
    assert.equal(provider.config.get('app.debug'), false);
    assert.ok(provider._metrics.policyFailures >= 1);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('event forwarding resolves the events service lazily when it is registered after config', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const file = path.join(root, 'config/app.js');
    await writeModule(file, { name: 'before' });
    const app = new MockApp(root, { environment: 'development' });
    app.bindings.delete('events');
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
    });
    await provider.register();
    await provider.boot();

    const lateEvents = new EventEmitter();
    app.instance('events', lateEvents);
    const forwarded = new Promise((resolve) => lateEvents.once('config:reloaded', resolve));
    await new Promise((resolve) => setTimeout(resolve, 15));
    await writeModule(file, { name: 'after' });
    await provider.reload();
    const payload = await forwarded;
    assert.ok(payload.changedPaths.includes('app.name'));
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('config:show redacts sensitive paths and credential-bearing URIs unless reveal is explicitly allowed', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    await writeModule(path.join(root, 'config/jwt.js'), { secret: 'unit-test-secret-never-print' });
    await writeModule(path.join(root, 'config/database.js'), { uri: 'mongodb://user:password@127.0.0.1/app' });
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
      commands: { allowReveal: false },
    });
    await provider.register();

    const command = app.resolve('command.config.show');
    let output = '';
    const io = { write: (chunk) => { output += chunk; } };
    await command.handle({ path: 'jwt.secret' }, io);
    assert.match(output, /\[redacted\]/);
    assert.doesNotMatch(output, /unit-test-secret-never-print/);

    output = '';
    await command.handle({ path: 'database.uri' }, io);
    assert.match(output, /mongodb:\/\/\[redacted\]@127\.0\.0\.1\/app/);
    assert.doesNotMatch(output, /user:password/);
    await assert.rejects(() => command.handle({ path: 'jwt.secret', reveal: true }, io), /reveal is disabled/i);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('snapshot verification rejects tampering before container hydration', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const snapshotPath = path.join(root, 'storage/framework/config/app.snapshot.json');
    const snapshot = { app: { name: 'signed', debug: false, key: 'x'.repeat(40) } };
    const canonical = stableStringify(snapshot);
    const hash = crypto.createHash('sha256').update(canonical).digest('hex');
    const key = 'snapshot-test-key-that-is-not-production';
    await mkdir(path.dirname(snapshotPath), { recursive: true });
    await writeFile(snapshotPath, `${JSON.stringify({ ...snapshot, app: { ...snapshot.app, name: 'tampered' } })}\n`, 'utf8');
    await writeFile(`${snapshotPath}.manifest.json`, `${JSON.stringify({ schema: 'rawnode-config-snapshot-manifest/v1', hashAlg: 'sha256', env: 'development', hash, redacted: false })}\n`, 'utf8');
    await writeFile(`${snapshotPath}.sig`, `hmac-sha256=${crypto.createHmac('sha256', key).update(canonical).digest('hex')}\n`, 'utf8');

    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
      snapshot: {
        mode: 'snapshot-required',
        path: snapshotPath,
        verifyManifest: true,
        requireSignature: true,
        hmacKey: key,
      },
    });
    await assert.rejects(() => provider.register(), /hash does not match/i);
    assert.equal(provider.state, CONFIG_PROVIDER_STATES.FAILED);
    assert.equal(app._configReal, null);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('advisory environment audit degrades status without exposing secret values', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    await writeModule(path.join(root, 'config/app.js'), { name: 'audit-app' });
    await writeFile(path.join(root, '.env'), 'APP_ENV=development\nJWT_SECRET=literal-test-value\n', 'utf8');
    const app = new MockApp(root, { environment: 'production' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      profile: 'compat',
      policyMode: 'off',
      allowJSConfig: true,
      envAudit: { enabled: true, failOnError: false, failOnWarnings: false },
      lastKnownGood: { enabled: false },
      enterprise: { patch: { requireSignature: false } },
    });
    await provider.register();
    await provider.boot();
    const health = await provider.health({ policy: false });
    assert.equal(health.ok, true);
    assert.equal(health.status, 'degraded');
    assert.equal(health.envAudit.literalSecretCount, 1);
    assert.doesNotMatch(JSON.stringify(health), /literal-test-value/);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('disabled provider remains compatible, healthy, and disposable', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      enabled: false,
      global: { enabled: false },
    });
    await provider.register();
    assert.equal(app.resolve('config').get('missing', 'fallback'), 'fallback');
    await provider.boot();
    assert.equal((await provider.health()).ok, true);
    await provider.teardown();
    assert.equal(provider.state, CONFIG_PROVIDER_STATES.CLOSED);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('request context middleware attaches an effective config view and calls next once', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    await writeModule(path.join(root, 'config/app.js'), { name: 'request-app' });
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
    });
    await provider.register();
    const middleware = app.resolve('middleware.config.context');
    const req = { headers: {} };
    let calls = 0;
    await middleware.handle(req, {}, async () => { calls += 1; });
    assert.equal(calls, 1);
    assert.equal(req.config.get('app.name'), 'request-app');
    assert.equal(req.configValue('app.name'), 'request-app');
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('Prometheus output escapes labels and always emits a valid metric prefix', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_WATCH = 'false';
    process.env.RAWNODE_CONFIG_ENV_OVERLAY = 'false';
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    await writeModule(path.join(root, 'config/app.js'), { name: 'metrics-app' });
    const app = new MockApp(root, { environment: 'dev"\nlabel' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
    });
    await provider.register();
    const text = provider.prometheus('123 bad-prefix');
    assert.match(text, /^# HELP _123_bad_prefix_info/m);
    assert.match(text, /environment="dev\\"\\nlabel"/);
    await provider.teardown();
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('invalid provider profiles fail with an actionable configuration error', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      profile: 'prodution',
      global: { enabled: false },
    });
    await assert.rejects(() => provider.register(), (error) => (
      error.code === 'CONFIG_PROVIDER_PROFILE_INVALID'
      && /Unsupported RawNode Config profile/.test(error.message)
    ));
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('production rejects executable snapshots before module evaluation', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const snapshotPath = path.join(root, 'storage/framework/config/app.snapshot.mjs');
    const marker = path.join(root, 'snapshot-executed.txt');
    await mkdir(path.dirname(snapshotPath), { recursive: true });
    await writeFile(snapshotPath, [
      `import { writeFileSync } from 'node:fs';`,
      `writeFileSync(${JSON.stringify(marker)}, 'executed');`,
      `export default { app: { name: 'unsafe-snapshot' } };`,
      '',
    ].join('\n'), 'utf8');

    const app = new MockApp(root, { environment: 'production' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
      snapshot: {
        mode: 'snapshot-required',
        path: snapshotPath,
        requireSignature: false,
        verifyManifest: false,
      },
      lastKnownGood: { enabled: false },
      enterprise: { patch: { requireSignature: false } },
    });
    await assert.rejects(() => provider.register(), (error) => (
      error.code === 'CONFIG_PROVIDER_EXECUTABLE_SNAPSHOT_DISABLED'
    ));
    await assert.rejects(() => import('node:fs/promises').then(({ access }) => access(marker)), /ENOENT/);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});

test('snapshot root confinement is checked before an executable module can run', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const external = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const snapshotPath = path.join(external, 'outside.mjs');
    const marker = path.join(external, 'outside-executed.txt');
    await writeFile(snapshotPath, [
      `import { writeFileSync } from 'node:fs';`,
      `writeFileSync(${JSON.stringify(marker)}, 'executed');`,
      `export default { app: { name: 'outside' } };`,
      '',
    ].join('\n'), 'utf8');

    const app = new MockApp(root, { environment: 'development' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      policyMode: 'off',
      snapshot: {
        mode: 'snapshot-required',
        path: snapshotPath,
        allowExecutable: true,
        allowExternal: false,
        verifyManifest: false,
        requireSignature: false,
      },
    });
    await assert.rejects(() => provider.register(), (error) => (
      error.code === 'CONFIG_PROVIDER_SNAPSHOT_OUTSIDE_ROOT'
    ));
    await assert.rejects(() => import('node:fs/promises').then(({ access }) => access(marker)), /ENOENT/);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
    await rm(external, { recursive: true, force: true });
  }
});

test('production environment audit fails before JavaScript configuration is evaluated', async () => {
  const env = snapshotEnvironment();
  const root = await makeRoot();
  const previousGlobal = globalThis.config;
  try {
    process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY = 'false';
    const marker = path.join(root, 'config-executed.txt');
    await mkdir(path.join(root, 'config'), { recursive: true });
    await writeFile(path.join(root, 'config/app.js'), [
      `import { writeFileSync } from 'node:fs';`,
      `writeFileSync(${JSON.stringify(marker)}, 'executed');`,
      `export default { debug: false, key: '${'q'.repeat(40)}' };`,
      '',
    ].join('\n'), 'utf8');
    await writeFile(path.join(root, '.env'), 'APP_ENV=production\nJWT_SECRET=literal-production-value\n', 'utf8');

    const app = new MockApp(root, { environment: 'production' });
    const provider = new ConfigServiceProvider(app, {
      global: { enabled: false },
      profile: 'compat',
      policyMode: 'off',
      allowJSConfig: true,
      envAudit: { enabled: true, failOnError: true },
      lastKnownGood: { enabled: false },
      enterprise: { patch: { requireSignature: false } },
    });
    await assert.rejects(() => provider.register(), (error) => (
      error.code === 'CONFIG_PROVIDER_ENV_AUDIT_FAILED'
    ));
    await assert.rejects(() => import('node:fs/promises').then(({ access }) => access(marker)), /ENOENT/);
  } finally {
    globalThis.config = previousGlobal;
    restoreEnvironment(env);
    await rm(root, { recursive: true, force: true });
  }
});
