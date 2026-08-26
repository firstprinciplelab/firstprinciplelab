'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import rawnodeHttp from '#http-server';
import { SocketIOSkin } from '#ws';
import { SocketSkin } from '#tcp';
import { App as UdpApp } from '#udp';

import {
  UnifiedServerServiceProvider,
  normalizeUnifiedProviderSettings,
  prepareUnifiedProviderSettings,
} from '../../../src/foundation/providers/UnifiedServerServiceProvider.js';
import { MiniApplication, ReadinessRegistry } from './helpers.js';

function request(port, pathname = '/') {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.once('error', reject);
  });
}

function unifiedConfig(overrides = {}) {
  return {
    enabled: true,
    profile: 'enterprise',
    autoStart: false,
    failFast: true,
    bootSummary: false,
    listen: { host: '127.0.0.1', port: 0 },
    protocols: { http: true, websocket: true, tcp: true, udp: true },
    integration: {
      requireExistingRuntimes: true,
      requireHttpRuntime: true,
      rejectStandaloneListeners: true,
      ...overrides.integration,
    },
    readiness: { enabled: true, requireListening: true, ...overrides.readiness },
    diagnostics: { doctorOnBoot: false, registerCommands: true, ...overrides.diagnostics },
    signals: { enabled: false },
    ...overrides,
  };
}

async function createProtocolRuntimes() {
  const httpApp = rawnodeHttp({ profile: 'enterprise' });
  const ws = new SocketIOSkin(null, { profile: 'production' });
  const tcp = new SocketSkin({ profile: 'enterprise' });
  const udp = new UdpApp({ profile: 'production' });
  return { httpApp, ws, tcp, udp };
}

async function cleanupRuntimes(runtimes) {
  await Promise.allSettled([
    runtimes.httpApp?.close?.({ timeoutMs: 100 }),
    runtimes.ws?.close?.({ timeoutMs: 100 }),
    runtimes.tcp?.close?.({ timeoutMs: 100 }),
    runtimes.udp?.close?.({ timeoutMs: 100 }),
  ]);
}

test('provider normalizes compatibility aliases without hiding invalid profiles', async () => {
  const config = {
    get(key) {
      if (key !== 'unified') return undefined;
      return {
        profile: 'enterprise',
        provider: { failFast: true, doctorOnBoot: true },
        integration: { reuseProtocolRuntimes: false, registerHealth: false },
        health: { requireReady: true, name: 'network.unified' },
      };
    },
  };
  const settings = normalizeUnifiedProviderSettings(config, { environment: 'production' });
  assert.equal(settings.failFast, true);
  assert.equal(settings.integration.reuseWebSocketRuntime, false);
  assert.equal(settings.integration.reuseTcpRuntime, false);
  assert.equal(settings.integration.reuseUdpRuntime, false);
  assert.equal(settings.readiness.enabled, false);
  assert.equal(settings.readiness.requireListening, true);
  assert.equal(settings.readiness.name, 'network.unified');
  assert.equal(settings.diagnostics.doctorOnBoot, true);

  assert.throws(
    () => normalizeUnifiedProviderSettings({ get: () => ({ profile: 'typo-profile' }) }, { environment: 'production' }),
    (error) => error?.code === 'UNIFIED_PROFILE_INVALID',
  );
});

test('TLS files are loaded asynchronously and Buffers remain usable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-unified-provider-'));
  try {
    const keyPath = path.join(root, 'key.pem');
    const certPath = path.join(root, 'cert.pem');
    await writeFile(keyPath, 'not-a-real-key');
    await writeFile(certPath, 'not-a-real-cert');
    await chmod(keyPath, 0o600);
    await chmod(certPath, 0o600);

    const normalized = normalizeUnifiedProviderSettings({
      get: (key) => key === 'unified' ? {
        profile: 'enterprise',
        tls: { enabled: true, keyPath, certPath },
      } : undefined,
    }, { environment: 'production' });
    const prepared = await prepareUnifiedProviderSettings(normalized, { rootPath: root });
    assert.equal(Buffer.isBuffer(prepared.runtime.start.tls.options.key), true);
    assert.equal(Buffer.isBuffer(prepared.runtime.start.tls.options.cert), true);
    assert.equal(prepared.runtime.start.tls.options.key.toString(), 'not-a-real-key');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('provider reuses exact protocol runtimes and starts all protocols on one numeric port', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({ unified: unifiedConfig() });
  const readiness = new ReadinessRegistry();
  app.instance('app.readiness', readiness);
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);

  runtimes.httpApp.get('/provider-check', (_req, res) => res.type('text/plain').send('provider-ok'));

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();

  try {
    assert.strictEqual(app.resolve('unified.http'), runtimes.httpApp);
    assert.strictEqual(app.resolve('unified.ws'), runtimes.ws);
    assert.strictEqual(app.resolve('unified.tcp'), runtimes.tcp);
    assert.strictEqual(app.resolve('unified.udp'), runtimes.udp);

    const server = await provider.start();
    const addresses = server.addresses();
    assert.equal(addresses.sameNumericPort, true);
    assert.equal(addresses.tcp.port, addresses.udp.port);
    assert.equal((await provider.readiness()).ok, true);
    assert.equal(provider.providerMetrics().state, 'listening');

    const response = await request(addresses.http.port, '/provider-check');
    assert.equal(response.status, 200);
    assert.equal(response.body, 'provider-ok');
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }

  assert.equal(readiness.checks.size, 0);
});

