#!/usr/bin/env node
'use strict';

import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const sourceRoot = path.resolve(
  process.env.RAWNODE_SDSPA_SOURCE_ROOT
    || path.join(packageRoot, '..', 'sdspa-dx-work', 'source'),
);
const overlay = JSON.parse(
  await readFile(path.join(packageRoot, 'OVERLAY.json'), 'utf8'),
);
const target = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-overlay-'));
const report = {
  schemaVersion: 1,
  package: `${overlay.id}-${overlay.version}`,
  target,
  steps: [],
  ok: false,
};

try {
  await prepareTarget(target);

  const dryRun = await invoke('install.mjs', ['--root', target, '--json']);
  assertStatus(dryRun, 'DRY-RUN');
  assertEqual(dryRun.conflicts.length, 0, 'dry-run conflicts');
  report.steps.push({ name: 'dry-run', status: dryRun.status, summary: dryRun.summary });

  const applied = await invoke('install.mjs', [
    '--root', target,
    '--apply',
    '--skip-tests',
    '--json',
  ]);
  assertStatus(applied, 'APPLIED');
  assertEqual(applied.result.changed, overlay.files.length, 'applied changed count');
  await verifyInstalled(target);
  report.steps.push({ name: 'apply', status: applied.status, changed: applied.result.changed });

  const reapplied = await invoke('install.mjs', [
    '--root', target,
    '--apply',
    '--skip-tests',
    '--json',
  ]);
  assertStatus(reapplied, 'APPLIED');
  assertEqual(reapplied.result.changed, 0, 'idempotent changed count');
  assertEqual(reapplied.result.applyCount, 2, 'idempotent apply count');
  report.steps.push({ name: 'reapply', status: reapplied.status, changed: reapplied.result.changed });

  const rollbackDry = await invoke('rollback.mjs', ['--root', target, '--json']);
  assertStatus(rollbackDry, 'DRY-RUN');
  assertEqual(rollbackDry.conflicts.length, 0, 'rollback dry-run conflicts');
  report.steps.push({ name: 'rollback-dry-run', status: rollbackDry.status, summary: rollbackDry.summary });

  const rolledBack = await invoke('rollback.mjs', [
    '--root', target,
    '--apply',
    '--json',
  ]);
  assertStatus(rolledBack, 'ROLLED-BACK');
  await verifyOriginal(target);
  report.steps.push({ name: 'rollback', status: rolledBack.status, result: rolledBack.result });

  report.ok = true;
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  report.error = {
    name: error?.name || 'Error',
    message: error?.message || String(error),
    stack: error?.stack || null,
  };
  process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = 1;
} finally {
  if (process.env.KEEP_SDSPA_INSTALLER_FIXTURE !== 'true') {
    await rm(target, { recursive: true, force: true });
  }
}

async function prepareTarget(root) {
  await mkdir(path.join(root, 'src/sdspa'), { recursive: true });
  await mkdir(path.join(root, 'src/routes/http'), { recursive: true });
  await mkdir(path.join(root, 'resources/assets/js/sdspa'), { recursive: true });
  await mkdir(path.join(root, 'config'), { recursive: true });

  for (const record of overlay.files) {
    if (record.action !== 'update') continue;
    if (!record.source) throw new Error(`Missing source mapping for ${record.path}`);
    const source = path.join(sourceRoot, record.source);
    const targetFile = path.join(root, record.path);
    await mkdir(path.dirname(targetFile), { recursive: true });
    await copyFile(source, targetFile);
    assertEqual(await digest(targetFile), record.originalSha256, `source checksum ${record.path}`);
  }
}

async function verifyInstalled(root) {
  for (const record of overlay.files) {
    const targetFile = path.join(root, record.path);
    assertEqual(await digest(targetFile), record.installedSha256, `installed checksum ${record.path}`);
  }
}

async function verifyOriginal(root) {
  for (const record of overlay.files) {
    const targetFile = path.join(root, record.path);
    if (record.action === 'create') {
      let found = true;
      try { await access(targetFile); } catch (error) {
        if (error.code === 'ENOENT') found = false;
        else throw error;
      }
      assertEqual(found, false, `created file removed ${record.path}`);
      continue;
    }
    assertEqual(await digest(targetFile), record.originalSha256, `restored checksum ${record.path}`);
  }
}

async function invoke(script, args) {
  const result = await run(process.execPath, [path.join(packageRoot, script), ...args]);
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`Invalid JSON from ${script}: ${error.message}\n${result.stdout}\n${result.stderr}`);
  }
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: packageRoot,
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
      else reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`));
    });
  });
}

async function digest(file) {
  const hash = createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

function assertStatus(value, expected) {
  assertEqual(value?.status, expected, 'status');
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}
