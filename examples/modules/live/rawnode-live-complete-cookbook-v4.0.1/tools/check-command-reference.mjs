#!/usr/bin/env node
'use strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const inventory = JSON.parse(await readFile(path.join(root, 'validation/command-inventory.json'), 'utf8'));
const documentation = await readFile(path.join(root, 'docs/COMMANDS.md'), 'utf8');
const missing = inventory.commands.filter((entry) => !documentation.includes(`\`${entry.signature}\``)).map((entry) => entry.signature);
const missingOptions = [];
for (const entry of inventory.commands) for (const option of entry.options) if (!documentation.includes(`--${option}`)) missingOptions.push({ command: entry.command, option });
if (missing.length || missingOptions.length) { process.stderr.write(`${JSON.stringify({ ok: false, missing, missingOptions }, null, 2)}\n`); process.exitCode = 1; }
else process.stdout.write(`${JSON.stringify({ ok: true, commands: inventory.commands.length })}\n`);
