#!/usr/bin/env node
'use strict';

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const candidates = [];
const commandDirectory = path.join(root, 'reference/console/commands');
for (const entry of await readdir(commandDirectory, { withFileTypes: true })) {
  if (entry.isFile() && (/^Live.*Command\.js$/.test(entry.name) || entry.name === 'MakeLiveCommand.js')) candidates.push(path.join(commandDirectory, entry.name));
}
for (const name of ['LiveDoctorCommand.js', 'LivePageDoctorCommand.js', 'LivePageInstallCommand.js']) {
  const file = path.join(root, 'vendor/rawnode-live/server/src/console', name);
  candidates.push(file);
}
const bySignature = new Map();
for (const file of candidates) {
  const source = await readFile(file, 'utf8');
  const signature = source.match(/(?:signature\s*=|static\s+signature\s*=)\s*['"]([^'"]+)['"]/)?.[1];
  if (!signature) continue;
  const description = source.match(/(?:description\s*=|static\s+description\s*=)\s*['"]([^'"]+)['"]/)?.[1] || '';
  const flags = new Set([
    ...Array.from(source.matchAll(/flag(?:On|Value)\(\s*flags\s*,\s*['"]([^'"]+)['"]/g), (match) => match[1]),
    ...Array.from(source.matchAll(/--(?:no-)?([a-z0-9][a-z0-9-]*)/gi), (match) => match[1]),
  ]);
  const services = new Set([
    ...(source.includes('resolveLive(') ? ['live'] : []),
    ...Array.from(source.matchAll(/safeResolve\(\s*this\.app\s*,\s*['"]([^'"]+)['"]/g), (match) => match[1]),
    ...Array.from(source.matchAll(/this\.app\.resolve\(\s*['"]([^'"]+)['"]/g), (match) => match[1]),
  ]);
  const args = Array.from(signature.matchAll(/\{([^}]+)\}/g), (match) => match[1]);
  const record = {
    signature,
    command: signature.split(/\s+/)[0],
    description,
    arguments: args,
    options: Array.from(flags).sort(),
    json: flags.has('json'),
    services: Array.from(services).sort(),
    bootProfile: signature.startsWith('serve') ? 'server' : 'finite',
    sources: [path.relative(root, file).split(path.sep).join('/')],
  };
  const existing = bySignature.get(signature);
  if (existing) existing.sources.push(...record.sources);
  else bySignature.set(signature, record);
}
const commands = Array.from(bySignature.values()).sort((left, right) => left.command.localeCompare(right.command));
const inventory = { schemaVersion: 1, count: commands.length, commands };
const output = path.join(root, 'validation/command-inventory.json');
await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: path.relative(root, output), commands: commands.length })}\n`);
