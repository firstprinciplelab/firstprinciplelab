#!/usr/bin/env node
'use strict';

(async () => {
  const { access, readFile } = require('node:fs/promises');
  const path = require('node:path');
  const { pathToFileURL } = require('node:url');
  const { createRequire } = require('node:module');

  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const requireFromRoot = createRequire(path.join(root, 'package.json'));
  const failures = [];
  let checked = 0;

  async function checkTarget(subpath, condition, target) {
    if (typeof target !== 'string' || !target.startsWith('./')) return;
    const absolute = path.join(root, target);
    try { await access(absolute); }
    catch { failures.push(`${subpath} (${condition}) missing: ${target}`); return; }
    checked++;
    try {
      if (condition === 'import') await import(`${pathToFileURL(absolute).href}?export-check=${Date.now()}-${checked}`);
      if (condition === 'require') requireFromRoot(absolute);
    } catch (error) {
      failures.push(`${subpath} (${condition}) failed to load ${target}: ${error.message}`);
    }
  }

  for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
    if (typeof definition === 'string') await checkTarget(subpath, 'default', definition);
    else if (definition && typeof definition === 'object') {
      for (const [condition, target] of Object.entries(definition)) await checkTarget(subpath, condition, target);
    }
  }

  for (const [name, relative] of Object.entries(pkg.bin || {})) {
    try { await access(path.join(root, relative)); checked++; }
    catch { failures.push(`bin ${name} missing: ${relative}`); }
  }

  try {
    const cjs = requireFromRoot(path.join(root, 'index.cjs'));
    const esm = await import(`${pathToFileURL(path.join(root, 'index.mjs')).href}?root-contract=${Date.now()}`);
    if (typeof cjs !== 'function') failures.push('CommonJS root default export must be constructible.');
    if (typeof esm.default !== 'function') failures.push('ESM root default export must be constructible.');
    if (cjs.BandwithProvider !== cjs.BandwidthProvider) failures.push('CommonJS BandwithProvider compatibility alias is not stable.');
    if (esm.BandwithProvider !== esm.BandwidthProvider) failures.push('ESM BandwithProvider compatibility alias is not stable.');
    for (const name of ['TwilioProvider', 'VonageProvider', 'BandwidthProvider', 'PlivoProvider', 'InfobipProvider', 'TelnyxProvider', 'MessageBirdProvider']) {
      if (typeof cjs[name] !== 'function') failures.push(`CommonJS root is missing ${name}.`);
      if (typeof esm[name] !== 'function') failures.push(`ESM root is missing ${name}.`);
    }
  } catch (error) {
    failures.push(`Root compatibility contract failed: ${error.message}`);
  }

  if (failures.length) {
    for (const failure of failures) process.stderr.write(`${failure}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`Checked ${checked} package export and executable targets: OK\n`);
  }
})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
