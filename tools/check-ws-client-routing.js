#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const results = {
  root,
  syntax: { checked: 0, failed: 0 },
  browserSafety: { checked: 0, failed: 0 },
  mirror: { checked: 0, failed: 0 },
  aliases: { checked: 0, failed: 0 },
  zeroDependencies: { checked: 0, failed: 0 },
  tests: { executed: false, passed: false, files: 0 },
  types: { executed: false, passed: false, skipped: false },
};

async function walk(directory, output = []) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return output;
    throw error;
  }

  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }

  return output;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function fail(scope, message, details = null) {
  failures.push({ scope, message, details });
  if (results[scope] && typeof results[scope].failed === 'number') results[scope].failed++;
}

async function checkSyntax() {
  const roots = [
    'src',
    'resources/assets/js/rawnode-ws',
    'examples',
    'tests',
    'tools',
    'config',
  ];

  const files = [];
  for (const relative of roots) {
    const found = await walk(path.join(root, relative));
    files.push(...found.filter((file) => /\.(?:m?js)$/u.test(file)));
  }

  for (const file of files) {
    results.syntax.checked++;
    const result = await run(process.execPath, ['--check', file]);
    if (result.code !== 0) {
      fail('syntax', `JavaScript syntax failed: ${path.relative(root, file)}`, result.stderr.trim());
    }
  }
}

async function checkBrowserSafety() {
  const roots = [
    'src/ws/client/routing',
    'resources/assets/js/rawnode-ws/client/routing',
  ];
  const forbidden = /(?:from\s*['"]node:|import\s*\(\s*['"]node:|require\s*\(\s*['"]node:)/u;

  for (const relative of roots) {
    const files = (await walk(path.join(root, relative))).filter((file) => file.endsWith('.js'));
    for (const file of files) {
      results.browserSafety.checked++;
      const source = await readFile(file, 'utf8');
      if (forbidden.test(source)) {
        fail('browserSafety', `Browser routing imports a Node-only module: ${path.relative(root, file)}`);
      }
    }
  }
}

async function checkPublishedMirror() {
  const sourceRoot = path.join(root, 'src/ws/client');
  const publishedRoot = path.join(root, 'resources/assets/js/rawnode-ws/client');
  const sourceFiles = (await walk(sourceRoot))
    .filter((file) => file.endsWith('.js'))
    .map((file) => path.relative(sourceRoot, file))
    .sort();
  const publishedFiles = (await walk(publishedRoot))
    .filter((file) => file.endsWith('.js'))
    .map((file) => path.relative(publishedRoot, file))
    .sort();

  const all = new Set([...sourceFiles, ...publishedFiles]);
  for (const relative of [...all].sort()) {
    results.mirror.checked++;
    const sourceFile = path.join(sourceRoot, relative);
    const publishedFile = path.join(publishedRoot, relative);
    try {
      await Promise.all([
        access(sourceFile, fsConstants.R_OK),
        access(publishedFile, fsConstants.R_OK),
      ]);
    } catch {
      fail('mirror', `Client mirror is missing '${relative}'.`);
      continue;
    }

    const [source, published] = await Promise.all([
      readFile(sourceFile),
      readFile(publishedFile),
    ]);
    if (!source.equals(published)) {
      fail('mirror', `Published browser client differs from source: ${relative}`);
    }
  }
}

async function checkPackageAliases() {
  const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const aliases = {
    '#rawsocket-client': './src/ws/client/index.js',
    '#ws/client-routing': './src/ws/client/routing/index.js',
    '#ws-client-routing': './src/ws/client/routing/index.js',
    '#routes-ws': './src/routes/ws/index.js',
  };

  for (const [key, expected] of Object.entries(aliases)) {
    results.aliases.checked++;
    if (packageJson.imports?.[key] !== expected) {
      fail('aliases', `Package import '${key}' must resolve to '${expected}'.`, packageJson.imports?.[key]);
    }
  }

  for (const script of ['test:ws-client-routing', 'check:ws-client-routing', 'publish:ws-client']) {
    results.aliases.checked++;
    if (!packageJson.scripts?.[script]) fail('aliases', `Missing package script '${script}'.`);
  }
}

async function checkZeroDependencies() {
  const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    results.zeroDependencies.checked++;
    const entries = Object.keys(packageJson[field] || {});
    if (entries.length) fail('zeroDependencies', `Zero-dependency violation in '${field}'.`, entries);
  }
}

async function runTests() {
  const files = (await readdir(path.join(root, 'tests/ws/client')))
    .filter((name) => name.endsWith('.test.js'))
    .sort()
    .map((name) => path.join('tests/ws/client', name));

  results.tests.executed = true;
  results.tests.files = files.length;

  const result = await run(process.execPath, ['--test', ...files]);
  results.tests.passed = result.code === 0;

  if (!results.tests.passed) failures.push({
    scope: 'tests',
    message: 'WebSocket client-routing test suite failed.',
    details: `${result.stdout}\n${result.stderr}`.trim(),
  });
}

async function checkTypes() {
  const probe = await run('tsc', ['--version']);

  if (probe.code !== 0) {
    results.types.skipped = true;
    return;
  }

  results.types.executed = true;
  const result = await run('tsc', ['--project', 'tsconfig.ws-client-routing.json']);
  results.types.passed = result.code === 0;

  if (!results.types.passed) failures.push({
    scope: 'types',
    message: 'WebSocket client-routing declaration consumer failed.',
    details: `${result.stdout}\n${result.stderr}`.trim(),
  });
}

await checkSyntax();
await checkBrowserSafety();
await checkPublishedMirror();
await checkPackageAliases();
await checkZeroDependencies();
await runTests();
await checkTypes();

const report = {
  ok: failures.length === 0,
  ...results,
  failures,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.ok) process.exitCode = 1;
