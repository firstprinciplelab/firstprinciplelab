#!/usr/bin/env node
'use strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root = process.cwd();
function run(command, args, cwd = root) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`)));
  });
}
const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-config-consumer-'));
try {
  const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
  const metadata = JSON.parse(packed.stdout);
  const tarball = path.join(temporary, metadata[0].filename);
  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer, { recursive: true });
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer);
  await writeFile(path.join(consumer, 'consumer.mjs'), `
    import configDefault, { createConfig, Config, ConfigKernel, SchemaManager, auditEnvText } from 'rawnode-config';
    import { PatchKeyRing } from 'rawnode-config/security';
    import { createTestConfig } from 'rawnode-config/testing';
    const config = createConfig({ profile: 'compat' });
    config.loadSnapshot({ app: { name: 'installed' } }, { allowSet: true });
    if (config('app').get('name') !== 'installed') throw new Error('callable facade failed');
    if (typeof configDefault !== 'function') throw new Error('default export is not callable');
    if (!(new ConfigKernel()) || !(new SchemaManager()) || !(new Config()) || !(new PatchKeyRing()) || !createTestConfig()) throw new Error('subpath surface failed');
    if (!auditEnvText('APP_ENV=test').ok) throw new Error('env audit failed');
    await config.close();
    process.stdout.write('consumer-ok');
  `);
  const result = await run(process.execPath, ['consumer.mjs'], consumer);
  if (result.stdout !== 'consumer-ok') throw new Error(`Unexpected consumer output: ${result.stdout}`);
  process.stdout.write(`Installed package consumer: OK (${path.basename(tarball)})\n`);
} finally { await rm(temporary, { recursive: true, force: true }); }
