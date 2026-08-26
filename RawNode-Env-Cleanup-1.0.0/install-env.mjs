#!/usr/bin/env node
'use strict';

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const packageRoot = path.dirname(new URL(import.meta.url).pathname);
const projectRoot = path.resolve(process.argv[2] || process.cwd());
const dryRun = process.argv.includes('--dry-run');
const source = path.join(packageRoot, '.env.cleaned.local');
const target = path.join(projectRoot, '.env');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(projectRoot, 'storage', 'framework', 'env-backups');
const backup = path.join(backupDir, `.env.${timestamp}.bak`);

const contents = await readFile(source);
if (dryRun) {
  process.stdout.write(JSON.stringify({ ok: true, dryRun: true, source, target, backup }, null, 2) + '\n');
  process.exit(0);
}

await mkdir(backupDir, { recursive: true });
try { await copyFile(target, backup); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
await writeFile(target, contents, { mode: 0o600 });
process.stdout.write(JSON.stringify({ ok: true, installed: target, backup }, null, 2) + '\n');
