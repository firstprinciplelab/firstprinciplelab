'use strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(process.argv[2] || 'public/assets/rawnode');
const entry = path.join(root, 'live.js');
await access(entry);
const visited = new Set();
async function inspect(file) {
  const absolute = path.resolve(file);
  if (visited.has(absolute)) return;
  visited.add(absolute);
  const source = await readFile(absolute, 'utf8');
  for (const match of source.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g)) {
    const resolved = path.resolve(path.dirname(absolute), match[1]);
    await access(resolved);
    await inspect(resolved);
  }
}
await inspect(entry);
process.stdout.write(`${JSON.stringify({ ok: true, root, modules: visited.size, entry: pathToFileURL(entry).href }, null, 2)}
`);
