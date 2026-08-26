#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Support from '../src/support/index.js';

const baseline = JSON.parse(await readFile(new URL('../tests/fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));
for (const name of baseline.exports) assert.ok(name in Support, `Missing v1 support export: ${name}`);
for (const [name, accessor] of Object.entries(baseline.facadeAccessors)) assert.equal(Support[name].accessor(), accessor, `${name} accessor changed`);
for (const method of baseline.pipelineMethods) assert.equal(typeof Support.Pipeline.prototype[method], 'function', `Pipeline.${method} is missing`);
for (const method of baseline.hashMethods) assert.equal(typeof Support.Hash[method], 'function', `Hash.${method} is missing`);
for (const method of baseline.jwtMethods) assert.equal(typeof Support.Jwt[method], 'function', `Jwt.${method} is missing`);

const record = await Support.Hash.make('compatibility-secret');
assert.match(record, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
assert.equal(await Support.Hash.check('compatibility-secret', record), true);
Support.Jwt.setSecret('compatibility-secret');
const token = Support.Jwt.sign({ sub: 'compatibility' });
assert.equal(Support.Jwt.verify(token).sub, 'compatibility');
process.stdout.write(`RawNode Support compatibility: OK (${baseline.exports.length} exports)\n`);
