#!/usr/bin/env node
'use strict';

import {
  access,
  chmod,
  copyFile,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const PAYLOAD_ROOT = path.join(PACKAGE_ROOT, 'payload');
const OVERLAY = JSON.parse(await readFile(path.join(PACKAGE_ROOT, 'OVERLAY.json'), 'utf8'));
const INSTALLATION_ID = `${OVERLAY.id}-${OVERLAY.version}`;

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(String(args.root || process.cwd()));
const apply = args.apply === true;
const json = args.json === true;
const force = args.force === true;
const runTests = args['skip-tests'] !== true;

try {
  await validateRoot(root);
  await verifyPayload();
  const plan = await createPlan(root, { force });

  if (plan.conflicts.length) {
    print({ status: 'CONFLICT', root, ...plan }, json);
    process.exitCode = 2;
  } else if (!apply) {
    print({ status: 'DRY-RUN', root, ...plan }, json);
  } else {
    if (runTests) await runPackageTests();
    const result = await applyPlan(root, plan);
    print({ status: 'APPLIED', root, ...plan, result }, json);
  }
} catch (error) {
  const output = {
    status: 'ERROR',
    root,
    error: {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
      stack: args.verbose ? error?.stack || null : undefined,
    },
  };
  print(output, json);
  process.exitCode = 1;
}

async function validateRoot(target) {
  const required = [
    'src/sdspa',
    'src/routes/http',
    'resources/assets/js/sdspa',
    'config',
  ];
  for (const relative of required) {
    const file = path.join(target, relative);
    const metadata = await stat(file).catch(() => null);
    if (!metadata?.isDirectory()) {
      throw failure(
        `RawNode application root is missing required directory '${relative}'.`,
        'SDSPA_OVERLAY_ROOT_INVALID',
      );
    }
  }
}

async function verifyPayload() {
  for (const record of OVERLAY.files) {
    const source = safeJoin(PAYLOAD_ROOT, record.path);
    const actual = await digest(source);
    if (actual !== record.installedSha256) {
      throw failure(
        `Payload checksum mismatch for '${record.path}'.`,
        'SDSPA_OVERLAY_PAYLOAD_CHECKSUM_MISMATCH',
      );
    }
  }

  const jsFiles = OVERLAY.files
    .filter((record) => /\.(?:m?js)$/i.test(record.path))
    .map((record) => safeJoin(PAYLOAD_ROOT, record.path));
  await checkSyntax(jsFiles);

  const serverIndex = await readFile(path.join(PAYLOAD_ROOT, 'src/sdspa/index.js'), 'utf8');
  const browserIndex = await readFile(path.join(PAYLOAD_ROOT, 'resources/assets/js/sdspa/index.js'), 'utf8');
  const provider = await readFile(path.join(PAYLOAD_ROOT, 'src/sdspa/integrations/SdspaServiceProvider.js'), 'utf8');
  if (!serverIndex.includes("export * from './application/index.js'")) {
    throw failure('Canonical #sdspa export does not expose the application authoring layer.', 'SDSPA_OVERLAY_EXPORT_INVALID');
  }
  if (!browserIndex.includes("export * from './experience/index.js'")) {
    throw failure('Canonical browser export does not expose navigation experience.', 'SDSPA_OVERLAY_BROWSER_EXPORT_INVALID');
  }
  if (!provider.includes("'sdspa.experience'")) {
    throw failure('SdspaServiceProvider does not bind sdspa.experience.', 'SDSPA_OVERLAY_PROVIDER_INVALID');
  }

  await import(`${pathToFileURL(path.join(PAYLOAD_ROOT, 'src/sdspa/application/index.js')).href}?verify=${Date.now()}`);
}

async function createPlan(targetRoot, options = {}) {
  const operations = [];
  const conflicts = [];
  for (const record of OVERLAY.files) {
    const target = safeJoin(targetRoot, record.path);
    const current = await digest(target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error));
    let action = 'preserve';
    let reason = 'already-installed';

    if (record.action === 'create') {
      if (current == null) {
        action = 'create';
        reason = 'missing';
      } else if (current !== record.installedSha256) {
        if (options.force) {
          action = 'replace';
          reason = 'force-conflicting-create';
        } else {
          conflicts.push(conflict(record, current, 'target-exists-with-different-content'));
          action = 'conflict';
          reason = 'target-exists-with-different-content';
        }
      }
    } else if (current === record.originalSha256) {
      action = 'update';
      reason = 'matches-authoritative-source';
    } else if (current == null) {
      if (options.force) {
        action = 'create';
        reason = 'force-missing-update-target';
      } else {
        conflicts.push(conflict(record, current, 'required-update-target-missing'));
        action = 'conflict';
        reason = 'required-update-target-missing';
      }
    } else if (current !== record.installedSha256) {
      if (options.force) {
        action = 'replace';
        reason = 'force-source-drift';
      } else {
        conflicts.push(conflict(record, current, 'source-checksum-drift'));
        action = 'conflict';
        reason = 'source-checksum-drift';
      }
    }

    operations.push({
      path: record.path,
      action,
      reason,
      currentSha256: current,
      originalSha256: record.originalSha256,
      installedSha256: record.installedSha256,
      bytes: record.bytes,
    });
  }
  return {
    package: INSTALLATION_ID,
    summary: countActions(operations),
    operations,
    conflicts,
  };
}

