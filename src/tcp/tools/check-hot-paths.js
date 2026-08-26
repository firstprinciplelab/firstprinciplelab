#!/usr/bin/env node
'use strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const roots = ['client', 'cluster', 'core', 'flow', 'protocol', 'runtime', 'security', 'skins', 'utils'];
const forbidden = /\b(?:readFileSync|writeFileSync|appendFileSync|openSync|statSync|readdirSync|execSync|spawnSync)\b/;
async function walk(root, files = []) { for (const entry of await readdir(root, { withFileTypes: true })) { const absolute = path.join(root, entry.name); if (entry.isDirectory()) await walk(absolute, files); else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolute); } return files; }
const violations = [];
for (const root of roots) for (const file of await walk(root)) { const source = await readFile(file, 'utf8'); if (forbidden.test(source)) violations.push(file); }
if (violations.length) { process.stderr.write(`Synchronous hot-path APIs found:\n${violations.join('\n')}\n`); process.exitCode = 1; }
else process.stdout.write('Synchronous hot-path scan: OK\n');
