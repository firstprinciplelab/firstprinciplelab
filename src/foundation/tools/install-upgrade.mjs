#!/usr/bin/env node
'use strict';

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE_ROOT = path.resolve(TOOL_DIR, '..');
const OVERLAY_ROOT = path.join(BUNDLE_ROOT, 'overlay');
const METADATA_FILE = '.rawnode-foundation-install.json';

function parseArgs(argv) {
  const options = {
    target: process.cwd(),
    apply: false,
    patchPackage: true,
    restore: null,
    verify: true,
    forcePackage: false,
  };

  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (value === '--apply') options.apply = true;
    else if (value === '--dry-run') options.apply = false;
    else if (value === '--no-package') options.patchPackage = false;
    else if (value === '--no-verify') options.verify = false;
    else if (value === '--force-package') options.forcePackage = true;
    else if (value === '--target') options.target = argv[++index];
    else if (value.startsWith('--target=')) options.target = value.slice('--target='.length);
    else if (value === '--restore') options.restore = argv[++index];
    else if (value.startsWith('--restore=')) options.restore = value.slice('--restore='.length);
    else if (value === '--help' || value === '-h') options.help = true;
    else throw new Error(`Unknown option: ${value}`);
  }

  options.target = path.resolve(String(options.target || process.cwd()));
  return options;
}

function usage() {
  return `RawNode Foundation enterprise upgrade installer\n\n` +
    `Dry-run (default):\n` +
    `  node tools/install-upgrade.mjs --target /path/to/rawnode\n\n` +
    `Apply with timestamped backup:\n` +
    `  node tools/install-upgrade.mjs --target /path/to/rawnode --apply\n\n` +
    `Restore a backup:\n` +
    `  node tools/install-upgrade.mjs --target /path/to/rawnode --restore .rawnode-upgrade-backup/<timestamp> --apply\n\n` +
    `Options:\n` +
    `  --no-package       Do not add package export entries\n` +
    `  --force-package    Replace conflicting ./foundation or ./support/facade exports\n` +
    `  --no-verify        Skip node --check after applying\n` +
    `  --dry-run          Explicitly preview without changing files\n`;
}

async function exists(file) {
  try { await stat(file); return true; } catch { return false; }
}

async function listFiles(root, base = root, output = []) {
  const entries = await readdir(root, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) await listFiles(absolute, base, output);
    else if (entry.isFile()) output.push(path.relative(base, absolute));
  }
  return output;
}

async function sha256(file) {
  const content = await readFile(file);
  return createHash('sha256').update(content).digest('hex');
}

