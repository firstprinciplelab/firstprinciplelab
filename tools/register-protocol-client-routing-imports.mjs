#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(readOption('root') || process.cwd());
const packageFile = path.join(root, 'package.json');
const source = await readFile(packageFile, 'utf8');
const pkg = JSON.parse(source);
pkg.imports ||= {};
const additions = {
  '#protocol-client-routing': './src/routes/client/index.js',
  '#protocol-client-routing/*': './src/routes/client/*',
  '#tcp-client-routing': './src/routes/client/tcp/index.js',
  '#tcp-client-routing/*': './src/routes/client/tcp/*',
  '#udp-client-routing': './src/routes/client/udp/index.js',
  '#udp-client-routing/*': './src/routes/client/udp/*',
  '#http-client-routing': './src/routes/client/http/index.js',
  '#http-client-routing/*': './src/routes/client/http/*',
};
for (const [key, value] of Object.entries(additions)) {
  if (pkg.imports[key] && pkg.imports[key] !== value) {
    throw new Error(`Package import '${key}' already points to '${pkg.imports[key]}'.`);
  }
  pkg.imports[key] = value;
}
await writeFile(packageFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ ok: true, packageFile, imports: additions }, null, 2));

function readOption(name) {
  const prefix = `--${name}=`;
  const item = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}
