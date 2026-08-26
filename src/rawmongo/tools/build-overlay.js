#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile, chmod } from 'node:fs/promises';
import path from 'node:path';

const currentRoot = path.resolve(process.argv[2] || process.cwd());
const baselineRoot = path.resolve(process.argv[3] || process.env.RAWMONGO_BASELINE_ROOT || '');
const outputRoot = path.resolve(process.argv[4] || path.join(path.dirname(currentRoot), 'rawmongo-enterprise-overlay'));
if (!process.argv[3] && !process.env.RAWMONGO_BASELINE_ROOT) throw new Error('Pass a baseline directory or set RAWMONGO_BASELINE_ROOT.');

const excludedDirectories = new Set(['.git', 'node_modules', 'coverage', 'validation']);
const excludedFiles = new Set(['MANIFEST.json', 'MANIFEST.enterprise.json', 'OVERLAY.json', 'UPGRADE_REPORT.md', 'validation-summary.json']);
const payloadRoot = path.join(outputRoot, 'payload');

const INSTALLER = String.raw`#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const targetArgument = args.find((value) => !value.startsWith('--'));
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
if (!targetArgument) throw new Error('Usage: node install.mjs /absolute/path/to/src/rawmongo [--dry-run] [--force]');
const targetRoot = await realpath(path.resolve(targetArgument));
const payloadRoot = path.join(here, 'payload');
const manifest = JSON.parse(await readFile(path.join(here, 'OVERLAY.json'), 'utf8'));
const timestamp = new Date().toISOString().replaceAll(':', '').replaceAll('.', '');
const backupRoot = path.resolve(targetRoot, '..', '.rawnode', 'backups', 'rawmongo-enterprise', timestamp);
const report = { schemaVersion: 1, overlay: manifest.version, target: targetRoot, dryRun, force, backupRoot, applied: [], skipped: [], conflicts: [], generatedAt: new Date().toISOString() };

function inside(root, candidate) { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function hash(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
async function exists(file) { try { await stat(file); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; } }
async function assertNoSymlink(root, candidate) {
  let current = candidate;
  while (inside(root, current) && current !== root) {
    try { if ((await lstat(current)).isSymbolicLink()) throw new Error('Installer refuses symbolic-link target: ' + current); }
    catch (error) { if (error?.code !== 'ENOENT') throw error; }
    current = path.dirname(current);
  }
}

for (const entry of manifest.entries) {
  const payload = path.resolve(payloadRoot, entry.path);
  const target = path.resolve(targetRoot, entry.path);
  if (!inside(payloadRoot, payload) || !inside(targetRoot, target)) throw new Error('Unsafe overlay path: ' + entry.path);
  const payloadBytes = await readFile(payload);
  if (hash(payloadBytes) !== entry.sha256) throw new Error('Overlay payload hash mismatch: ' + entry.path);
  await assertNoSymlink(targetRoot, target);
  const targetExists = await exists(target);
  if (targetExists) {
    const currentBytes = await readFile(target);
    const currentHash = hash(currentBytes);
    if (currentHash === entry.sha256) { report.skipped.push({ path: entry.path, reason: 'already-current' }); continue; }
    const compatible = entry.action === 'replace' && entry.baselineSha256 && currentHash === entry.baselineSha256;
    if (!compatible && !force) { report.conflicts.push({ path: entry.path, expected: entry.baselineSha256, actual: currentHash, action: entry.action }); continue; }
  }
  report.applied.push({ path: entry.path, action: targetExists ? 'replace' : 'create' });
  if (dryRun) continue;
  if (targetExists) {
    const backup = path.join(backupRoot, entry.path);
    await mkdir(path.dirname(backup), { recursive: true });
    await copyFile(target, backup);
  }
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = target + '.rawmongo-enterprise-' + process.pid + '.tmp';
  await writeFile(temporary, payloadBytes, { mode: Number.parseInt(entry.mode, 8) || 0o644 });
  await rename(temporary, target);
}

if (report.conflicts.length && !force) {
  process.stderr.write(JSON.stringify(report, null, 2) + '\n');
  process.exitCode = 2;
} else {
  if (!dryRun) await writeFile(path.join(targetRoot, '.rawmongo-enterprise-install.json'), JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
`;


async function walk(root, directory = root, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (entry.isDirectory()) await walk(root, absolute, output);
    else if (entry.isFile() && !excludedFiles.has(relative)) output.push({ absolute, relative });
  }
  return output;
}
function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
async function optionalBytes(file) { try { return await readFile(file); } catch (error) { if (error?.code === 'ENOENT') return null; throw error; } }

await rm(outputRoot, { recursive: true, force: true });
await mkdir(payloadRoot, { recursive: true });
const entries = [];
for (const file of await walk(currentRoot)) {
  const current = await readFile(file.absolute);
  const baselinePath = path.join(baselineRoot, file.relative);
  const baseline = await optionalBytes(baselinePath);
  if (baseline && current.equals(baseline)) continue;
  const info = await stat(file.absolute);
  const destination = path.join(payloadRoot, file.relative);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(file.absolute, destination);
  await chmod(destination, info.mode & 0o777);
  entries.push({
    path: file.relative,
    action: baseline ? 'replace' : 'create',
    bytes: current.byteLength,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: sha256(current),
    baselineSha256: baseline ? sha256(baseline) : null,
  });
}
entries.sort((left, right) => left.path.localeCompare(right.path));

const overlay = {
  schemaVersion: 1,
  name: 'RawMongo Enterprise vNext Additive Overlay',
  version: '2026.08.04-enterprise-vnext',
  generatedAt: new Date().toISOString(),
  baseline: 'uploaded-known-good-rawmongo',
  policy: {
    deleteFiles: false,
    backupBeforeReplace: true,
    rejectModifiedBaselineByDefault: true,
    atomicWrites: true,
    externalDependencies: 0,
  },
  summary: {
    files: entries.length,
    create: entries.filter((entry) => entry.action === 'create').length,
    replace: entries.filter((entry) => entry.action === 'replace').length,
    bytes: entries.reduce((total, entry) => total + entry.bytes, 0),
  },
  entries,
};
await writeFile(path.join(outputRoot, 'OVERLAY.json'), `${JSON.stringify(overlay, null, 2)}\n`);
await writeFile(path.join(outputRoot, 'APPLY.md'), `# Apply the RawMongo Enterprise overlay\n\nThe installer is non-destructive: it never deletes target files, verifies payload hashes, rejects locally modified baseline files by default, writes atomically, and backs up every replaced file.\n\n\`\`\`bash\nnode install.mjs /absolute/path/to/src/rawmongo --dry-run\nnode install.mjs /absolute/path/to/src/rawmongo\n\`\`\`\n\nUse \`--force\` only after reviewing reported conflicts. Backups are written below the target's project-adjacent \`.rawnode/backups/rawmongo-enterprise/<timestamp>\` directory.\n`);
await writeFile(path.join(outputRoot, 'install.mjs'), INSTALLER);
await chmod(path.join(outputRoot, 'install.mjs'), 0o755);
process.stdout.write(`${outputRoot}\n`);

