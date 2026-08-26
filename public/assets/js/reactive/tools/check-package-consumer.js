#!/usr/bin/env node
'use strict';

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
function run(command, args, cwd = root) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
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

const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-reactive-consumer-'));
try {
  const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
  const metadata = JSON.parse(packed.stdout);
  const tarball = path.join(temporary, metadata[0].filename);
  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer, { recursive: true });
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer);
  await writeFile(path.join(consumer, 'consumer.mjs'), `
    import createRuntime, { signal, component, createReactiveRuntime, AssetManifest, LiveConnection } from 'rawnode-reactive';
    import { createEnterpriseRouter, route } from 'rawnode-reactive/router';
    import { ReactiveSecurityPolicy } from 'rawnode-reactive/security';
    import { StateSerializer } from 'rawnode-reactive/ssr';
    import { createTestRuntime } from 'rawnode-reactive/testing';
    import { Controller, Model, Router as MvcRouter, RadixRouter, Route, createStore } from 'rawnode-reactive/mvc';
    import * as legacy from 'rawnode-reactive/legacy';
    if (typeof createRuntime !== 'function' || typeof component !== 'function' || typeof signal !== 'function') throw new Error('root compatibility surface missing');
    if (typeof legacy.createRouter !== 'function') throw new Error('legacy router surface missing');
    const runtime = createReactiveRuntime({ profile: 'test', assets: { document: null } });
    const manifest = new AssetManifest([{ id: 'page', type: 'style', url: '/page.css' }]);
    if (!manifest.has('page')) throw new Error('asset manifest failed');
    const router = createEnterpriseRouter({ runtime, routes: [route('/users/:id').name('users.show').build()] });
    if (router.url('users.show', { id: 1 }) !== '/users/1') throw new Error('router failed');
    if (!(new ReactiveSecurityPolicy({ profile: 'strict' })) || !(new StateSerializer())) throw new Error('subpath constructor failed');
    if (typeof LiveConnection !== 'function' || typeof createTestRuntime !== 'function') throw new Error('enterprise exports missing');
    if ([Controller, Model, MvcRouter, RadixRouter, Route, createStore].some((value) => typeof value !== 'function')) throw new Error('MVC subpath surface missing');
    const mvcTable = new RadixRouter();
    mvcTable.add('GET', '/health', () => true, { name: 'health' });
    if (mvcTable.url('health') !== '/health') throw new Error('MVC radix router failed');
    await router.close();
    await runtime.close();
    process.stdout.write('consumer-ok');
  `);
  const result = await run(process.execPath, ['consumer.mjs'], consumer);
  if (result.stdout !== 'consumer-ok') throw new Error(`Unexpected consumer output: ${result.stdout}`);
  process.stdout.write(`Installed package consumer: OK (${path.basename(tarball)})\n`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