async function applyPlan(targetRoot, plan) {
  const installationPath = path.join(
    targetRoot,
    '.rawnode',
    'installations',
    `${INSTALLATION_ID}.json`,
  );
  const existing = await readJson(installationPath);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = existing?.backupRoot
    ? safeJoin(targetRoot, existing.backupRoot)
    : path.join(targetRoot, '.rawnode', 'backups', INSTALLATION_ID, timestamp);
  const completed = [];

  try {
    for (const operation of plan.operations) {
      if (!['create', 'update', 'replace'].includes(operation.action)) continue;
      const source = safeJoin(PAYLOAD_ROOT, operation.path);
      const target = safeJoin(targetRoot, operation.path);
      const targetExists = await exists(target);
      let backup = null;

      if (targetExists) {
        backup = safeJoin(backupRoot, operation.path);
        if (!(await exists(backup))) {
          await mkdir(path.dirname(backup), { recursive: true });
          await copyFile(target, backup);
        }
      }

      const before = targetExists ? await readFile(target) : null;
      await atomicWrite(target, await readFile(source), 0o644);
      completed.push({ operation, target, before, backup });
    }

    const targetJs = OVERLAY.files
      .filter((record) => /\.(?:m?js)$/i.test(record.path))
      .map((record) => safeJoin(targetRoot, record.path));
    await checkSyntax(targetJs);
    await verifyInstalledSurface(targetRoot);

    const changes = existing?.changes || completed.map(({ operation, backup }) => ({
      path: operation.path,
      action: operation.currentSha256 == null ? 'create' : 'update',
      originalSha256: operation.currentSha256,
      installedSha256: operation.installedSha256,
      backup: backup ? path.relative(targetRoot, backup).split(path.sep).join('/') : null,
    }));
    const manifest = {
      schemaVersion: 1,
      id: OVERLAY.id,
      version: OVERLAY.version,
      installedAt: existing?.installedAt || new Date().toISOString(),
      lastAppliedAt: new Date().toISOString(),
      applyCount: Number(existing?.applyCount || 0) + 1,
      backupRoot: path.relative(targetRoot, backupRoot).split(path.sep).join('/'),
      changes,
      overlaySha256: await digest(path.join(PACKAGE_ROOT, 'OVERLAY.json')),
    };
    await atomicWrite(installationPath, `${JSON.stringify(manifest, null, 2)}\n`, 0o600);
    return {
      manifest: path.relative(targetRoot, installationPath).split(path.sep).join('/'),
      backupRoot: manifest.backupRoot,
      changed: completed.length,
      applyCount: manifest.applyCount,
      tests: runTests ? 'passed' : 'skipped',
    };
  } catch (error) {
    for (const item of completed.reverse()) {
      try {
        if (item.before == null) await rm(item.target, { force: true });
        else await atomicWrite(item.target, item.before, 0o644);
      } catch {}
    }
    throw error;
  }
}

