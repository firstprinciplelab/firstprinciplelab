#!/usr/bin/env node
'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { buildTcpClientManifest, renderTcpClientManifestModule } from '../src/routes/tcp/TcpClientManifest.js';
import { buildUdpClientManifest, renderUdpClientManifestModule } from '../src/routes/udp/UdpClientManifest.js';

const protocol = String(readOption('protocol') || '').toLowerCase();
if (!['tcp', 'udp'].includes(protocol)) throw new Error('--protocol=tcp or --protocol=udp is required.');
const root = path.resolve(readOption('root') || process.cwd());
const bootstrap = path.resolve(root, readOption('bootstrap') || 'bootstrap/app.js');
const output = path.resolve(root, readOption('output') || `resources/generated/${protocol}-routes.js`);

const module = await import(pathToFileURL(bootstrap).href);
let app = module.default || module.app || module;
if (typeof app === 'function' && !app.resolve) app = await app();
if (typeof app.boot === 'function') await app.boot();
const manager = resolve(app, 'routes.manager') || resolve(app, 'routes');
if (!manager) throw new Error('RawNode route manager is not available from the supplied bootstrap module.');

const manifest = protocol === 'tcp'
  ? buildTcpClientManifest({ routeManager: manager, protocolVersion: readOption('version') || '1.0.0' })
  : buildUdpClientManifest({ routeManager: manager, protocolVersion: readOption('version') || '1.0.0' });
const source = protocol === 'tcp' ? renderTcpClientManifestModule(manifest) : renderUdpClientManifestModule(manifest);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, source, 'utf8');
console.log(JSON.stringify({ ok: true, protocol, output, routes: manifest.routes.length, fingerprint: manifest.fingerprint }, null, 2));
await app.close?.();

function resolve(app, key) { try { return app?.resolve?.(key) || null; } catch { return null; } }
function readOption(name) {
  const prefix = `--${name}=`;
  const item = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}
