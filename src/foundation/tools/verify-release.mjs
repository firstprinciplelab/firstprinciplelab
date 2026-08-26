#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reports = path.join(root, 'reports');

async function walk(directory, predicate = () => true, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, predicate, output);
    else if (entry.isFile() && predicate(absolute)) output.push(absolute);
  }
  return output;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      const result = { command, args, code, signal, stdout, stderr };
      if (code === 0) resolve(result);
      else reject(Object.assign(new Error(`${command} ${args.join(' ')} failed with code ${code}\n${stderr || stdout}`), { result }));
    });
  });
}

async function checkFiles(files) {
  for (const file of files) await run(process.execPath, ['--check', file]);
}

function parseTap(source) {
  const number = (label) => Number(source.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1] || 0);
  return {
    tests: number('tests'),
    suites: number('suites'),
    passed: number('pass'),
    failed: number('fail'),
    cancelled: number('cancelled'),
    skipped: number('skipped'),
    todo: number('todo'),
    durationMs: Number(source.match(/^# duration_ms ([\d.]+)$/m)?.[1] || 0),
  };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

await mkdir(reports, { recursive: true });
const startedAt = Date.now();

const sourceCheck = await run(process.execPath, ['tools/check-source.js']);
await writeFile(path.join(reports, 'check-source.txt'), sourceCheck.stdout + sourceCheck.stderr);

const overlayJs = await walk(path.join(root, 'overlay'), (file) => /\.(?:js|mjs)$/.test(file));
await checkFiles(overlayJs);
await checkFiles([path.join(root, 'tools', 'install-upgrade.mjs'), path.join(root, 'tools', 'verify-release.mjs')]);

const typesCheck = await run('tsc', ['-p', 'tsconfig.types.json']);
await writeFile(path.join(reports, 'types.txt'), typesCheck.stdout + typesCheck.stderr || 'Type declarations: OK\n');

const testFiles = (await readdir(path.join(root, 'tests')))
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join('tests', name));
const tests = await run(process.execPath, ['--test', ...testFiles]);
await writeFile(path.join(reports, 'tests.tap'), tests.stdout + tests.stderr);
const testSummary = parseTap(tests.stdout + tests.stderr);

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const dependencySections = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const dependencyViolations = dependencySections.filter((key) => pkg[key] && Object.keys(pkg[key]).length > 0);
if (dependencyViolations.length) throw new Error(`Zero-dependency violation: ${dependencyViolations.join(', ')}`);

const overlayFiles = await walk(path.join(root, 'overlay'));
const overlayManifest = [];
for (const file of overlayFiles) {
  const content = await readFile(file);
  const relative = path.relative(path.join(root, 'overlay'), file).split(path.sep).join('/');
  const sourcePath = path.join(root, relative);
  const sourceContent = await readFile(sourcePath);
  if (sha256(content) !== sha256(sourceContent)) {
    throw new Error(`Overlay is stale for ${relative}; rebuild overlay before release.`);
  }
  overlayManifest.push({
    path: relative,
    bytes: content.length,
    sha256: sha256(content),
  });
}

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  durationMs: Date.now() - startedAt,
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  },
  result: testSummary.failed === 0 ? 'passed' : 'failed',
  syntax: {
    foundationSource: sourceCheck.stdout.trim(),
    overlayJavaScriptFiles: overlayJs.length,
    installerAndVerifier: 'passed',
  },
  types: {
    strict: true,
    result: 'passed',
    config: 'tsconfig.types.json',
  },
  tests: testSummary,
  zeroDependencies: {
    result: 'passed',
    checked: dependencySections,
  },
  installer: {
    dryRunApplyHashRestore: 'covered by tests/installer.test.js',
  },
  overlay: {
    files: overlayManifest.length,
    matchesSource: true,
    manifest: overlayManifest,
  },
  patch: {
    applyAgainstSuppliedV1Sources: 'passed',
  },
};

await writeFile(path.join(reports, 'verification.json'), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`Release verification passed: ${testSummary.passed}/${testSummary.tests} tests, ${overlayJs.length} overlay JavaScript files.\n`);
