#!/usr/bin/env node
'use strict';
const modules = {
  '.': './index.js',
  './server': './core/Server.js',
  './secure-server': './core/SecureServer.js',
  './hybrid': './core/HybridServer.js',
  './secure-hybrid': './core/SecureHybridServer.js',
  './stream-adapter': './core/DuplexStreamAdapter.js',
  './core': './core/index.js',
  './client': './client/index.js',
  './secure-client': './client/SecureTcpClient.js',
  './rpc': './client/RpcClient.js',
  './socket': './skins/socket/index.js',
  './express': './skins/express/index.js',
  './protocol': './protocol/index.js',
  './cluster': './cluster/index.js',
  './flow': './flow/index.js',
  './runtime': './runtime/index.js',
  './contracts': './contracts/index.js',
  './security': './security/index.js',
  './observability': './observability/index.js',
  './config': './config/index.js',
  './integrations': './integrations/index.js',
  './provider': './integrations/TcpServiceProvider.js',
  './facade': './integrations/Facades/Tcp.js',
  './console': './console/index.js',
  './testing': './testing/index.js',
  './errors': './errors/index.js',
  './legacy': './client/framer.js',
};
const failures = [];
for (const [name, file] of Object.entries(modules)) { try { const value = await import(new URL(file, import.meta.url.replace('/tools/check-exports.js', '/')).href); if (!Object.keys(value).length) throw new Error('No exports'); } catch (error) { failures.push({ name, error }); } }
const root = await import(new URL('../index.js', import.meta.url));
for (const name of ['RawNodeServer', 'SecureRawNodeServer', 'SocketSkin', 'ExpressSkin', 'startCluster']) if (!(name in root)) failures.push({ name: '.', error: new Error(`Missing compatibility export ${name}`) });
if (failures.length) { for (const failure of failures) process.stderr.write(`${failure.name}: ${failure.error?.stack || failure.error}\n`); process.exitCode = 1; }
else process.stdout.write(`Validated ${Object.keys(modules).length} package export surfaces: OK\n`);
