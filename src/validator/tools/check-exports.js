#!/usr/bin/env node
'use strict';

const { access, readFile } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');

function values(node, condition = null, output = []) {
  if (typeof node === 'string') output.push({ condition, value: node });
  else if (node && typeof node === 'object') for (const [key, value] of Object.entries(node)) values(value, key, output);
  return output;
}

async function main() {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const failures = [];
  const checked = [];
  for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
    for (const entry of values(definition)) {
      const absolute = path.resolve(root, entry.value);
      try { await access(absolute); checked.push({ subpath, ...entry, absolute }); }
      catch { failures.push(`${subpath} (${entry.condition || 'default'}) points to missing ${entry.value}`); }
    }
  }
  for (const entry of checked) {
    if (entry.condition === 'require') {
      try { require(entry.absolute); }
      catch (error) { failures.push(`require ${entry.subpath}: ${error.stack || error}`); }
    }
  }
  const executableImports = checked.filter((entry) =>
    entry.condition === 'import' &&
    !entry.subpath.includes('/worker') &&
    !entry.subpath.includes('/boot') &&
    !entry.subpath.includes('/assets')
  );
  for (const entry of executableImports) {
    try { await import(pathToFileURL(entry.absolute).href); }
    catch (error) { failures.push(`import ${entry.subpath}: ${error.stack || error}`); }
  }
  if (failures.length) {
    for (const failure of failures) process.stderr.write(`${failure}\n`);
    process.exitCode = 1;
  } else process.stdout.write(`Package exports: ${checked.length} targets exist; ${executableImports.length} ESM and ${checked.filter((e) => e.condition === 'require').length} CJS targets load\n`);
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
