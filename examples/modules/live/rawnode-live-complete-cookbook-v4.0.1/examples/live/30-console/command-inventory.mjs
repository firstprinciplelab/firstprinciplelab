'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../reference/console/commands/', import.meta.url));
const files = await readdir(root).catch(() => []);
const commands = [];

for (const file of files.filter((name) => /^Live.*Command\.js$/.test(name))) {
  const source = await readFile(path.join(root, file), 'utf8');
  const match = source.match(/signature\s*=\s*['"]([^'"]+)/);
  if (match) commands.push({ file, signature: match[1] });
}

commands.sort((left, right) => left.signature.localeCompare(right.signature));
process.stdout.write(`${JSON.stringify(commands, null, 2)}\n`);
