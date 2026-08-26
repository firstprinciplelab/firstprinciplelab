#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const releaseRoot = path.resolve(scriptDir, '..');
const overlayRoot = path.join(releaseRoot, 'framework-overlay');
const targetRoot = path.resolve(process.argv[2] || process.cwd());
const action = process.argv[3] || '--check';
const rollbackPath = process.argv[4] ? path.resolve(process.argv[4]) : null;

const managed = [
  'config/http.js',
  'src/http/Response.js',
  'src/http/config/http.js',
  'src/http/index.js',
  'src/http/middleware/StaticFileMiddleware.js',
  'src/http/providers/HttpServiceProvider.js',
  'src/http/support/ResponseListenerBudget.js',
  'tests/http/response-listener-budget.test.js',
];

const baseline = Object.freeze({
  'config/http.js': '1a7225de3f6482e6f9072fb72877e33d91a141a563365bd9e38931c7a5133de8',
  'src/http/Response.js': '551af52c63aa7282e8e5ef71e4ae38a69b23bac5d5bda92141e0e87e682e7d11',
  'src/http/config/http.js': '3256b3640c082b83765f5903ef7f64e77113a9fe2dc7f8e551770081f1bd09e7',
  'src/http/index.js': '8ee21fa5c059fd6a0a767a45fcc8e5d7e578b833c1b045ab312f99e1f813f7de',
  'src/http/middleware/StaticFileMiddleware.js': 'bb48bf5bde7ac0a21079dd835646272ff100648a6833a6243d9c244cb219fd53',
  'src/http/providers/HttpServiceProvider.js': '4b6351d2b2d681ada512d9d72022c7bdc546b2f9c6d04baeb40ff0cbb63c1d1e',
});

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function sha256(file) {
  const bytes = await readFile(file);
  return createHash('sha256').update(bytes).digest('hex');
}

function run(command, args, cwd = targetRoot) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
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

async function overlayHashes() {
  const output = {};
  for (const relative of managed) output[relative] = await sha256(path.join(overlayRoot, relative));
  return output;
}

async function preflight() {
  const expectedOverlay = await overlayHashes();
  const report = [];
  const conflicts = [];

  for (const relative of managed) {
    const target = path.join(targetRoot, relative);
    if (!await exists(target)) {
      if (baseline[relative]) conflicts.push(`${relative}: required baseline file is missing`);
      else report.push({ path: relative, status: 'new' });
      continue;
    }

    const current = await sha256(target);
    if (current === expectedOverlay[relative]) {
      report.push({ path: relative, status: 'already-installed', sha256: current });
      continue;
    }
    if (baseline[relative] && current === baseline[relative]) {
      report.push({ path: relative, status: 'baseline', sha256: current });
      continue;
    }

    conflicts.push(`${relative}: unexpected SHA-256 ${current}`);
  }

  if (conflicts.length) {
    const error = new Error(`Current-source preflight failed:\n- ${conflicts.join('\n- ')}`);
    error.code = 'HTTP_LISTENER_PATCH_BASELINE_MISMATCH';
    throw error;
  }

  return { ok: true, targetRoot, files: report };
}

async function restore(backupRoot) {
  const manifestPath = path.join(backupRoot, 'backup-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

  for (const entry of manifest.files) {
    const target = path.join(targetRoot, entry.path);
    if (entry.existed) {
      const source = path.join(backupRoot, 'files', entry.path);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    } else {
      await rm(target, { force: true });
    }
  }

  return { ok: true, action: 'rollback', targetRoot, backupRoot };
}

async function apply() {
  const report = await preflight();
  if (report.files.every((entry) => entry.status === 'already-installed')) {
    return { ok: true, action: 'noop', targetRoot, message: 'Overlay is already installed.' };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = path.join(targetRoot, '.rawnode-backups', `http-response-listener-budget-current-${stamp}`);
  const manifest = { schemaVersion: 1, createdAt: new Date().toISOString(), targetRoot, files: [] };

  await mkdir(path.join(backupRoot, 'files'), { recursive: true });

  for (const relative of managed) {
    const target = path.join(targetRoot, relative);
    const existed = await exists(target);
    manifest.files.push({ path: relative, existed });
    if (existed) {
      const backup = path.join(backupRoot, 'files', relative);
      await mkdir(path.dirname(backup), { recursive: true });
      await copyFile(target, backup);
    }
  }
  await writeFile(path.join(backupRoot, 'backup-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  try {
    for (const relative of managed) {
      const source = path.join(overlayRoot, relative);
      const target = path.join(targetRoot, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    }

    const verification = await run(process.execPath, [path.join(scriptDir, 'verify-installation.mjs'), targetRoot], targetRoot);
    return {
      ok: true,
      action: 'apply',
      targetRoot,
      backupRoot,
      rollbackCommand: `node ${JSON.stringify(path.join(scriptDir, 'install-framework-overlay.mjs'))} ${JSON.stringify(targetRoot)} --rollback ${JSON.stringify(backupRoot)}`,
      verification: JSON.parse(verification.stdout),
    };
  } catch (error) {
    await restore(backupRoot);
    error.message = `${error.message}\nInstallation was rolled back automatically from ${backupRoot}`;
    throw error;
  }
}

let result;
if (action === '--check') result = await preflight();
else if (action === '--apply') result = await apply();
else if (action === '--rollback') {
  if (!rollbackPath) throw new Error('--rollback requires the backup directory as the fourth argument');
  result = await restore(rollbackPath);
} else {
  throw new Error('Usage: install-framework-overlay.mjs <framework-root> --check|--apply|--rollback [backup-root]');
}

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);