#!/usr/bin/env node
'use strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const inventory = JSON.parse(await readFile(path.join(root, 'validation/event-inventory.json'), 'utf8'));
const documentation = await readFile(path.join(root, 'docs/EVENTS.md'), 'utf8');
const missing = inventory.uniqueEvents.filter((event) => !documentation.includes(`\`${event}\``));
if (missing.length) { process.stderr.write(`${JSON.stringify({ ok: false, missing }, null, 2)}\n`); process.exitCode = 1; }
else process.stdout.write(`${JSON.stringify({ ok: true, events: inventory.uniqueEvents.length, emissions: inventory.emissionCount })}\n`);
