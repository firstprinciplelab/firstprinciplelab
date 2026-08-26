#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const docs = await readFile(path.join(root, 'docs/API-REFERENCE.md'), 'utf8');
const inventory = JSON.parse(await readFile(path.join(root, 'validation/api-inventory.json'), 'utf8'));
const groups = [
  ['serverExports', inventory.serverExports],
  ['browserExports', inventory.browserExports],
  ['clientProtocolExports', inventory.clientProtocolExports],
  ['providerBindings', inventory.providerBindings],
  ['applicationHelpers', inventory.applicationHelpers],
  ['browserGlobals', inventory.browserGlobals.map((name) => `RawNode.${name}`)],
];
const missing = [];
for (const [group, values] of groups) {
  for (const value of values) if (!docs.includes(value)) missing.push({ group, value });
}
if (missing.length) {
  process.stderr.write(`${JSON.stringify({ ok: false, missing }, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, groups: Object.fromEntries(groups.map(([name, values]) => [name, values.length])) })}\n`);
}
