#!/usr/bin/env node
'use strict';

import fsp from 'node:fs/promises';
import path from 'node:path';

import {
  asBool,
  assertInside,
  copyPath,
  exists,
  parseFlags,
  printJson,
  removePath,
  timestampId,
  writeJsonAtomic,
} from './migration-lib.mjs';

const { options } = parseFlags();
const root = path.resolve(options.root || process.cwd());
const apply = asBool(options.apply, false);
const manifestPath = path.resolve(root, options.manifest || '.rawnode-env-install.json');
assertInside(root, manifestPath, 'install manifest');

if (!await exists(manifestPath)) {
  throw new Error(`Install manifest not found: ${manifestPath}`);
}

const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
if (manifest.format !== 'rawnode-dotenv-modular-install-v1') {
  throw new Error(`Unsupported install manifest format: ${manifest.format || '<missing>'}`);
}

const backupRoot = path.resolve(manifest.backupRoot);
assertInside(root, backupRoot, 'backup root');
if (!await exists(backupRoot)) throw new Error(`Backup directory not found: ${backupRoot}`);

const targets = (manifest.targets || []).map((record) => {
  const target = path.join(root, record.path);
  const backup = path.join(backupRoot, record.path);
  assertInside(root, target, `target '${record.path}'`);
  assertInside(backupRoot, backup, `backup '${record.path}'`);
  return { ...record, target, backup };
});

const preview = {
  ok: true,
  mode: apply ? 'apply' : 'dry-run',
  root,
  backupRoot,
  installedAt: manifest.installedAt,
  targets: targets.map((item) => ({ path: item.path, restore: item.existedBefore === true })),
};

if (!apply) {
  printJson(preview);
  process.exit(0);
}

const rollbackSafetyRoot = path.join(root, '.rawnode-env-backups', `pre-rollback-${timestampId()}`);
await fsp.mkdir(rollbackSafetyRoot, { recursive: true, mode: 0o700 });
const changed = [];

try {
  for (const item of targets) {
    if (await exists(item.target)) {
      await copyPath(item.target, path.join(rollbackSafetyRoot, item.path));
    }

    await removePath(item.target);
    changed.push(item);
    if (item.existedBefore === true) {
      if (!await exists(item.backup)) throw new Error(`Expected backup is missing: ${item.backup}`);
      await copyPath(item.backup, item.target);
    }
  }

  const archivedManifest = path.join(root, `.rawnode-env-install.rolled-back-${timestampId()}.json`);
  const rollbackRecord = {
    ...manifest,
    rolledBackAt: new Date().toISOString(),
    rollbackSafetyRoot,
  };
  await writeJsonAtomic(archivedManifest, rollbackRecord, 0o600);
  await removePath(manifestPath);

  printJson({
    ok: true,
    rolledBack: true,
    root,
    backupRoot,
    rollbackSafetyRoot,
    archivedManifest,
    restored: targets.filter((item) => item.existedBefore).map((item) => item.path),
    removed: targets.filter((item) => !item.existedBefore).map((item) => item.path),
  });
} catch (error) {
  // Best-effort restoration of the pre-rollback state.
  for (const item of [...changed].reverse()) {
    await removePath(item.target).catch(() => {});
    const safety = path.join(rollbackSafetyRoot, item.path);
    if (await exists(safety)) await copyPath(safety, item.target).catch(() => {});
  }
  throw error;
}
