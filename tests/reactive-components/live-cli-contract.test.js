'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';

import {
  ReactiveComponent,
  ReactiveComponentRegistry,
} from '../../resources/assets/js/reactive/component/client/index.js';
import {
  LiveClientComponent,
  getLiveClientBridgeHub,
} from '../../resources/assets/js/reactive/live/index.js';
import {
  createReactiveComponentDomHarness,
} from '../../resources/assets/js/reactive/testing/ReactiveComponentDomHarness.js';
import {
  scaffoldReactiveComponent,
  normalizeIdentity,
} from '../../src/console/generation/ReactiveComponentScaffolder.js';
import importMap, { imports } from '../../config/importmap.js';

async function liveFixture(t) {
  const dom = createReactiveComponentDomHarness();
  const registry = new ReactiveComponentRegistry({ development: true });
  const previousRawNode = globalThis.RawNode;
  t.after(async () => {
    await registry.close({ reason: 'test' });
    if (previousRawNode === undefined) delete globalThis.RawNode;
    else globalThis.RawNode = previousRawNode;
    dom.restore();
  });
  return { dom, registry };
}

function liveTree(dom) {
  const server = dom.createElement('section', {
    'raw-live': '',
    'raw-name': 'paired-counter',
    'raw-snapshot': '{"state":{"count":5},"rev":1}',
    'raw-signature': 'server-signature',
    'data-rn-cid': 'server-counter-1',
  });
  const client = dom.createElement('div', {
    'raw-ignore': '',
    'data-rn-component': 'paired-counter-client',
  });
  server.appendChild(client);
  dom.document.body.appendChild(server);
  return { server, client };
}

class TestLiveClient extends LiveClientComponent {
  static key = 'paired-counter-client';
  static serverComponent = 'paired-counter';
  static serverActions = ['increment'];
  static actions = ['incrementServer'];

  state() {
    return { revision: null, reconciliations: 0 };
  }

  async incrementServer() {
    return await this.serverAction('increment');
  }

  reconcileServer(response) {
    this.state.revision = response?.snapshot?.rev ?? null;
    this.state.reconciliations += 1;
  }

  render() {
    return this.host.ownerDocument.createElement('aside');
  }
}

function fakeLiveEngine(dom, options = {}) {
  let sequence = 0;
  return {
    calls: [],
    connectionState() { return options.connectionState || 'hot'; },
    call(root, action, params) {
      const renderId = `render-${++sequence}`;
      this.calls.push({ root, action, params, renderId });
      root.setAttribute('data-pending-id', renderId);
      dom.document.dispatchEvent(new CustomEvent('raw:live:action', {
        detail: {
          cid: root.getAttribute('data-rn-cid'),
          action,
          renderId,
        },
      }));
      return options.accepted !== false;
    },
  };
}

test('28 Live bridge invokes the existing RawNode.Live engine and reconciles a server patch', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const { server, client } = liveTree(dom);
  const engine = fakeLiveEngine(dom);
  globalThis.RawNode = { Live: engine };
  registry.register(TestLiveClient);
  const instance = await registry.mount('paired-counter-client', client);

  const operation = instance.incrementServer();
  const renderId = engine.calls[0].renderId;
  dom.document.dispatchEvent(new CustomEvent('raw:live:ack', {
    detail: { renderId, ok: true },
  }));
  dom.document.dispatchEvent(new CustomEvent('raw:live:response', {
    detail: { renderId, snapshot: { rev: 2 } },
  }));
  dom.document.dispatchEvent(new CustomEvent('raw:after-update', {
    detail: {
      cid: 'server-counter-1',
      component: server,
      response: { renderId, snapshot: { rev: 2 } },
    },
  }));

  const result = await operation;
  assert.equal(engine.calls.length, 1);
  assert.equal(engine.calls[0].action, 'increment');
  assert.equal(result.response.snapshot.rev, 2);
  assert.equal(instance.state.revision, 2);
  assert.equal(instance.state.reconciliations, 1);
  assert.equal(registry.metrics().counters.serverPatchReconciliations, 1);
});

test('29 Live bridge rejects arbitrary server actions and requires a server signature', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const { server, client } = liveTree(dom);
  const engine = fakeLiveEngine(dom);
  globalThis.RawNode = { Live: engine };
  registry.register(TestLiveClient);
  const instance = await registry.mount('paired-counter-client', client);

  await assert.rejects(instance.serverAction('deleteEverything'), /not exposed/);
  server.removeAttribute('raw-signature');
  await assert.rejects(instance.serverAction('increment'), /signed snapshot/);
  assert.equal(engine.calls.length, 0);
});

test('30 Live acknowledgement timeout is bounded and clears pending state', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const { client } = liveTree(dom);
  globalThis.RawNode = { Live: fakeLiveEngine(dom) };
  registry.register(TestLiveClient);
  const instance = await registry.mount('paired-counter-client', client);

  await assert.rejects(
    instance.serverAction('increment', [], { timeoutMs: 100 }),
    (error) => error?.code === 'LIVE_CLIENT_ACK_TIMEOUT',
  );
  assert.equal(instance.live.pending(), false);
  assert.equal(registry.metrics().counters.liveAckTimeouts, 1);
});