async function verifyInstalledSurface(targetRoot) {
  const applicationIndex = safeJoin(targetRoot, 'src/sdspa/application/index.js');
  await import(`${pathToFileURL(applicationIndex).href}?installed=${Date.now()}`);
  const response = await readFile(safeJoin(targetRoot, 'src/routes/http/Response.js'), 'utf8');
  if (!response.includes('prepareCanonicalSdspaView') || !response.includes('renderViewWithSdspaShell')) {
    throw failure('Response.render()/docs() pre-render SDSPA integration is incomplete.', 'SDSPA_OVERLAY_RESPONSE_INTEGRATION_INVALID');
  }
}

async function runPackageTests() {
  const tests = (await import('node:fs/promises')).readdir
    ? await (await import('node:fs/promises')).readdir(path.join(PACKAGE_ROOT, 'tests'))
    : [];
  const files = tests
    .filter((name) => name.endsWith('.test.mjs'))
    .sort()
    .map((name) => path.join(PACKAGE_ROOT, 'tests', name));
  await run(process.execPath, ['--test', ...files], { cwd: PACKAGE_ROOT });
}

async function checkSyntax(files) {
  for (const file of files) await run(process.execPath, ['--check', file], { cwd: PACKAGE_ROOT });
}

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: options.cwd || PACKAGE_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(failure(`${command} ${commandArgs.join(' ')} failed (${code})\n${stdout}${stderr}`, 'SDSPA_OVERLAY_VALIDATION_FAILED'));
    });
  });
}

async function atomicWrite(target, content, mode = 0o644) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', mode);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, target);
  await chmod(target, mode).catch(() => {});
}

async function digest(file) {
  const hash = createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

function safeJoin(rootPath, relative) {
  const target = path.resolve(rootPath, String(relative));
  const relativePath = path.relative(rootPath, target);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw failure(`Path escapes root: ${relative}`, 'SDSPA_OVERLAY_PATH_ESCAPE');
  }
  return target;
}

async function exists(file) {
  try { await access(file); return true; }
  catch { return false; }
}

async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function parseArgs(values) {
  const output = Object.create(null);
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (!value.startsWith('--')) continue;
    const equal = value.indexOf('=');
    if (equal !== -1) {
      output[value.slice(2, equal)] = value.slice(equal + 1);
      continue;
    }
    const key = value.slice(2);
    const next = values[index + 1];
    if (next != null && !next.startsWith('--')) {
      output[key] = next;
      index++;
    } else output[key] = true;
  }
  return output;
}

function countActions(operations) {
  const output = Object.create(null);
  for (const operation of operations) output[operation.action] = (output[operation.action] || 0) + 1;
  return output;
}

function conflict(record, currentSha256, reason) {
  return {
    path: record.path,
    reason,
    currentSha256,
    expectedOriginalSha256: record.originalSha256,
    installedSha256: record.installedSha256,
  };
}

function failure(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function print(value, machine) {
  if (machine) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return;
  }
  process.stdout.write(`RawNode SDSPA Application Experience ${OVERLAY.version} — ${value.status}\n`);
  process.stdout.write(`Root: ${value.root}\n\n`);
  for (const operation of value.operations || []) {
    process.stdout.write(`${String(operation.action).padEnd(9)} ${operation.path} (${operation.reason})\n`);
  }
  if (value.conflicts?.length) {
    process.stdout.write(`\nConflicts: ${value.conflicts.length}\n`);
    for (const item of value.conflicts) process.stdout.write(`- ${item.path}: ${item.reason}\n`);
  }
  if (value.result) process.stdout.write(`\nManifest: ${value.result.manifest}\nChanged: ${value.result.changed}\nTests: ${value.result.tests}\n`);
  if (value.error) process.stderr.write(`\n${value.error.code || value.error.name}: ${value.error.message}\n`);
}
