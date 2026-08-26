'use strict';

import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function collectTargets(value, keyPath = 'exports', output = []) {
  if (typeof value === 'string') {
    output.push({ keyPath, target: value });
    return output;
  }
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key);
    const next = identifier ? `${keyPath}.${key}` : `${keyPath}[${JSON.stringify(key)}]`;
    collectTargets(child, next, output);
  }
  return output;
}

function check(name, ok, details = null, level = ok ? 'ok' : 'error') {
  return { name, ok: !!ok, level, details };
}

async function existsFile(root, target) {
  try { return (await stat(path.resolve(root, String(target).replace(/^\.\//, '')))).isFile(); }
  catch { return false; }
}

export async function runDoctor(options = {}) {
  const root = path.resolve(options.root || PACKAGE_ROOT);
  const checks = [];
  let pkg;
  try {
    pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    checks.push(check('package.json', true, { name: pkg.name, version: pkg.version }));
  } catch (error) {
    checks.push(check('package.json', false, { message: error.message }));
    return summarize(root, checks, null);
  }

  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10);
  checks.push(check('node-version', nodeMajor >= 20, { current: process.versions.node, required: '>=20.0.0' }));

  const dependencyKinds = ['dependencies', 'optionalDependencies', 'peerDependencies'];
  const nonEmpty = dependencyKinds.filter((name) => Object.keys(pkg[name] || {}).length > 0);
  checks.push(check('zero-runtime-dependencies', nonEmpty.length === 0, { nonEmpty }));

  const targets = collectTargets(pkg.exports || {});
  const exportEntries = [];
  const missingTargets = [];
  for (const record of targets) {
    const exists = !record.target.startsWith('./') || await existsFile(root, record.target);
    const entry = { ...record, exists };
    exportEntries.push(entry);
    if (!exists) missingTargets.push(entry);
  }
  checks.push(check('package-exports', missingTargets.length === 0, {
    checked: targets.length,
    missing: missingTargets,
  }));

  const binaryEntries = [];
  const missingBinaries = [];
  for (const [name, target] of Object.entries(pkg.bin || {})) {
    const exists = typeof target === 'string' && await existsFile(root, target);
    const entry = { name, target, exists };
    binaryEntries.push(entry);
    if (!exists) missingBinaries.push(entry);
  }
  checks.push(check('package-binaries', missingBinaries.length === 0, {
    checked: binaryEntries.length,
    missing: missingBinaries,
  }));

  const declaredTypes = pkg.types || pkg.typings;
  checks.push(check('root-types', !!declaredTypes && await existsFile(root, declaredTypes), { target: declaredTypes || null }));

  const requiredDocs = ['README.md', 'SECURITY.md', 'COMPATIBILITY.md', 'UPGRADE.md', 'CHANGELOG.md'];
  const missingDocs = [];
  for (const name of requiredDocs) {
    try { await access(path.join(root, name)); } catch { missingDocs.push(name); }
  }
  checks.push(check('release-documentation', missingDocs.length === 0, { missing: missingDocs }, missingDocs.length ? 'warn' : 'ok'));

  try {
    const runtime = await import(pathToFileURL(path.join(root, 'src/index.js')).href);
    checks.push(check('runtime-import', typeof runtime.default === 'function' && typeof runtime.createApp === 'function', {
      exports: Object.keys(runtime).length,
    }));
  } catch (error) {
    checks.push(check('runtime-import', false, { message: error.message }));
  }

  return summarize(root, checks, pkg, {
    zeroDependencies: nonEmpty.length === 0,
    exports: exportEntries,
    binaries: binaryEntries,
    nodeSupported: nodeMajor >= 20,
  });
}


function summarize(root, checks, pkg, compatibility = {}) {
  const errors = checks.filter((entry) => entry.level === 'error' && !entry.ok);
  const warnings = checks.filter((entry) => entry.level === 'warn' && !entry.ok);
  return {
    ok: errors.length === 0,
    root,
    package: pkg ? { name: pkg.name, version: pkg.version, type: pkg.type } : null,
    runtime: {
      node: process.versions.node,
      platform: process.platform,
      architecture: process.arch,
      pid: process.pid,
    },
    summary: { checks: checks.length, errors: errors.length, warnings: warnings.length },
    checks,
    // Stable convenience fields consumed by CI, release automation and the
    // compatibility CLI contract. The detailed check records remain canonical.
    zeroDependencies: compatibility.zeroDependencies ?? false,
    nodeSupported: compatibility.nodeSupported ?? false,
    exports: compatibility.exports || [],
    binaries: compatibility.binaries || [],
  };
}

export function formatDoctor(result) {
  const lines = [`RawNode HTTP doctor: ${result.ok ? 'healthy' : 'unhealthy'}`];
  for (const entry of result.checks) {
    const symbol = entry.ok ? 'OK' : (entry.level === 'warn' ? 'WARN' : 'FAIL');
    lines.push(`${symbol.padEnd(4)} ${entry.name}${entry.details ? ` ${JSON.stringify(entry.details)}` : ''}`);
  }
  lines.push(`Checks: ${result.summary.checks}; errors: ${result.summary.errors}; warnings: ${result.summary.warnings}`);
  return `${lines.join('\n')}\n`;
}
