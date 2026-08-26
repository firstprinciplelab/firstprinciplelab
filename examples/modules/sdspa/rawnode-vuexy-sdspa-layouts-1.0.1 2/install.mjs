#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BUGGY_ROUTE_SHA256 = '86ecb34813a073a44601564e70c5a2d25214e0c29d530df8c2be16593776f5d1';
const packageRoot = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const apply = argv.includes('--apply');
const force = argv.includes('--force');
const targetRoot = resolveRoot(argv);
const manifest = JSON.parse(await readFile(path.join(packageRoot, 'MANIFEST.json'), 'utf8'));
const excluded = new Set([
  'README.md',
  'MANIFEST.json',
  'SHA256SUMS',
  'install.mjs',
  'rollback.mjs',
]);
const installable = manifest.files.filter((entry) =>
  !entry.path.startsWith('docs/')
  && !entry.path.startsWith('reports/')
  && !entry.path.startsWith('tools/')
  && !excluded.has(entry.path));

const plan = [];
for (const entry of installable) {
  const source = path.join(packageRoot, entry.path);
  const destination = path.join(targetRoot, entry.path);
  const current = await inspect(destination);
  let action;
  if (!current.exists) action = 'create';
  else if (current.sha256 === entry.sha256) action = 'unchanged';
  else if (entry.path === 'routes/docs.js' && current.sha256 === BUGGY_ROUTE_SHA256) action = 'repair-v1.0.0';
  else if (force) action = 'replace-forced';
  else action = 'skip-existing';
  plan.push({ ...entry, source, destination, current, action });
}

const summary = summarize(plan);
const publicPlan = {
  ok: true,
  root: targetRoot,
  apply,
  force,
  ...summary,
  files: plan.map(({ path: relative, action, current, sha256 }) => ({
    path: relative,
    action,
    currentSha256: current.sha256,
    packageSha256: sha256,
  })),
};

if (!apply) {
  process.stdout.write(`${JSON.stringify(publicPlan, null, 2)}\n`);
  process.stdout.write('\nDry run only. Re-run with --apply to write files. Use --force only to replace reviewed local files.\n');
  process.exit();
}

const stamp = timestamp();
const backupRoot = path.join(
  targetRoot,
  '.rawnode/backups/rawnode-vuexy-sdspa-layouts',
  stamp,
);
const metadata = {
  schemaVersion: 1,
  package: 'rawnode-vuexy-sdspa-layouts',
  version: '1.0.1',
  installedAt: new Date().toISOString(),
  root: targetRoot,
  files: [],
};

for (const item of plan) {
  if (item.action === 'unchanged' || item.action === 'skip-existing') continue;
  const relative = item.path;
  if (item.current.exists) {
    const saved = path.join(backupRoot, relative);
    await mkdir(path.dirname(saved), { recursive: true });
    await copyFile(item.destination, saved);
  }
  await mkdir(path.dirname(item.destination), { recursive: true });
  await atomicCopy(item.source, item.destination, item.current.mode || Number.parseInt(item.mode || '0644', 8));
  const after = await inspect(item.destination);
  if (!after.exists || after.sha256 !== item.sha256) {
    throw new Error(`Post-install checksum verification failed for ${relative}.`);
  }
  metadata.files.push({
    path: relative,
    action: item.action,
    existedBefore: item.current.exists,
    previousSha256: item.current.sha256,
    previousMode: item.current.mode,
    installedSha256: item.sha256,
  });
}

if (metadata.files.length) {
  await mkdir(backupRoot, { recursive: true });
  await writeFile(
    path.join(backupRoot, 'INSTALL.json'),
    `${JSON.stringify(metadata, null, 2)}\n`,
    { mode: 0o600 },
  );
}

const route = await inspect(path.join(targetRoot, 'routes/docs.js'));
const packageRoute = plan.find((item) => item.path === 'routes/docs.js');
if (packageRoute && route.sha256 === packageRoute.sha256) {
  await assertRouteContract(path.join(targetRoot, 'routes/docs.js'));
}

process.stdout.write(`${JSON.stringify({
  ...publicPlan,
  applied: metadata.files.length,
  backup: metadata.files.length ? backupRoot : null,
  verified: true,
}, null, 2)}\n`);

function summarize(items) {
  const counts = {
    create: 0,
    repair: 0,
    replace: 0,
    unchanged: 0,
    skipped: 0,
  };
  for (const item of items) {
    if (item.action === 'create') counts.create++;
    else if (item.action === 'repair-v1.0.0') counts.repair++;
    else if (item.action === 'replace-forced') counts.replace++;
    else if (item.action === 'unchanged') counts.unchanged++;
    else counts.skipped++;
  }
  return counts;
}

function resolveRoot(args) {
  const inline = args.find((arg) => arg.startsWith('--root='));
  if (inline) return path.resolve(inline.slice('--root='.length));
  const index = args.indexOf('--root');
  if (index !== -1 && args[index + 1] && !args[index + 1].startsWith('--')) {
    return path.resolve(args[index + 1]);
  }
  return process.cwd();
}

async function inspect(file) {
  try {
    const [bytes, information] = await Promise.all([readFile(file), stat(file)]);
    return {
      exists: true,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      mode: information.mode & 0o777,
    };
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      return { exists: false, sha256: null, mode: null };
    }
    throw error;
  }
}

async function atomicCopy(source, destination, mode) {
  const temporary = `${destination}.rawnode-install-${process.pid}-${Date.now()}`;
  try {
    const bytes = await readFile(source);
    await writeFile(temporary, bytes, { mode: mode || 0o644 });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

async function assertRouteContract(file) {
  const source = await readFile(file, 'utf8');
  if (!/import\s*\{\s*Router\s*\}\s*from\s*['"]#Router['"]\s*;/.test(source)) {
    throw new Error("routes/docs.js must import the named Router facade from '#Router'.");
  }
  if (/import\s+Router\s+from\s*['"]#Router['"]/.test(source)) {
    throw new Error("routes/docs.js requests a non-existent default '#Router' export.");
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
