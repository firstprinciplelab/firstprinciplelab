#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const baseline = path.resolve(process.env.RAWMONGO_BASELINE_ROOT || process.argv[3] || '');
if (!baseline || baseline === path.resolve('')) throw new Error('Set RAWMONGO_BASELINE_ROOT or pass the baseline directory.');
const before = await import(pathToFileURL(path.join(baseline, 'index.js')).href);
const after = await import(pathToFileURL(path.join(root, 'index.js')).href);
const missing = Object.keys(before).filter((name) => !(name in after));
assert.deepEqual(missing, [], `enterprise upgrade removed exports: ${missing.join(', ')}`);
assert.equal(typeof after.default, typeof before.default, 'default export type changed');
process.stdout.write(`Compatibility verified: all ${Object.keys(before).length} baseline root exports remain available; ${Object.keys(after).length - Object.keys(before).length} additive exports detected.\n`);
