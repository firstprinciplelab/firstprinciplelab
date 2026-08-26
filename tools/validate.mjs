#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const JAVASCRIPT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs']);
const TRANSIENT_SPAWN_CODES = new Set(['EAGAIN', 'EMFILE', 'ENFILE']);
const IGNORED_DIRECTORIES = new Set([
  '.git',
  '.idea',
  '.vscode',
  'coverage',
  'dist',
  'node_modules',
  'public',
  'storage',
  'vendor',
]);

const RMVC_DIRECTORIES = [
  'resources/assets/js/rmvc',
];

const RMVC_FILES = [
  'config/importmap.rmvc.additions.js',
  'routes/rmvc.example.js',
  'resources/assets/js/reactive/libs/create-cache.js',
  'resources/assets/js/reactive/libs/reactive-map.js',
  'resources/assets/js/reactive/core/Store.js',
  'tests/rmvc-core.test.js',
  'tests/rmvc-reactive-loop.test.js',
  'tools/install.mjs',
  'tools/validate.mjs',
];

const PROJECT_DIRECTORIES = [
  'app',
  'benchmarks',
  'bin',
  'config',
  'database',
  'resources',
  'routes',
  'server',
  'src',
  'tests',
  'tools',
];

function parseArgs(argv) {
  const options = {
    scope: process.env.RAWNODE_VALIDATE_SCOPE || process.env.RMVC_VALIDATE_SCOPE || 'rmvc',
    concurrency: process.env.RAWNODE_VALIDATE_CONCURRENCY || process.env.RMVC_VALIDATE_CONCURRENCY || process.env.CHECK_CONCURRENCY,
    retries: process.env.RAWNODE_VALIDATE_SPAWN_RETRIES || process.env.RMVC_VALIDATE_SPAWN_RETRIES,
    retryDelayMs: process.env.RAWNODE_VALIDATE_RETRY_DELAY_MS || process.env.RMVC_VALIDATE_RETRY_DELAY_MS,
    runtime: process.env.RAWNODE_VALIDATE_RUNTIME !== 'false' && process.env.RMVC_VALIDATE_RUNTIME !== 'false',
    quiet: false,
  };

  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];

    if (value === '--all' || value === '--project') {
      options.scope = 'project';
      continue;
    }

    if (value === '--rmvc') {
      options.scope = 'rmvc';
      continue;
    }

    if (value === '--quiet') {
      options.quiet = true;
      continue;
    }

    if (value === '--skip-runtime') {
      options.runtime = false;
      continue;
    }

    if (value === '--help' || value === '-h') {
      options.help = true;
      continue;
    }

    const [name, inline] = value.split('=', 2);
    const next = inline ?? argv[index + 1];

    if (name === '--scope') {
      options.scope = next;
      if (inline == null) index++;
      continue;
    }

    if (name === '--concurrency') {
      options.concurrency = next;
      if (inline == null) index++;
      continue;
    }

    if (name === '--retries') {
      options.retries = next;
      if (inline == null) index++;
      continue;
    }

    if (name === '--retry-delay-ms') {
      options.retryDelayMs = next;
      if (inline == null) index++;
      continue;
    }

    throw new Error(`Unknown validation option: ${value}`);
  }

  return options;
}

function integer(value, fallback, minimum, maximum) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return fallback;
  return parsed;
}

function availableParallelism() {
  if (typeof os.availableParallelism === 'function') {
    return Math.max(1, os.availableParallelism());
  }
  return Math.max(1, os.cpus()?.length || 1);
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function isJavaScript(file) {
  return JAVASCRIPT_EXTENSIONS.has(path.extname(file).toLowerCase());
}

async function walk(directory, output = []) {
  let entries;

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return output;
    throw error;
  }

  for (const entry of entries) {
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue;

    const absolute = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      await walk(absolute, output);
      continue;
    }

    if (entry.isFile() && isJavaScript(absolute)) output.push(absolute);
  }

  return output;
}

