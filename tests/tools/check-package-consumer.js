#!/usr/bin/env node
'use strict';

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args, cwd = root) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`));
    });
  });
}

const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-session-consumer-'));
try {
  const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
  const metadata = JSON.parse(packed.stdout);
  const tarball = path.join(temporary, metadata[0].filename);
  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer, { recursive: true });
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer);
  await writeFile(path.join(consumer, 'consumer.mjs'), `
    import Session, {
      MemoryStore,
      SessionManager,
      createSessionMiddleware,
      SessionServiceProvider,
    } from '@rawnode/session';
    import { SessionRequestHarness } from '@rawnode/session/testing';
    import SessionFacade from '@rawnode/session/facade';
    import sessionContext from '@rawnode/session/context';
    import Provider from '@rawnode/session/provider';
    import config from '@rawnode/session/config';

    if (Session !== createSessionMiddleware) throw new Error('default export mismatch');
    if (Provider !== SessionServiceProvider) throw new Error('provider identity mismatch');
    if (typeof SessionFacade.current !== 'function') throw new Error('facade subpath unavailable');
    if (typeof sessionContext.run !== 'function') throw new Error('context subpath unavailable');
    if (!config || typeof config !== 'object') throw new Error('config export unavailable');

    const store = new MemoryStore({ autoPrune: false });
    const manager = new SessionManager({
      profile: 'test',
      secret: Buffer.alloc(32, 7),
      store,
      ownsStore: true,
      conflict: 'reject',
    });
    const harness = new SessionRequestHarness({ manager });
    await harness.request({}, (session) => {
      session.put('installed', true);
      session.flash('success', 'consumer-ok');
    });
    const request = await harness.request();
    if (request.session.get('installed') !== true) throw new Error('installed package roundtrip failed');
    if (request.session.flash('success') !== 'consumer-ok') throw new Error('installed package flash failed');
    await harness.close();
    await manager.close();
    process.stdout.write('consumer-ok');
  `);
  const result = await run(process.execPath, ['consumer.mjs'], consumer);
  if (result.stdout !== 'consumer-ok') throw new Error(`Unexpected consumer output: ${result.stdout}`);
  process.stdout.write(`Installed-package consumer: OK (${path.basename(tarball)})\n`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
