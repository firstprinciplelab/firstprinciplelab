#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const inventory = JSON.parse(await readFile(path.join(root, 'validation/error-inventory.json'), 'utf8'));
const documentation = await readFile(path.join(root, 'docs/ERROR-MATRIX.md'), 'utf8');
const missing = inventory.errors.filter((entry) => !documentation.includes(`\`${entry.code}\``)).map((entry) => entry.code);
if (missing.length) {
  process.stderr.write(`${JSON.stringify({ ok: false, missing }, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, codes: inventory.errors.length })}\n`);
}
