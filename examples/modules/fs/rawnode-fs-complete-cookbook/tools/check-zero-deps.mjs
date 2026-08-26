#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';

const packages = ['package.json', 'vendor/rawnode-fs/package.json', 'vendor/rawnode-faker/package.json'];
const groups = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const failures = [];
for (const file of packages) {
  const pkg = JSON.parse(await readFile(file, 'utf8'));
  for (const group of groups) if (pkg[group] && Object.keys(pkg[group]).length) failures.push(`${file}: ${group}`);
}
if (failures.length) {
  process.stderr.write(`Zero-dependency contract violated: ${failures.join(', ')}\n`);
  process.exitCode = 2;
} else process.stdout.write(`Zero-dependency contract verified for ${packages.length} packages: OK\n`);
