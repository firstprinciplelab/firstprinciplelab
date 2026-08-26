'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = await import('../index.js');

test('retains the original public TCP exports', () => {
  for (const name of ['RawNodeServer', 'SecureRawNodeServer', 'SocketSkin', 'ExpressSkin', 'startCluster']) assert.ok(name in root, name);
  assert.equal(root.default, root.RawNodeServer);
});

test('publishes additive enterprise surfaces without dependencies', async () => {
  for (const name of ['TcpClient', 'SecureTcpClient', 'RpcClient', 'HybridServer', 'SecureHybridServer', 'TcpManager', 'TcpHarness', 'ProtocolNegotiator', 'MetricsRegistry']) assert.ok(name in root, name);
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, {});
  assert.deepEqual(pkg.optionalDependencies, {});
  assert.deepEqual(pkg.peerDependencies, {});
});