test('active standalone listeners fail provider preflight before shared bind', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({ unified: unifiedConfig() });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);
  app.instance('http.server.manager', {
    listening: true,
    address: () => ({ address: '127.0.0.1', port: 3999 }),
  });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  try {
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_STANDALONE_LISTENER_CONFLICT'));
    await assert.rejects(provider.start(), (error) => error?.code === 'UNIFIED_START_PREFLIGHT_FAILED');
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }
});

test('non-fail-fast boot exposes degraded readiness instead of false healthy state', async () => {
  const app = new MiniApplication({
    unified: unifiedConfig({
      failFast: false,
      integration: { requireExistingRuntimes: true, requireHttpRuntime: true },
      diagnostics: { doctorOnBoot: true },
      readiness: { requireListening: false },
    }),
  });
  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();
  const health = await provider.readiness();
  assert.equal(health.ok, false);
  assert.equal(health.providerState, 'degraded');
  await provider.teardown();
});

test('configured standalone auto-start is rejected before any socket is opened', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({ unified: unifiedConfig() });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);
  app.instance('tcp.settings', { autoStart: true });
  app.instance('udp.settings', { autoListen: false });
  app.instance('ws.settings', { lifecycle: { autoAttachHttp: true } });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  try {
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    const conflict = report.errors.find((entry) => entry.code === 'UNIFIED_STANDALONE_AUTOSTART_CONFLICT');
    const conflictingSettings = conflict?.details?.settings?.map((entry) => entry.setting) || [];
    assert.ok(conflictingSettings.includes('TCP_AUTO_START'));
    assert.ok(conflictingSettings.includes('WS_AUTO_ATTACH_HTTP'));
    assert.equal(provider.health().addresses?.primary ?? null, null);
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }
});

test('strict production preflight rejects duplicate WebSocket upgrade ownership', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({
    environment: 'production',
    unified: unifiedConfig({
      strictConfig: true,
      integration: {
        requireExistingRuntimes: true,
        requireHttpRuntime: true,
        rejectStandaloneListeners: true,
      },
    }),
  });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);
  app.instance('http.server.settings', {
    profile: 'enterprise',
    autoStart: false,
    integration: { attachWebSocket: true },
  });
  app.instance('ws.settings', {
    profile: 'production',
    lifecycle: { autoAttachHttp: true },
  });
  app.instance('tcp.settings', { profile: 'enterprise', autoStart: false });
  app.instance('udp.settings', { profile: 'production', autoListen: false });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  try {
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    const conflicts = report.errors.filter((entry) => entry.code === 'UNIFIED_STANDALONE_AUTOSTART_CONFLICT');
    assert.equal(conflicts.length, 1);
    const settings = conflicts[0].details.settings.map((entry) => entry.setting);
    assert.ok(settings.includes('HTTP_ATTACH_WS'));
    assert.ok(settings.includes('WS_AUTO_ATTACH_HTTP'));
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }
});

test('strict provider rejects closing runtimes owned by lower-level service providers', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({
    environment: 'production',
    unified: unifiedConfig({
      strictConfig: true,
      lifecycle: { closeExternal: true },
      shutdown: { closeExternal: true },
    }),
  });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  try {
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_EXTERNAL_OWNERSHIP_INVERSION'));
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }
});

