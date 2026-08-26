#!/usr/bin/env node
'use strict';
import importMap, { imports } from '../reference/config/importmap.js';
const required = ['#reactivity', '#dom', '#domx', '#ws', '#rawnode-live', '#rawnode-live/', '#rawnode-live-browser', '#rawnode-live/browser', '#rawnode-live-protocol'];
const missing = required.filter((key) => !Object.prototype.hasOwnProperty.call(imports, key));
const invalidPrefixes = Object.entries(imports).filter(([key, value]) => key.endsWith('/') && !String(value).endsWith('/'));
if (missing.length || invalidPrefixes.length || importMap.imports !== imports) {
  process.stderr.write(JSON.stringify({ ok: false, missing, invalidPrefixes }, null, 2) + '\n');
  process.exitCode = 1;
} else process.stdout.write(JSON.stringify({ ok: true, imports: Object.keys(imports).length, required: required.length }) + '\n');
