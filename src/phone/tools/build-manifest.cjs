#!/usr/bin/env node
'use strict';

(async () => {
  const { createHash } = require('node:crypto');
  const { readdir, readFile, stat, writeFile } = require('node:fs/promises');
  const path = require('node:path');

  const root = path.resolve(__dirname, '..');
  const output = path.join(root, 'MANIFEST.json');
  const ignoredDirectories = new Set(['node_modules', '.git', 'coverage']);
  const ignoredFiles = new Set(['MANIFEST.json', 'rawnode-phone-enterprise-full-code.txt']);

  async function walk(directory, files = []) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (ignoredDirectories.has(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join('/');
      if (entry.isDirectory()) await walk(absolute, files);
      else if (entry.isFile() && !ignoredFiles.has(relative) && !ignoredFiles.has(entry.name)) files.push({ absolute, relative });
    }
    return files;
  }

  const entries = [];
  let totalBytes = 0;
  for (const file of await walk(root)) {
    const bytes = await readFile(file.absolute);
    const metadata = await stat(file.absolute);
    totalBytes += bytes.length;
    entries.push({
      path: file.relative,
      bytes: bytes.length,
      mode: `0${(metadata.mode & 0o777).toString(8)}`,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }

  const manifest = {
    schemaVersion: 1,
    package: 'phone',
    version: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version,
    generatedAt: new Date().toISOString(),
    zeroDependencies: true,
    fileCount: entries.length,
    totalBytes,
    files: entries,
  };
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${output}\n`);
})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
