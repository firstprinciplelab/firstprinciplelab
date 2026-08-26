#!/usr/bin/env node
'use strict';

(async () => {

const { readdir, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, 'rawnode-phone-enterprise-full-code.txt'));
const ignored = new Set(['node_modules', '.git', 'coverage', 'rawnode-phone-enterprise-full-code.txt']);
async function walk(directory, files = []) {
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}
const chunks = [];
for (const file of await walk(root)) {
  if (file === output) continue;
  const relative = path.relative(root, file).split(path.sep).join('/');
  const bytes = await readFile(file);
  if (bytes.includes(0)) continue;
  chunks.push(`================================================\nFILE PATH: ./${relative}\n================================================\n\n${bytes.toString('utf8')}\n`);
}
await writeFile(output, chunks.join('\n'));
process.stdout.write(`${output}\n`);

})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
