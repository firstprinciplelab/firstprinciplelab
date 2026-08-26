#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const packageJson = require('../package.json');
const root = path.resolve(__dirname, '..');

async function main() {
  const failures = [];
  let checked = 0;
  for (const [name, definition] of Object.entries(packageJson.exports || {})) {
    if (name === './package.json') {
      require(path.join(root, definition));
      checked++;
      continue;
    }
    const conditions = typeof definition === 'string' ? { require: definition } : definition;
    if (conditions.require) {
      try { require(path.join(root, conditions.require)); checked++; }
      catch (error) { failures.push({ name, condition: 'require', error }); }
    }
    if (conditions.import) {
      try { await import(pathToFileURL(path.join(root, conditions.import)).href); checked++; }
      catch (error) { failures.push({ name, condition: 'import', error }); }
    }
  }

  if (failures.length) {
    for (const failure of failures) {
      process.stderr.write(`${failure.name} (${failure.condition}): ${failure.error?.stack || failure.error}\n`);
    }
    process.exitCode = 1;
  } else process.stdout.write(`Validated ${checked} package export targets: OK\n`);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
