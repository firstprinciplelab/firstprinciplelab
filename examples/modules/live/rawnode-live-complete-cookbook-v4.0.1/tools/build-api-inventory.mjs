#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const server = await import('#live');
const browser = await import('#rawnode-live/browser');
const clientProtocol = await import('#rawnode-live-protocol');
const providerSource = await readFile(path.join(root, 'vendor/rawnode-live/server/src/LiveServiceProvider.js'), 'utf8');
const browserSources = await Promise.all([
  'reference/browser/live.js',
  'reference/browser/rawnode-live-page.js',
  'reference/browser/rawnode-sdspa.js',
  'reference/browser/rawnode-reactive.js',
  'vendor/app/resources/assets/js/live/browser/LiveBrowserControlPlane.js',
].map((file) => readFile(path.join(root, file), 'utf8')));

const bindings = unique([
  ...Array.from(providerSource.matchAll(/app\.singleton\(\s*['"]([^'"]+)['"]/g), (match) => match[1]),
]);
const helpers = unique(Array.from(providerSource.matchAll(/app\.(live|liveComponent|livePages|livePage)\s*=/g), (match) => match[1]));
const browserGlobals = unique(browserSources.flatMap((source) => [
  ...Array.from(source.matchAll(/(?:window\.)?RawNode\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g), (match) => match[1]),
  ...Array.from(source.matchAll(/G\.RawNode\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g), (match) => match[1]),
]));

const inventory = {
  schemaVersion: 1,
  serverExports: Object.keys(server).sort(),
  browserExports: Object.keys(browser).sort(),
  clientProtocolExports: Object.keys(clientProtocol).sort(),
  providerBindings: bindings,
  applicationHelpers: helpers,
  browserGlobals,
};
const output = path.join(root, 'validation/api-inventory.json');
await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: path.relative(root, output), counts: {
  serverExports: inventory.serverExports.length,
  browserExports: inventory.browserExports.length,
  clientProtocolExports: inventory.clientProtocolExports.length,
  providerBindings: inventory.providerBindings.length,
  applicationHelpers: inventory.applicationHelpers.length,
  browserGlobals: inventory.browserGlobals.length,
} })}\n`);

function unique(values) { return Array.from(new Set(values.map(String))).sort(); }