async function atomicCopy(source, destination) {
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.rawnode-upgrade-${process.pid}-${Date.now()}`;
  await copyFile(source, temporary);
  await rename(temporary, destination);
}

async function atomicWriteJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.rawnode-upgrade-${process.pid}-${Date.now()}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, file);
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function patchPackageJson(target, backupRoot, report, options) {
  const packagePath = path.join(target, 'package.json');
  if (!(await exists(packagePath))) {
    report.warnings.push('package.json not found; package exports were not patched.');
    return;
  }

  const source = await readFile(packagePath, 'utf8');
  const pkg = JSON.parse(source);
  if (pkg.exports != null && (typeof pkg.exports !== 'object' || Array.isArray(pkg.exports))) {
    report.warnings.push('package.json exports is not an object; package exports were not patched.');
    return;
  }

  const desired = {
    './foundation': {
      types: './types/foundation.d.ts',
      import: './src/foundation/index.js',
    },
    './support/facade': {
      types: './types/support.d.ts',
      import: './src/support/Facade.js',
    },
  };

  pkg.exports ||= {};
  let changed = false;
  for (const [key, value] of Object.entries(desired)) {
    if (pkg.exports[key] && !options.forcePackage) {
      const current = JSON.stringify(pkg.exports[key]);
      if (current !== JSON.stringify(value)) {
        report.warnings.push(`Preserved conflicting package export ${key}; use --force-package to replace it.`);
      }
      continue;
    }
    if (JSON.stringify(pkg.exports[key]) !== JSON.stringify(value)) {
      pkg.exports[key] = value;
      changed = true;
    }
  }

  if (Array.isArray(pkg.files) && !pkg.files.includes('types')) {
    pkg.files.push('types');
    changed = true;
  }

  if (!changed) return;

  const backup = path.join(backupRoot, 'package.json');
  if (!(await exists(backup))) await atomicCopy(packagePath, backup);
  await atomicWriteJson(packagePath, pkg);
  report.packagePatched = true;
}

async function verifyJavaScript(target, relativeFiles) {
  const failures = [];
  for (const relative of relativeFiles) {
    if (!relative.endsWith('.js') && !relative.endsWith('.mjs')) continue;
    const absolute = path.join(target, relative);
    const result = spawnSync(process.execPath, ['--check', absolute], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.status !== 0) failures.push({ file: relative, stderr: result.stderr || result.stdout });
  }
  if (failures.length) {
    const message = failures.map((failure) => `${failure.file}\n${failure.stderr}`).join('\n');
    throw new Error(`Post-install syntax verification failed:\n${message}`);
  }
}

async function install(options) {
  if (!(await exists(OVERLAY_ROOT))) throw new Error(`Overlay not found: ${OVERLAY_ROOT}`);
  if (!(await exists(options.target))) throw new Error(`Target directory not found: ${options.target}`);

  const files = await listFiles(OVERLAY_ROOT);
  const plan = [];
  for (const relative of files) {
    const source = path.join(OVERLAY_ROOT, relative);
    const destination = path.join(options.target, relative);
    const destinationExists = await exists(destination);
    const same = destinationExists && (await sha256(source)) === (await sha256(destination));
    plan.push({ relative, destinationExists, same });
  }

  const changed = plan.filter((entry) => !entry.same);
  process.stdout.write(`RawNode Foundation enterprise overlay: ${files.length} files\n`);
  process.stdout.write(`Target: ${options.target}\n`);
  process.stdout.write(`Changes: ${changed.length}; unchanged: ${files.length - changed.length}\n`);
  for (const entry of changed) {
    process.stdout.write(`  ${entry.destinationExists ? 'replace' : 'create '} ${entry.relative}\n`);
  }

  if (!options.apply) {
    process.stdout.write('\nDry-run only. Re-run with --apply to install.\n');
    return;
  }

  const stamp = timestamp();
  const backupRoot = path.join(options.target, '.rawnode-upgrade-backup', stamp);
  const report = {
    schemaVersion: 1,
    installedAt: new Date().toISOString(),
    target: options.target,
    bundleRoot: BUNDLE_ROOT,
    backupRoot,
    created: [],
    replaced: [],
    unchanged: [],
    packagePatched: false,
    warnings: [],
  };

  await mkdir(backupRoot, { recursive: true });

  for (const entry of plan) {
    if (entry.same) {
      report.unchanged.push(entry.relative);
      continue;
    }

    const source = path.join(OVERLAY_ROOT, entry.relative);
    const destination = path.join(options.target, entry.relative);
    if (entry.destinationExists) {
      await atomicCopy(destination, path.join(backupRoot, entry.relative));
      report.replaced.push(entry.relative);
    } else {
      report.created.push(entry.relative);
    }
    await atomicCopy(source, destination);
  }

  if (options.patchPackage) await patchPackageJson(options.target, backupRoot, report, options);
  await atomicWriteJson(path.join(backupRoot, METADATA_FILE), report);

  try {
    if (options.verify) await verifyJavaScript(options.target, files);
  } catch (error) {
    report.warnings.push(error.message);
    await atomicWriteJson(path.join(backupRoot, METADATA_FILE), report);
    throw error;
  }

  await mkdir(path.join(options.target, '.rawnode-upgrade-reports'), { recursive: true });
  await atomicWriteJson(path.join(options.target, '.rawnode-upgrade-reports', `${stamp}.json`), report);

  process.stdout.write(`\nInstalled successfully.\nBackup: ${backupRoot}\n`);
  if (report.warnings.length) {
    for (const warning of report.warnings) process.stdout.write(`Warning: ${warning}\n`);
  }
}

async function restore(options) {
  const backupRoot = path.isAbsolute(options.restore)
    ? options.restore
    : path.resolve(options.target, options.restore);
  const metadataPath = path.join(backupRoot, METADATA_FILE);
  if (!(await exists(metadataPath))) throw new Error(`Backup metadata not found: ${metadataPath}`);

  const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
  process.stdout.write(`Restore backup: ${backupRoot}\nTarget: ${options.target}\n`);
  process.stdout.write(`Restore ${metadata.replaced?.length || 0} replaced files; remove ${metadata.created?.length || 0} created files.\n`);

  if (!options.apply) {
    process.stdout.write('\nDry-run only. Re-run with --apply to restore.\n');
    return;
  }

  for (const relative of metadata.created || []) {
    await rm(path.join(options.target, relative), { force: true });
  }
  for (const relative of metadata.replaced || []) {
    const source = path.join(backupRoot, relative);
    if (await exists(source)) await atomicCopy(source, path.join(options.target, relative));
  }
  if (metadata.packagePatched && await exists(path.join(backupRoot, 'package.json'))) {
    await atomicCopy(path.join(backupRoot, 'package.json'), path.join(options.target, 'package.json'));
  }

  process.stdout.write('Restore complete.\n');
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) process.stdout.write(usage());
  else if (options.restore) await restore(options);
  else await install(options);
} catch (error) {
  process.stderr.write(`[rawnode-foundation-upgrade] ${error?.stack || error}\n`);
  process.exitCode = 1;
}
