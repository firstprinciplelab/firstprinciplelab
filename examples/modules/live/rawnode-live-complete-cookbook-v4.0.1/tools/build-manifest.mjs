#!/usr/bin/env node
'use strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(process.argv[2] || new URL('..', import.meta.url).pathname);
const output = path.join(root, 'MANIFEST.json');
const ignored = new Set(['.git', '.rawnode', 'node_modules', 'MANIFEST.json']);
async function walk(directory, entries = []) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(item.name)) continue;
    const absolute = path.join(directory, item.name);
    if (item.isDirectory()) await walk(absolute, entries);
    else if (item.isFile()) {
      const bytes = await readFile(absolute);
      const information = await stat(absolute);
      entries.push({ path: path.relative(root, absolute).split(path.sep).join('/'), bytes: bytes.length, mode: information.mode & 0o777, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  }
  return entries;
}
const files = (await walk(root)).sort((a,b)=>a.path.localeCompare(b.path));
const manifest = { schemaVersion: 1, package: 'rawnode-live-complete-cookbook', version: '4.0.1-cookbook.1', generatedAt: new Date().toISOString(), zeroExternalDependencies: true, fileCount: files.length, totalBytes: files.reduce((sum,file)=>sum+file.bytes,0), files };
await writeFile(output, JSON.stringify(manifest,null,2)+'\n');
process.stdout.write(JSON.stringify({ ok:true, fileCount:manifest.fileCount, totalBytes:manifest.totalBytes, output:path.relative(root,output) })+'\n');
