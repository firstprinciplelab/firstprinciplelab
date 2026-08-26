#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { ClientProtocolManifest } from '../src/routes/client/core/ClientProtocolManifest.js';

const root = path.resolve(readOption('root') || process.cwd());
const results = [];
for (const protocol of ['tcp', 'udp']) {
  const file = path.resolve(root, readOption(protocol) || `resources/generated/${protocol}-routes.js`);
  try {
    const module = await import(`${pathToFileURL(file).href}?doctor=${Date.now()}`);
    const manifest = new ClientProtocolManifest(module.default || module, { protocol });
    results.push({ protocol, ok: true, file, routes: manifest.routes.length, fingerprint: manifest.fingerprint, protocolVersion: manifest.protocolVersion });
  } catch (error) {
    results.push({ protocol, ok: false, file, code: error.code || null, message: error.message });
  }
}
const ok = results.every((item) => item.ok);
console.log(JSON.stringify({ ok, results }, null, 2));
if (!ok) process.exitCode = 1;

function readOption(name) {
  const prefix = `--${name}=`;
  const item = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}
