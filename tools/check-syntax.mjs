#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { listRegularFiles } from './lib/release-utils.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = ['overlay', 'tools', 'tests'];
const failures = [];
let checked = 0;

for (const relativeRoot of roots) {
  const absoluteRoot = path.join(packageRoot, relativeRoot);
  for (const relative of await listRegularFiles(absoluteRoot)) {
    const absolute = path.join(absoluteRoot, relative);
    const display = path.posix.join(relativeRoot, relative.replaceAll('\\', '/'));
    if (relative.endsWith('.json')) {
      checked += 1;
      try {
        JSON.parse(await readFile(absolute, 'utf8'));
      } catch (error) {
        failures.push({ file: display, diagnostic: error.message });
      }
      continue;
    }
    if (!relative.endsWith('.js') && !relative.endsWith('.mjs') && display !== 'overlay/raw') {
      continue;
    }

    checked += 1;
    const result = spawnSync(process.execPath, ['--check', absolute], {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
    });
    if (result.error || result.status !== 0) {
      failures.push({
        file: display,
        diagnostic: String(result.stderr || result.error?.message || '').trim(),
      });
    }
  }
}

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${failure.file}\n${failure.diagnostic}\n`);
  }
  process.stderr.write(`Syntax validation failed for ${failures.length} of ${checked} files.\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Syntax and JSON validation passed for ${checked} files.\n`);
}