test('concurrent start and close calls are idempotent and external runtimes remain provider-owned', async () => {
  const runtimes = await createProtocolRuntimes();
  const closeCalls = { http: 0, websocket: 0, tcp: 0, udp: 0 };
  const originals = {
    http: runtimes.httpApp.close.bind(runtimes.httpApp),
    websocket: runtimes.ws.close.bind(runtimes.ws),
    tcp: runtimes.tcp.close.bind(runtimes.tcp),
    udp: runtimes.udp.close.bind(runtimes.udp),
  };
  runtimes.httpApp.close = async (...args) => { closeCalls.http++; return originals.http(...args); };
  runtimes.ws.close = async (...args) => { closeCalls.websocket++; return originals.websocket(...args); };
  runtimes.tcp.close = async (...args) => { closeCalls.tcp++; return originals.tcp(...args); };
  runtimes.udp.close = async (...args) => { closeCalls.udp++; return originals.udp(...args); };

  const app = new MiniApplication({ unified: unifiedConfig() });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();
  try {
    const [first, second] = await Promise.all([provider.start(), provider.start()]);
    assert.strictEqual(first, second);
    assert.equal(first.addresses().sameNumericPort, true);

    await Promise.all([provider.close(), provider.close()]);
    assert.equal(provider.providerMetrics().state, 'closed');
    assert.deepEqual(closeCalls, { http: 0, websocket: 0, tcp: 0, udp: 0 });
  } finally {
    // The protocol providers, not Unified, own these runtimes.
    await Promise.allSettled([
      originals.http({ timeoutMs: 100 }),
      originals.websocket({ timeoutMs: 100 }),
      originals.tcp({ timeoutMs: 100 }),
      originals.udp({ timeoutMs: 100 }),
    ]);
  }
});

test('TLS material loading enforces a hard byte ceiling', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-unified-provider-limit-'));
  try {
    const keyPath = path.join(root, 'key.pem');
    const certPath = path.join(root, 'cert.pem');
    await writeFile(keyPath, '0123456789abcdef');
    await writeFile(certPath, 'certificate');
    const normalized = normalizeUnifiedProviderSettings({
      get: (key) => key === 'unified' ? {
        profile: 'enterprise',
        tls: { enabled: true, keyPath, certPath, maxMaterialBytes: 8 },
      } : undefined,
    }, { environment: 'production' });
    await assert.rejects(
      prepareUnifiedProviderSettings(normalized, { rootPath: root }),
      (error) => error?.code === 'UNIFIED_TLS_FILE_TOO_LARGE',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('doctor rejects empty TLS material before attempting a secure bind', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-unified-provider-empty-tls-'));
  const runtimes = await createProtocolRuntimes();
  try {
    const keyPath = path.join(root, 'key.pem');
    const certPath = path.join(root, 'cert.pem');
    await writeFile(keyPath, '');
    await writeFile(certPath, '');
    await chmod(keyPath, 0o600);
    await chmod(certPath, 0o600);

    const app = new MiniApplication({
      unified: unifiedConfig({
        tls: {
          enabled: true,
          keyPath,
          certPath,
          alpnProtocols: ['http/1.1', 'rawnode-tcp/1'],
          unknownAlpn: 'reject',
        },
      }),
    });
    app.rootPath = root;
    app.instance('http.server.runtime', runtimes.httpApp);
    app.instance('ws', runtimes.ws);
    app.instance('tcp', runtimes.tcp);
    app.instance('udp', runtimes.udp);

    const provider = new UnifiedServerServiceProvider(app);
    provider.register();
    await provider.init();
    try {
      const report = await app.resolve('unified.doctor').run();
      assert.equal(report.ok, false);
      assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_TLS_MATERIAL_INCOMPLETE'));
    } finally {
      await provider.teardown();
    }
  } finally {
    await cleanupRuntimes(runtimes);
    await rm(root, { recursive: true, force: true });
  }
});

test('production doctor rejects profile drift in reused protocol runtimes', async () => {
  const runtimes = await createProtocolRuntimes();
  const app = new MiniApplication({
    environment: 'production',
    unified: unifiedConfig({
      strictConfig: true,
      integration: {
        requireExistingRuntimes: true,
        requireHttpRuntime: true,
        enforceProtocolProfiles: true,
      },
    }),
  });
  app.instance('http.server.runtime', runtimes.httpApp);
  app.instance('ws', runtimes.ws);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);
  app.instance('http.server.settings', { profile: 'enterprise', autoStart: false, integration: { attachWebSocket: false } });
  app.instance('ws.settings', { profile: 'compat', lifecycle: { autoAttachHttp: false } });
  app.instance('tcp.settings', { profile: 'enterprise', autoStart: false });
  app.instance('udp.settings', { profile: 'production', autoListen: false });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  try {
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    const mismatch = report.errors.find((entry) => entry.code === 'UNIFIED_PROTOCOL_PROFILE_MISMATCH');
    assert.equal(mismatch?.details?.protocol, 'websocket');
    assert.equal(mismatch?.details?.expected, 'production');
    assert.equal(mismatch?.details?.actual, 'compat');
  } finally {
    await provider.teardown();
    await cleanupRuntimes(runtimes);
  }
});
