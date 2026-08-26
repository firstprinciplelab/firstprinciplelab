#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { access, chmod, copyFile, mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const releaseRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(releaseRoot, 'resources', 'assets', 'js', 'reactive');
const args = process.argv.slice(2);
const flags = new Set(args.filter((value) => value.startsWith('--')));
const positional = args.filter((value) => !value.startsWith('--'));
const projectRoot = path.resolve(positional[0] || process.cwd());
const targetRoot = path.join(projectRoot, 'resources', 'assets', 'js', 'reactive');
const full = flags.has('--full');
const dryRun = flags.has('--dry-run');
const noBackup = flags.has('--no-backup');
const verifyOnly = flags.has('--verify-only');
const json = flags.has('--json');

const FOCUSED_FILES = Object.freeze([
  'core/Controller.js',
  'core/Model.js',
  'core/MvcSupport.js',
  'core/RadixRouter.js',
  'core/Route.js',
  'core/Router.js',
  'core/Store.js',
  'core/index.js',
  'core/mvc.js',
  'providers/RouteServiceProvider.js',
  'router/RouteContext.js',
  'package.json',
  'MANIFEST.json',
  'tsconfig.types.json',
  'tests/mvc-enterprise-core.test.js',
  'tests/types/mvc-consumer.ts',
]);
const FOCUSED_DIRECTORIES = Object.freeze(['types', 'tools']);

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function relative(value) {
  return path.relative(projectRoot, value).split(path.sep).join('/');
}

async function exists(file) {
  try { await access(file); return true; }
  catch { return false; }
}

async function hashFile(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function walk(directory, base = directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, base, output);
    else if (entry.isFile()) output.push(path.relative(base, absolute));
  }
  return output;
}

async function selectedFiles() {
  if (full) return walk(sourceRoot);
  const files = new Set(FOCUSED_FILES);
  for (const directory of FOCUSED_DIRECTORIES) {
    const absolute = path.join(sourceRoot, directory);
    if (!await exists(absolute)) continue;
    for (const child of await walk(absolute, sourceRoot)) files.add(child);
  }
  return [...files].sort();
}

async function atomicCopy(source, target) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.rawnode-install-${process.pid}-${Math.random().toString(36).slice(2)}`;
  try {
    await copyFile(source, temporary);
    const information = await stat(source);
    await chmod(temporary, information.mode & 0o777).catch(() => {});
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

if (!await exists(sourceRoot)) throw new Error(`Release source is missing: ${sourceRoot}`);
if (!await exists(projectRoot)) throw new Error(`Project root does not exist: ${projectRoot}`);

const files = await selectedFiles();
const backupRoot = path.join(projectRoot, 'storage', 'backups', 'rawnode-reactive-mvc-enterprise', timestamp());
const report = {
  version: '2.1.0-enterprise.1',
  mode: full ? 'full' : 'focused',
  projectRoot,
  targetRoot,
  dryRun,
  verifyOnly,
  backupRoot: noBackup ? null : backupRoot,
  selected: files.length,
  copied: [],
  unchanged: [],
  missing: [],
  mismatched: [],
  backedUp: [],
};

for (const rel of files) {
  const source = path.join(sourceRoot, rel);
  const target = path.join(targetRoot, rel);
  if (!await exists(source)) {
    report.missing.push(rel);
    continue;
  }

  const sourceHash = await hashFile(source);
  const targetExists = await exists(target);
  const targetHash = targetExists ? await hashFile(target) : null;
  if (sourceHash === targetHash) {
    report.unchanged.push(rel);
    continue;
  }

  if (verifyOnly) {
    report.mismatched.push({ path: rel, expected: sourceHash, actual: targetHash });
    continue;
  }

  if (dryRun) {
    report.copied.push({ path: rel, dryRun: true, replacing: targetExists });
    continue;
  }

  if (targetExists && !noBackup) {
    const backup = path.join(backupRoot, rel);
    await mkdir(path.dirname(backup), { recursive: true });
    await copyFile(target, backup);
    report.backedUp.push(relative(backup));
  }

  await atomicCopy(source, target);
  const installedHash = await hashFile(target);
  if (installedHash !== sourceHash) {
    throw new Error(`Post-install hash mismatch for ${rel}`);
  }
  report.copied.push({ path: rel, replacing: targetExists });
}

report.ok = report.missing.length === 0 && report.mismatched.length === 0;

if (json) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  process.stdout.write([
    `RawNode Reactive MVC Enterprise ${report.version}`,
    `Mode:       ${report.mode}`,
    `Target:     ${targetRoot}`,
    `Selected:   ${report.selected}`,
    `Changed:    ${report.copied.length}`,
    `Unchanged:  ${report.unchanged.length}`,
    `Missing:    ${report.missing.length}`,
    `Mismatched: ${report.mismatched.length}`,
    report.backupRoot && report.backedUp.length ? `Backup:     ${report.backupRoot}` : null,
    report.ok ? 'Status:     OK' : 'Status:     FAILED',
  ].filter(Boolean).join('\n') + '\n');
}

if (!report.ok) process.exitCode = 2;
