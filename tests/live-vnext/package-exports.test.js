'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LivePublishAssetsCommand } from '../../src/console/commands/LivePublishAssetsCommand.js';

test('RawNode Live package subpaths resolve through the canonical exports', async () => {
  const live = await import('rawnode/live');
  const protocol = await import('rawnode/live/protocol');
  const client = await import('rawnode/live/client');
  const configuration = await import('rawnode/live/config');
  const browser = await import('rawnode/live/browser');
  const props = await import('rawnode/live/props');
  const tree = await import('rawnode/live/tree');

  assert.equal(typeof live.LiveRuntime, 'function');
  assert.equal(typeof live.LiveOperationLedger, 'function');
  assert.equal(protocol.LIVE_PROTOCOL_VERSION, 3);
  assert.equal(typeof client.LiveClientTransport, 'function');
  assert.equal(typeof configuration.default, 'object');
  assert.equal(typeof browser.LiveBrowserControlPlane, 'function');
  assert.equal(browser.RAWNODE_LIVE_BROWSER_VERSION, '5.0.0');
  assert.equal(typeof props.LivePropsResolver, 'function');
  assert.equal(typeof props.prop, 'function');
  assert.equal(typeof tree.LiveComponentTreeRegistry, 'function');
});

test('browser import map exposes canonical Live vNext aliases without replacing Reactive #live', async () => {
  const module = await import(new URL('../../config/importmap.js', import.meta.url));
  const imports = module.imports || module.default?.imports || module.default;
  assert.equal(imports['#live'], '/assets/js/reactive/live/index.js');
  assert.equal(imports['#rawsocket-client'], '/assets/js/rawnode-ws/client/index.js');
  assert.equal(imports['#rawnode-live'], '/assets/js/live/transport/LiveClientTransport.js');
  assert.equal(imports['#rawnode-live/'], '/assets/js/live/');
  assert.equal(imports['#rawnode-live-protocol'], '/assets/js/live/protocol/LiveProtocolClient.js');
  assert.equal(imports['#rawnode-live/browser'], '/assets/js/live/browser/index.js');
  assert.equal(imports['#directives'], '/assets/js/reactive/directives/directives.js');
  assert.equal(imports['#reactive-live-dom'], '/assets/js/reactive/live/liveDomAdapter.js');
});

test('live:publish-assets emits a self-contained Live and RawSocketClient module graph', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-live-publish-'));
  const previousArgv = process.argv;
  try {
    const js = path.join(root, 'resources', 'assets', 'js');
    await mkdir(path.join(js, 'live', 'transport'), { recursive: true });
    await mkdir(path.join(js, 'live', 'protocol'), { recursive: true });
    await mkdir(path.join(js, 'rawnode-ws', 'client', 'routing'), { recursive: true });
    await writeFile(path.join(js, 'live.js'), "import './live/transport/LiveClientTransport.js';\n");
    await writeFile(path.join(js, 'live', 'transport', 'LiveClientTransport.js'), "import '../../rawnode-ws/client/index.js';\n");
    await writeFile(path.join(js, 'live', 'protocol', 'LiveProtocolClient.js'), "export const version = 3;\n");
    await writeFile(path.join(js, 'rawnode-ws', 'client', 'index.js'), "export * from './routing/index.js';\n");
    await writeFile(path.join(js, 'rawnode-ws', 'client', 'routing', 'index.js'), "export const routing = true;\n");

    const app = {
      rootPath: root,
      resolve(key) {
        if (key === 'live' || key === 'live.runtime') {
          return { manifest: () => ({ protocol: { version: 3 } }) };
        }
        return null;
      },
      singleton() {},
    };
    process.argv = ['node', 'raw', 'live:publish-assets', '--json'];
    const command = new LivePublishAssetsCommand(app);
    const result = await command.handle();
    assert.equal(result.ok, true);

    const published = path.join(root, 'public', 'assets', 'rawnode');
    assert.match(await readFile(path.join(published, 'live.js'), 'utf8'), /LiveClientTransport/);
    assert.match(await readFile(path.join(published, 'live', 'transport', 'LiveClientTransport.js'), 'utf8'), /rawnode-ws/);
    assert.match(await readFile(path.join(published, 'rawnode-ws', 'client', 'index.js'), 'utf8'), /routing/);
    assert.equal(result.manifest.protocolVersion, 3);
    assert.ok(result.manifest.assets.some((asset) => asset.name === 'rawnode-ws/client/routing/index.js'));
  } finally {
    process.argv = previousArgv;
    await rm(root, { recursive: true, force: true });
  }
});

