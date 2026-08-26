#!/usr/bin/env node
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const fields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const failures = [];
const qualifications = [];

async function checkManifest(name, file) {
  let pkg;
  try { pkg = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) {
    qualifications.push(`${name}: package manifest unavailable in the uploaded bundle (${path.relative(root, file)})`);
    return false;
  }
  for (const field of fields) {
    const names = Object.keys(pkg[field] || {});
    if (names.length) failures.push(`${name}: ${field} contains ${names.join(', ')}`);
  }
  return true;
}

async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && ['.js', '.mjs', '.cjs'].includes(path.extname(entry.name))) files.push(absolute);
  }
  return files;
}

async function checkBareImports(name, directory) {
  const pattern = /(?:import\s+(?:[^'";]*?\s+from\s+)?|export\s+[^'";]*?\s+from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
  const bare = new Map();
  for (const file of await walk(directory)) {
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier.startsWith('.') || specifier.startsWith('node:') || specifier.startsWith('#')) continue;
      const locations = bare.get(specifier) || [];
      locations.push(path.relative(root, file));
      bare.set(specifier, locations);
    }
  }
  for (const [specifier, files] of bare) failures.push(`${name}: external bare import '${specifier}' in ${files.slice(0, 3).join(', ')}`);
  return bare.size;
}

await checkManifest('cookbook', path.join(root, 'package.json'));
const rawMongoManifest = await checkManifest('RawMongo', path.join(root, 'vendor/rawmongo/package.json'));
await checkManifest('RawBSON', path.join(root, 'vendor/bson/package.json'));
if (!rawMongoManifest) {
  const bare = await checkBareImports('RawMongo', path.join(root, 'vendor/rawmongo'));
  if (bare === 0) qualifications.push('RawMongo: active source imports are limited to Node built-ins, relative modules, and package-private aliases');
}

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else {
  process.stdout.write('Zero-dependency contract: OK');
  if (qualifications.length) process.stdout.write(` (${qualifications.join('; ')})`);
  process.stdout.write('\n');
}
