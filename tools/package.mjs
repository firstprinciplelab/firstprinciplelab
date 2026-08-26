#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const metadata = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
const archiveRoot = 'rawnode-console-v2';
const fixedTime = new Date('2026-07-28T00:00:00.000Z');

function outputArgument(argv) {
  const index = argv.indexOf('--output');
  if (index < 0) return null;
  if (!argv[index + 1]) throw new Error('--output requires a file path.');
  return argv[index + 1];
}

async function stageDirectory(source, destination, relative = '') {
  const entries = await readdir(source, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (!relative && ['dist', 'node_modules', '.git'].includes(entry.name)) continue;
    const childRelative = path.join(relative, entry.name);
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    const info = await lstat(from);
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to package symbolic link: ${childRelative}`);
    }
    if (info.isDirectory()) {
      await mkdir(to, { recursive: true, mode: info.mode & 0o777 });
      await stageDirectory(from, to, childRelative);
      await chmod(to, info.mode & 0o777);
      await utimes(to, fixedTime, fixedTime);
      continue;
    }
    if (!info.isFile()) continue;
    await copyFile(from, to);
    await chmod(to, info.mode & 0o777);
    await utimes(to, fixedTime, fixedTime);
  }
}

async function filesUnder(root, prefix = '') {
  const output = [];
  const entries = await readdir(root, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name);
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) output.push(...await filesUnder(absolute, relative));
    else if (entry.isFile()) output.push(relative);
  }
  return output;
}

const requested = outputArgument(process.argv.slice(2));
const output = path.resolve(
  requested || path.join(packageRoot, 'dist', `${archiveRoot}-${metadata.version}.zip`),
);
if (path.extname(output).toLowerCase() !== '.zip') {
  throw new Error('Package output must use the .zip extension.');
}

await mkdir(path.dirname(output), { recursive: true });
const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'rawnode-console-package-'));
const stagedPackage = path.join(temporaryRoot, archiveRoot);
const temporaryArchive = `${output}.tmp-${process.pid}`;
const temporaryChecksum = `${output}.sha256.tmp-${process.pid}`;

try {
  await mkdir(stagedPackage, { recursive: true });
  await stageDirectory(packageRoot, stagedPackage);
  const files = await filesUnder(stagedPackage, archiveRoot);
  if (files.some((file) => file.includes('\n'))) {
    throw new Error('Cannot package file names containing newlines.');
  }

  const zip = spawnSync('zip', ['-X', '-q', temporaryArchive, '-@'], {
    cwd: temporaryRoot,
    input: `${files.join('\n')}\n`,
    encoding: 'utf8',
    timeout: 120_000,
    windowsHide: true,
  });
  if (zip.error || zip.status !== 0) {
    throw new Error(String(zip.stderr || zip.error?.message || 'zip failed').trim());
  }

  const digest = createHash('sha256')
    .update(await readFile(temporaryArchive))
    .digest('hex');
  await writeFile(
    temporaryChecksum,
    `${digest}  ${path.basename(output)}\n`,
    { encoding: 'utf8', mode: 0o644 },
  );
  await rename(temporaryArchive, output);
  await rename(temporaryChecksum, `${output}.sha256`);
  process.stdout.write(`Created ${output}\nSHA-256 ${digest}\nFiles ${files.length}\n`);
} finally {
  await rm(temporaryArchive, { force: true }).catch(() => {});
  await rm(temporaryChecksum, { force: true }).catch(() => {});
  await rm(temporaryRoot, { recursive: true, force: true }).catch(() => {});
}