test('31 Live reconnect handling installs one global listener set', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const first = liveTree(dom);
  const secondServer = dom.createElement('section', {
    'raw-live': '',
    'raw-name': 'paired-counter',
    'raw-snapshot': '{"state":{"count":5},"rev":1}',
    'raw-signature': 'server-signature',
    'data-rn-cid': 'server-counter-2',
  });
  const secondClient = dom.createElement('div');
  secondServer.appendChild(secondClient);
  dom.document.body.appendChild(secondServer);
  globalThis.RawNode = { Live: fakeLiveEngine(dom) };
  registry.register(TestLiveClient);

  const one = await registry.mount('paired-counter-client', first.client);
  const hub = getLiveClientBridgeHub();
  const listenerCount = hub.listeners.length;
  const two = await registry.mount('paired-counter-client', secondClient);
  assert.equal(hub.listeners.length, listenerCount);

  dom.document.dispatchEvent(new CustomEvent('raw:connected', { detail: { recovered: true } }));
  assert.equal(one.live.connection(), 'connected');
  assert.equal(two.live.connection(), 'connected');
  assert.equal(registry.metrics().counters.liveReconnects, 2);
});

test('32 import map exposes canonical component and Live aliases', () => {
  assert.equal(imports['#reactive/component'], '/assets/js/reactive/component/index.js');
  assert.equal(imports['#reactive/component/'], '/assets/js/reactive/component/');
  assert.equal(imports['#reactive/live'], '/assets/js/reactive/live/index.js');
  assert.equal(imports['#reactive/live/'], '/assets/js/reactive/live/');
  assert.equal(imports['#reactive-components'], '/assets/js/app/components/reactive/index.js');
  assert.equal(imports['#reactive-components/'], '/assets/js/app/components/reactive/');
  assert.equal(importMap['#reactive/component'], imports['#reactive/component']);
});

test('33 package component and Live surfaces export the additive APIs', async () => {
  const componentApi = await import('../../resources/assets/js/reactive/component/index.js');
  const liveApi = await import('../../resources/assets/js/reactive/live/index.js');
  assert.equal(typeof componentApi.ReactiveComponent, 'function');
  assert.equal(typeof componentApi.defineComponent, 'function');
  assert.equal(typeof componentApi.reactiveComponents.mountAll, 'function');
  assert.equal(typeof liveApi.LiveClientBridge, 'function');
  assert.equal(typeof liveApi.LiveClientComponent, 'function');
});

test('34 registry metadata, unregister, and callable metrics APIs are available', async (t) => {
  const { dom, registry } = await liveFixture(t);
  class MetadataComponent extends ReactiveComponent {
    static key = 'metadata';
    static aliases = ['meta'];
    static actions = ['save'];
    static metadata = { group: 'test' };
    state() { return {}; }
    save() {}
    render() { return this.host.ownerDocument.createElement('div'); }
  }
  registry.register(MetadataComponent);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  await registry.mount('meta', host);
  const metadata = registry.metadata('metadata');
  assert.deepEqual(metadata.actions, ['save']);
  assert.deepEqual(metadata.aliases, ['meta']);
  assert.equal(registry.metrics().activeInstances, 1);
  assert.equal(await registry.unregister('metadata'), true);
  assert.equal(registry.has('metadata'), false);
  assert.equal(registry.instancesById.size, 0);
});

