'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && entry.name.endsWith('.js')) output.push(absolute);
  }
  return output;
}

test('command handlers do not call full application boot or own process exit', async () => {
  const files = await walk(path.join(root, 'src/console/commands'));
  const failures = [];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    if (/\b(?:app|this\.app)\.boot\s*\(/.test(source)) failures.push(`${path.relative(root, file)} calls app.boot()`);
    if (/\bprocess\.(?:exit|exitCode)\b/.test(source)) failures.push(`${path.relative(root, file)} owns process exit`);
  }
  assert.deepEqual(failures, []);
});

test('raw executable awaits the process-owning launcher', async () => {
  const source = await readFile(path.join(root, 'raw'), 'utf8');
  assert.match(source, /await\s+runConsole\s*\(/);
  assert.doesNotMatch(source, /new\s+Kernel\s*\(/);
});