async function collectJavaScript(scope) {
  const files = [];

  if (scope === 'rmvc') {
    for (const directory of RMVC_DIRECTORIES) {
      await walk(path.join(root, directory), files);
    }

    for (const relative of RMVC_FILES) {
      const absolute = path.join(root, relative);
      if (await exists(absolute) && isJavaScript(absolute)) files.push(absolute);
    }
  } else if (scope === 'project') {
    for (const directory of PROJECT_DIRECTORIES) {
      await walk(path.join(root, directory), files);
    }

    let rootEntries = [];
    try {
      rootEntries = await readdir(root, { withFileTypes: true });
    } catch {}

    for (const entry of rootEntries) {
      if (!entry.isFile()) continue;
      const absolute = path.join(root, entry.name);
      if (isJavaScript(absolute)) files.push(absolute);
    }
  } else {
    throw new Error(`Unsupported validation scope '${scope}'. Use 'rmvc' or 'project'.`);
  }

  return Array.from(new Set(files.map((file) => path.resolve(file)))).sort();
}

function runSyntaxCheck(file, maxStderrBytes = 1024 * 1024) {
  return new Promise((resolve) => {
    let child;
    let stderr = '';
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      child = spawn(process.execPath, ['--check', file], {
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      finish({ file, code: null, signal: null, stderr: '', spawnError: error });
      return;
    }

    child.stderr?.on('data', (chunk) => {
      if (stderr.length >= maxStderrBytes) return;
      stderr += String(chunk).slice(0, maxStderrBytes - stderr.length);
    });

    child.once('error', (error) => {
      finish({ file, code: null, signal: null, stderr, spawnError: error });
    });

    child.once('close', (code, signal) => {
      finish({
        file,
        code: Number.isInteger(code) ? code : 1,
        signal: signal || null,
        stderr,
        spawnError: null,
      });
    });
  });
}

async function checkSyntax(file, options) {
  let result = null;

  for (let attempt = 0; attempt <= options.retries; attempt++) {
    result = await runSyntaxCheck(file);

    const code = result.spawnError?.code;
    const transient = code && TRANSIENT_SPAWN_CODES.has(code);

    if (!transient || attempt >= options.retries) {
      return {
        ...result,
        attempts: attempt + 1,
      };
    }

    const delay = Math.min(
      1000,
      options.retryDelayMs * (2 ** attempt),
    );

    await sleep(delay);
  }

  return result;
}

async function mapConcurrent(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, items.length)) },
    async () => {
      while (true) {
        const index = cursor++;
        if (index >= items.length) return;
        results[index] = await worker(items[index], index);
      }
    },
  );

  await Promise.all(workers);
  return results;
}

function runChild(command, args, options = {}) {
  return new Promise((resolve) => {
    let child;
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      child = spawn(command, args, {
        cwd: options.cwd || root,
        env: { ...process.env, ...(options.env || {}) },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      finish({ code: null, signal: null, stdout, stderr, error });
      return;
    }

    child.stdout?.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
    child.once('error', (error) => finish({ code: null, signal: null, stdout, stderr, error }));
    child.once('close', (code, signal) => finish({ code, signal, stdout, stderr, error: null }));
  });
}

async function validateRuntimeRegression(enabled) {
  if (!enabled) return { skipped: true, ok: true };
  const testFile = path.join(root, 'tests/rmvc-reactive-loop.test.js');
  if (!(await exists(testFile))) {
    return { ok: false, message: `Missing ${path.relative(root, testFile)}` };
  }

  const result = await runChild(process.execPath, ['--test', testFile], {
    env: {
      NODE_ENV: 'test',
      RAWNODE_VALIDATE_RUNTIME: 'false',
    },
  });

  return {
    ok: result.code === 0 && !result.error,
    ...result,
  };
}

async function validateLayout() {
  const layoutPath = path.join(root, 'resources/views/layouts/rmvc.rnv');

  if (!(await exists(layoutPath))) {
    return [
      ['RMVC layout exists', false, `Missing ${path.relative(root, layoutPath)}`],
    ];
  }

  const layout = await readFile(layoutPath, 'utf8');

  return [
    ['import map', layout.includes('@importmap')],
    ['MVC marker', layout.includes('data-rmvc="1"')],
    ['router outlet', layout.includes('data-router-outlet')],
    ['app module', layout.includes('js/rmvc/app.js')],
    ['no SDSPA body marker', !layout.includes('data-sdspa="1"')],
    ['no SDSPA owner script', !layout.includes('rawnode-sdspa.js')],
  ];
}

async function validateZeroDependencies() {
  const packagePath = path.join(root, 'package.json');

  if (!(await exists(packagePath))) {
    return {
      checks: [['package.json exists', false, 'Missing package.json']],
      packageJson: null,
    };
  }

  const packageJson = JSON.parse(await readFile(packagePath, 'utf8'));
  const checks = [];

  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    const count = Object.keys(packageJson[field] || {}).length;
    checks.push([field, count === 0, `${count}`]);
  }

  return { checks, packageJson };
}

