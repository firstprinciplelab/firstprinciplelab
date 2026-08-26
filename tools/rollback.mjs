#!/usr/bin/env node
'use strict';

import { chmod, readFile, realpath, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  assertSafeTarget, atomicWrite, exists, inside, newestDirectory, parseArgs,
  readJson, sha256File, writeJson,
} from './lib/files.mjs';

const args = parseArgs();

await main().catch((error) => {
  process.stderr.write(`[rawnode-console-rollback] ${error?.stack || error}\n`);
  process.exitCode = 1;
});

async function main() {
  if (!args.root && !args._[0]) throw new Error('Usage: node tools/rollback.mjs --root /absolute/path/to/rawnode [--apply]');
  const root = await canonicalDirectory(args.root || args._[0]);
  const apply = flag(args.apply, false);
  const force = flag(args.force, false);

  let backupRoot = args.backup ? path.resolve(String(args.backup)) : null;
  if (!backupRoot) {
    const latestPath = path.join(root, '.rawnode', 'backups', 'console-enterprise-latest.json');
    if (await exists(latestPath)) backupRoot = path.resolve((await readJson(latestPath)).backupRoot);
    else backupRoot = await newestDirectory(path.join(root, '.rawnode', 'backups', 'console-enterprise'));
  }
  if (!backupRoot) throw new Error('No console enterprise backup was found. Pass --backup <directory>.');

  const installRecordPath = path.join(backupRoot, 'install.json');
  if (!(await exists(installRecordPath))) throw new Error(`Install record not found: ${installRecordPath}`);
  const record = await readJson(installRecordPath);
  if (path.resolve(record.root) !== root) throw new Error(`Backup belongs to ${record.root}; current root is ${root}.`);
  if (!['committed', 'rollback-incomplete'].includes(record.status)) {
    throw new Error(`Install record is not rollbackable (status: ${record.status || 'unknown'}).`);
  }

  const applied = (record.files || []).filter((item) => item?.applied === true);
  const normalized = [];
  for (const item of applied) {
    const target = await assertSafeTarget(root, path.join(root, item.path));
    if (path.resolve(item.target) !== target) throw new Error(`Install record target mismatch: ${item.path}`);
    if (item.backup) {
      const expectedBackup = path.resolve(backupRoot, 'files', item.path);
      if (!inside(backupRoot, expectedBackup) || path.resolve(item.backup) !== expectedBackup) {
        throw new Error(`Install record backup mismatch: ${item.path}`);
      }
    }
    normalized.push({ ...item, target });
  }

  const plan = [];
  for (const item of [...normalized].reverse()) {
    const currentExists = await exists(item.target);
    const currentHash = currentExists ? await sha256File(item.target) : null;
    const conflict = currentHash != null && currentHash !== item.installedHash;
    plan.push({
      path: item.path,
      action: item.existed ? 'restore' : 'remove',
      currentHash,
      installedHash: item.installedHash,
      previousHash: item.previousHash,
      conflict,
    });
  }

  const conflicts = plan.filter((item) => item.conflict);
  if (!apply) {
    output({ ok: conflicts.length === 0, dryRun: true, root, backupRoot, conflicts: conflicts.length, plan });
    if (conflicts.length) process.exitCode = 2;
    return;
  }
  if (conflicts.length && !force) {
    output({
      ok: false,
      dryRun: false,
      root,
      backupRoot,
      conflicts: conflicts.length,
      message: 'Rollback refused because installed files were modified. Re-run with --force only after reviewing the dry run.',
      plan,
    });
    process.exitCode = 2;
    return;
  }

  for (const item of [...normalized].reverse()) {
    if (item.existed) {
      if (!item.backup || !(await exists(item.backup))) throw new Error(`Backup file is missing: ${item.path}`);
      const backupHash = await sha256File(item.backup);
      if (item.previousHash && backupHash !== item.previousHash) throw new Error(`Backup integrity mismatch: ${item.path}`);
      await atomicWrite(item.target, await readFile(item.backup), { mode: item.previousMode ?? 0o644, fsync: true });
      if (item.previousMode != null) await chmod(item.target, item.previousMode).catch(() => {});
    } else {
      await rm(item.target, { force: true });
    }
  }

  const rollbackRecord = {
    schemaVersion: 1,
    rolledBackAt: new Date().toISOString(),
    root,
    backupRoot,
    forced: force,
    files: plan,
  };
  record.status = 'rolled-back';
  record.rolledBackAt = rollbackRecord.rolledBackAt;
  await writeJson(installRecordPath, record, { mode: 0o600, fsync: true });
  await writeJson(path.join(backupRoot, 'rollback.json'), rollbackRecord, { mode: 0o600, fsync: true });
  output({ ok: true, dryRun: false, root, backupRoot, restored: plan.length, conflicts: conflicts.length, forced: force });
}

async function canonicalDirectory(value) {
  const absolute = path.resolve(String(value));
  const info = await stat(absolute);
  if (!info.isDirectory()) throw new Error(`Not a directory: ${absolute}`);
  return await realpath(absolute);
}
function flag(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function output(value) { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }
