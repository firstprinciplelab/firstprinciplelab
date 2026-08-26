#!/usr/bin/env node
'use strict';

const { createHash } = require('node:crypto');
const { readFile, writeFile, readdir, stat } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outputPath = path.join(root, 'MANIFEST.json');
const packageJson = require('../package.json');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json']);

async function walk(absolute, output = []) {
  const information = await stat(absolute);
  if (information.isFile()) {
    if (!ignored.has(path.basename(absolute))) output.push(absolute);
    return output;
  }

  for (const entry of await readdir(absolute, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const child = path.join(absolute, entry.name);
    if (entry.isDirectory()) await walk(child, output);
    else if (entry.isFile()) output.push(child);
  }
  return output;
}

async function distributableFiles() {
  const files = [path.join(root, 'package.json')];
  for (const entry of packageJson.files || []) {
    if (entry === 'MANIFEST.json') continue;
    const absolute = path.join(root, entry);
    try {
      await walk(absolute, files);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  return Array.from(new Set(files)).sort();
}

async function generate() {
  const files = await distributableFiles();
  const entries = [];
  for (const absolute of files) {
    const contents = await readFile(absolute);
    entries.push({
      path: path.relative(root, absolute).split(path.sep).join('/'),
      bytes: contents.byteLength,
      sha256: createHash('sha256').update(contents).digest('hex'),
    });
  }
  return {
    schemaVersion: 1,
    scope: 'npm-distribution',
    package: packageJson.name,
    version: packageJson.version,
    entries,
  };
}

async function main() {
  const generated = await generate();
  if (process.argv.includes('--verify')) {
    let existing;
    try { existing = JSON.parse(await readFile(outputPath, 'utf8')); }
    catch (error) {
      process.stderr.write(`Manifest unavailable: ${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    if (JSON.stringify(existing) !== JSON.stringify(generated)) {
      process.stderr.write('MANIFEST.json does not match the current distributable package contents\n');
      process.exitCode = 1;
    } else process.stdout.write(`Verified ${generated.entries.length} distributable manifest entries: OK\n`);
  } else {
    await writeFile(outputPath, `${JSON.stringify(generated, null, 2)}\n`);
    process.stdout.write(`Wrote ${generated.entries.length} distributable manifest entries\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
