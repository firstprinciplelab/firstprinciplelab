'use strict';

import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
export const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const bin = path.join(packageRoot, 'bin', 'rnt');

export async function createProject({ type = 'module', files = {}, config = {} } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-test-project-'));
  await mkdir(path.join(root, 'node_modules'), { recursive: true });
  await symlink(packageRoot, path.join(root, 'node_modules', 'rawnode-test'), 'dir');
  await writeFile(path.join(root, 'package.json'), `${JSON.stringify({ name: 'fixture-project', private: true, type }, null, 2)}\n`);
  const normalized = {
    roots: ['tests'],
    include: ['**/*.test.js', '**/*.test.mjs', '**/*.test.cjs'],
    exclude: ['**/node_modules/**'],
    reporters: ['summary'],
    colors: { enabled: false },
    resources: { detectLeaks: 'off' },
    cache: { enabled: false, directory: '.rawnode-test/cache' },
    shuffle: false,
    seed: 'fixture-seed',
    ...config,
  };
  await writeFile(path.join(root, 'rawnode.test.mjs'), `export default ${JSON.stringify(normalized, null, 2)};\n`);
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }
  return root;
}

export async function runCli(project, args = [], options = {}) {
  try {
    const result = await exec(process.execPath, [bin, ...args], {
      cwd: project,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...(options.env || {}) },
      timeout: options.timeout || 20_000,
      maxBuffer: options.maxBuffer || 16 * 1024 * 1024,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    return {
      code: typeof error.code === 'number' ? error.code : (error.killed ? 124 : 1),
      stdout: error.stdout || '',
      stderr: error.stderr || error.message || '',
      error,
    };
  }
}

export function parseLastJsonLine(text) {
  const lines = String(text).trim().split(/\r?\n/).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index--) {
    try { return JSON.parse(lines[index]); } catch {}
  }
  throw new Error(`No JSON line found in output:\n${text}`);
}

export async function readJson(file) { return JSON.parse(await readFile(file, 'utf8')); }
export async function removeProject(root) { await rm(root, { recursive: true, force: true }); }