async function withTemporaryRoot(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-reactive-scaffold-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function exists(file) {
  try { return (await stat(file)).isFile(); }
  catch { return false; }
}

test('35 CLI pure-client generation creates the component and view', async (t) => {
  const root = await withTemporaryRoot(t);
  const result = await scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter' });
  assert.equal(result.mode, 'client');
  assert.equal(await exists(path.join(root, 'resources/assets/js/app/components/reactive/Counter.js')), true);
  assert.equal(await exists(path.join(root, 'resources/views/reactive/counter.rnv')), true);
  const source = await readFile(path.join(root, 'resources/assets/js/app/components/reactive/Counter.js'), 'utf8');
  assert.match(source, /extends ReactiveComponent/);
  assert.match(source, /static actions/);
});

test('36 CLI paired generation creates server, view, and client companion', async (t) => {
  const root = await withTemporaryRoot(t);
  const result = await scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter', paired: true });
  assert.equal(result.mode, 'paired');
  assert.equal(await exists(path.join(root, 'app/Http/Live/Counter.js')), true);
  assert.equal(await exists(path.join(root, 'resources/views/live/counter.rnv')), true);
  assert.equal(await exists(path.join(root, 'resources/assets/js/live/components/CounterClient.js')), true);
  const companion = await readFile(path.join(root, 'resources/assets/js/live/components/CounterClient.js'), 'utf8');
  assert.match(companion, /extends LiveClientComponent/);
  assert.match(companion, /serverActions/);
});

test('37 CLI dry-run reports deterministic output without writing files', async (t) => {
  const root = await withTemporaryRoot(t);
  const result = await scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter', dryRun: true });
  assert.equal(result.dryRun, true);
  assert.equal(result.files.length, 2);
  assert.equal(await exists(path.join(root, 'resources/assets/js/app/components/reactive/Counter.js')), false);
});

test('38 CLI force protection refuses overwrite unless explicitly enabled', async (t) => {
  const root = await withTemporaryRoot(t);
  await scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter' });
  await assert.rejects(
    scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter' }),
    (error) => error?.code === 'REACTIVE_SCAFFOLD_EXISTS',
  );
  const result = await scaffoldReactiveComponent({ root, name: 'Counter', template: 'counter', force: true });
  assert.equal(result.files.every((file) => file.action === 'replace'), true);
});

test('39 CLI nested names remain inside deterministic directories', async (t) => {
  const root = await withTemporaryRoot(t);
  const identity = normalizeIdentity('Admin/Billing/Counter');
  assert.equal(identity.key, 'admin.billing.counter');
  await scaffoldReactiveComponent({ root, name: 'Admin/Billing/Counter', template: 'counter' });
  assert.equal(await exists(path.join(root, 'resources/assets/js/app/components/reactive/Admin/Billing/Counter.js')), true);
  assert.equal(await exists(path.join(root, 'resources/views/reactive/admin/billing/counter.rnv')), true);
  assert.throws(() => normalizeIdentity('../Unsafe'), /Unsafe or invalid/);
});

test('40 all scaffold templates are supported without external dependencies', async (t) => {
  const root = await withTemporaryRoot(t);
  for (const template of ['blank', 'counter', 'list', 'form', 'chat']) {
    const result = await scaffoldReactiveComponent({
      root,
      name: `Examples/${template}`,
      template,
      dryRun: true,
    });
    assert.equal(result.template, template);
  }
});

test('41 auto-registration and route patches are idempotent', async (t) => {
  const root = await withTemporaryRoot(t);
  await scaffoldReactiveComponent({
    root,
    name: 'Counter',
    template: 'counter',
    autoRegister: true,
    route: true,
    path: '/examples/counter',
  });
  const index = await readFile(path.join(root, 'resources/assets/js/app/components/reactive/index.js'), 'utf8');
  const routes = await readFile(path.join(root, 'routes/web.js'), 'utf8');
  assert.equal((index.match(/reactiveComponents\.register\(Counter\)/g) || []).length, 1);
  assert.equal((routes.match(/RawNode reactive component route: counter/g) || []).length, 1);
});

test('42 generated package preserves the zero-dependency contract', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../resources/assets/js/reactive/package.json', import.meta.url), 'utf8'));
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.deepEqual(manifest[field] || {}, {});
  }
});

test('45 every generated JavaScript scaffold parses for all templates and paired mode', async (t) => {
  const root = await withTemporaryRoot(t);

  for (const template of ['blank', 'counter', 'list', 'form', 'chat']) {
    await scaffoldReactiveComponent({
      root,
      name: `Generated/${template}`,
      template,
      autoRegister: true,
      route: true,
      path: `/generated/${template}`,
    });
  }

  await scaffoldReactiveComponent({
    root,
    name: 'Generated/PairedCounter',
    template: 'counter',
    paired: true,
    autoRegister: true,
  });

  const files = await collectJavaScript(root);
  assert.ok(files.length >= 8);
  for (const file of files) {
    const result = await syntaxCheck(file);
    assert.equal(result.code, 0, `${path.relative(root, file)}\n${result.stderr}`);
  }
});

test('46 Live bridge rejects prototype-polluting action payloads before transmission', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const { client } = liveTree(dom);
  const engine = fakeLiveEngine(dom);
  globalThis.RawNode = { Live: engine };
  registry.register(TestLiveClient);
  const instance = await registry.mount('paired-counter-client', client);
  const unsafe = JSON.parse('{"__proto__":{"polluted":true}}');

  await assert.rejects(
    instance.serverAction('increment', [unsafe]),
    (error) => error?.code === 'REACTIVE_COMPONENT_UNSAFE_KEY',
  );
  assert.equal(engine.calls.length, 0);
  assert.equal({}.polluted, undefined);
});

async function collectJavaScript(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectJavaScript(absolute, output);
    else if (entry.isFile() && /\.(?:js|mjs|cjs)$/i.test(entry.name)) output.push(absolute);
  }
  return output.sort();
}

function syntaxCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ code: 1, stderr: error.stack || String(error) }));
    child.once('close', (code) => resolve({ code, stderr }));
  });
}

test('50 a synchronously rejected Live call clears bridge bookkeeping without an orphaned promise', async (t) => {
  const { dom, registry } = await liveFixture(t);
  const { client } = liveTree(dom);
  const engine = fakeLiveEngine(dom, { accepted: false });
  globalThis.RawNode = { Live: engine };
  registry.register(TestLiveClient);
  const instance = await registry.mount('paired-counter-client', client);

  await assert.rejects(
    instance.serverAction('increment'),
    (error) => error?.code === 'LIVE_CLIENT_CALL_REJECTED',
  );
  assert.equal(instance.live.pending(), false);
  assert.equal(instance.live._operations.size, 0);
  assert.equal(instance.live._operationOrder.length, 0);
});