function printHelp() {
  process.stdout.write(`RawNode RMVC validator\n\n`);
  process.stdout.write(`Usage:\n`);
  process.stdout.write(`  node tools/validate.mjs [options]\n\n`);
  process.stdout.write(`Options:\n`);
  process.stdout.write(`  --rmvc                      Validate RMVC files only (default)\n`);
  process.stdout.write(`  --project, --all            Validate project source directories\n`);
  process.stdout.write(`  --scope rmvc|project        Select validation scope\n`);
  process.stdout.write(`  --concurrency <n>           Maximum concurrent node --check children\n`);
  process.stdout.write(`  --retries <n>               Retry transient EAGAIN/EMFILE/ENFILE failures\n`);
  process.stdout.write(`  --retry-delay-ms <n>        Initial retry delay in milliseconds\n`);
  process.stdout.write(`  --skip-runtime              Skip the RMVC reactive-loop regression test\n`);
  process.stdout.write(`  --quiet                     Reduce informational output\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const scope = String(args.scope || 'rmvc').trim().toLowerCase();
  const defaultConcurrency = Math.max(1, Math.min(4, availableParallelism()));
  const concurrency = integer(args.concurrency, defaultConcurrency, 1, 32);
  const retries = integer(args.retries, 5, 0, 20);
  const retryDelayMs = integer(args.retryDelayMs, 25, 1, 10_000);

  if (!args.quiet) {
    process.stdout.write(`Validation root: ${root}\n`);
    process.stdout.write(`Validation scope: ${scope}\n`);
    process.stdout.write(`Syntax concurrency: ${concurrency}\n`);
  }

  const javascript = await collectJavaScript(scope);

  if (javascript.length === 0) {
    process.stderr.write(`No JavaScript files found for validation scope '${scope}'.\n`);
    process.exitCode = 1;
  } else {
    const results = await mapConcurrent(
      javascript,
      concurrency,
      (file) => checkSyntax(file, { retries, retryDelayMs }),
    );

    const failures = results.filter((result) => {
      return result?.spawnError || result?.code !== 0;
    });

    if (failures.length) {
      for (const failure of failures) {
        const relative = path.relative(root, failure.file);
        process.stderr.write(`${relative}\n`);

        if (failure.spawnError) {
          process.stderr.write(
            `spawn ${failure.spawnError.code || 'ERROR'} after ${failure.attempts || 1} attempt(s): ` +
            `${failure.spawnError.message || String(failure.spawnError)}\n`,
          );
        }

        if (failure.signal) {
          process.stderr.write(`terminated by signal: ${failure.signal}\n`);
        }

        if (failure.stderr) {
          process.stderr.write(`${failure.stderr.trimEnd()}\n`);
        }

        process.stderr.write('\n');
      }

      process.exitCode = 1;
    } else {
      process.stdout.write(
        `JavaScript syntax: ${javascript.length} files OK ` +
        `(scope=${scope}, concurrency=${concurrency})\n`,
      );
    }
  }

  const layoutChecks = await validateLayout();

  for (const [name, ok, details] of layoutChecks) {
    process.stdout.write(`${ok ? 'OK' : 'FAIL'} ${name}${details ? `: ${details}` : ''}\n`);
    if (!ok) process.exitCode = 1;
  }

  const packageValidation = await validateZeroDependencies();

  for (const [name, ok, details] of packageValidation.checks) {
    process.stdout.write(`${ok ? 'OK' : 'FAIL'} ${name}${details != null ? `: ${details}` : ''}\n`);
    if (!ok) process.exitCode = 1;
  }

  if (scope === 'rmvc') {
    const runtimeValidation = await validateRuntimeRegression(args.runtime);
    if (runtimeValidation.skipped) {
      process.stdout.write('SKIP reactive tracking regression\n');
    } else if (runtimeValidation.ok) {
      process.stdout.write('OK reactive tracking regression\n');
    } else {
      process.stderr.write('FAIL reactive tracking regression\n');
      if (runtimeValidation.error) process.stderr.write(`${runtimeValidation.error.stack || runtimeValidation.error}\n`);
      if (runtimeValidation.stdout) process.stderr.write(runtimeValidation.stdout);
      if (runtimeValidation.stderr) process.stderr.write(runtimeValidation.stderr);
      process.exitCode = 1;
    }
  }

  if (!process.exitCode) {
    process.stdout.write('Validation: OK\n');
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
