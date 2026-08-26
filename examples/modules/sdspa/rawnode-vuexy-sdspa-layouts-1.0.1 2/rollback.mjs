#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import path from 'node:path';

const argv = process.argv.slice(2);
const apply = argv.includes('--apply');
const force = argv.includes('--force');
const root = path.resolve(valueOf(argv, '--root') || process.cwd());
const backupBase = path.join(root, '.rawnode/backups/rawnode-vuexy-sdspa-layouts');
const backup = valueOf(argv, '--backup')
  ? path.resolve(valueOf(argv, '--backup'))
  : await latestBackup(backupBase);
if (!backup) {
  process.stderr.write('No RawNode Vuexy SDSPA layout backup was found.\n');
  process.exitCode = 2;
  process.exit();
}
const metadata = JSON.parse(await readFile(path.join(backup, 'INSTALL.json'), 'utf8'));
const conflicts = [];
for (const item of metadata.files || []) {
  const current = await inspect(path.join(root, item.path));
  if (current.exists && current.sha256 !== item.installedSha256 && !force) {
    conflicts.push({ path: item.path, currentSha256: current.sha256, installedSha256: item.installedSha256 });
  }
}
const plan = {
  ok: conflicts.length === 0,
  root,
  apply,
  force,
  backup,
  restore: (metadata.files || []).filter((item) => item.existedBefore).length,
  remove: (metadata.files || []).filter((item) => !item.existedBefore).length,
  conflicts,
};
process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
if (conflicts.length) {
  process.exitCode = 2;
  process.exit();
}
if (!apply) {
  process.stdout.write('\nDry run only. Re-run with --apply to roll back.\n');
  process.exit();
}
for (const item of [...(metadata.files || [])].reverse()) {
  const target = path.join(root, item.path);
  if (item.existedBefore) {
    const saved = path.join(backup, item.path);
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.rawnode-rollback-${process.pid}-${Date.now()}`;
    await copyFile(saved, temporary);
    try { await rename(temporary, target); }
    finally { await rm(temporary, { force: true }).catch(() => {}); }
    const restored = await inspect(target);
    if (restored.sha256 !== item.previousSha256) {
      throw new Error(`Rollback checksum verification failed for ${item.path}.`);
    }
  } else {
    await rm(target, { force: true });
  }
}
process.stdout.write('RawNode Vuexy SDSPA layout installation rolled back successfully.\n');

function valueOf(args, name) {
  const inline = args.find((arg) => arg.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = args.indexOf(name);
  if (index !== -1 && args[index + 1] && !args[index + 1].startsWith('--')) return args[index + 1];
  return null;
}
async function latestBackup(base) {
  let entries;
  try { entries = await readdir(base, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => b.name.localeCompare(a.name))) {
    const candidate = path.join(base, entry.name);
    try { await stat(path.join(candidate, 'INSTALL.json')); return candidate; }
    catch {}
  }
  return null;
}
async function inspect(file) {
  try {
    const bytes = await readFile(file);
    return { exists: true, sha256: createHash('sha256').update(bytes).digest('hex') };
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { exists: false, sha256: null };
    throw error;
  }
}
