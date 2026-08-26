#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const module = await import(`${pathToFileURL(path.join(root, 'index.mjs')).href}?manifest=${Date.now()}`);
const manifest = Object.fromEntries(Object.keys(module).sort().map((name) => [name, typeof module[name]]));
const output = path.resolve(process.argv[2] || path.join(root, 'tests/fixtures/public-surface.json'));
await writeFile(output, `${JSON.stringify({ schemaVersion: 1, exports: manifest }, null, 2)}\n`, 'utf8');
process.stdout.write(`${output}\n`);
