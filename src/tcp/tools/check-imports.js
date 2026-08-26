#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const roots = ['client', 'cluster', 'config', 'console', 'contracts', 'core', 'errors', 'flow', 'integrations', 'observability', 'protocol', 'runtime', 'security', 'skins', 'testing', 'utils'];
async function walk(root, files = []) { for (const entry of await readdir(root, { withFileTypes: true })) { const absolute = path.join(root, entry.name); if (entry.isDirectory()) await walk(absolute, files); else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.includes('-worker')) files.push(absolute); } return files; }
const files = [path.resolve('index.js')];
for (const root of roots) files.push(...await walk(path.resolve(root)));
const failures = [];
for (const file of files) { try { await import(pathToFileURL(file).href); } catch (error) { failures.push({ file, error }); } }
if (failures.length) { for (const failure of failures) process.stderr.write(`${path.relative(process.cwd(), failure.file)}\n${failure.error?.stack || failure.error}\n`); process.exitCode = 1; }
else process.stdout.write(`Imported ${files.length} runtime modules: OK\n`);
