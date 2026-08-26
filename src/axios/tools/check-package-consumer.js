#!/usr/bin/env node
'use strict';

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();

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

const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-axios-consumer-'));
try {
  const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
  const metadata = JSON.parse(packed.stdout);
  const tarball = path.join(temporary, metadata[0].filename);
  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer, { recursive: true });
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer);

  await writeFile(path.join(consumer, 'consumer.mjs'), `
    import Axios, { createHttpClient, FakeTransport, Http, AxiosConfiguration } from '@rawnodejs/axios';
    import { OutboundSecurityPolicy } from '@rawnodejs/axios/security';
    import { HttpMetrics } from '@rawnodejs/axios/observability';
    import { AxiosServiceProvider } from '@rawnodejs/axios/integrations';
    import config from '@rawnodejs/axios/config';
    import Legacy from '@rawnodejs/axios/legacy';

    if (Axios !== Legacy || typeof AxiosServiceProvider !== 'function') throw new Error('Compatibility/integration exports failed');
    if (!config.profile || !(new AxiosConfiguration({ profile: 'compat' }))) throw new Error('Config export failed');
    if (!(new OutboundSecurityPolicy({ allowPrivateNetworks: true })) || !(new HttpMetrics())) throw new Error('Subpath exports failed');

    const fake = new FakeTransport({ preventStray: true }).fake('*', {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { installed: true },
    });
    const client = createHttpClient({ profile: 'compat', transport: fake, transportName: 'fake' });
    const response = await client.acceptJson().get('https://consumer.example.test/');
    if (response.data.installed !== true || Http.client == null) throw new Error('Modern runtime failed');
    await client.close();
    process.stdout.write('esm-ok');
  `);
  const esm = await run(process.execPath, ['consumer.mjs'], consumer);
  if (esm.stdout !== 'esm-ok') throw new Error(`Unexpected ESM output: ${esm.stdout}`);

  await writeFile(path.join(consumer, 'consumer.cjs'), `
    const Axios = require('@rawnodejs/axios');
    if (typeof Axios !== 'function' || Axios !== Axios.Axios) throw new Error('CJS constructor failed');
    if (Axios.axios === Axios.app) throw new Error('Eager compatibility instances must be independent');
    const instance = new Axios();
    if (typeof instance.GET !== 'function' || typeof instance.publish !== 'function') throw new Error('V1 surface failed');
    instance.destroy();
    Axios.loadEnterprise().then((enterprise) => {
      if (typeof enterprise.HttpClient !== 'function') throw new Error('Dynamic enterprise surface failed');
      process.stdout.write('cjs-ok');
    }).catch((error) => { console.error(error); process.exitCode = 1; });
  `);
  const cjs = await run(process.execPath, ['consumer.cjs'], consumer);
  if (cjs.stdout !== 'cjs-ok') throw new Error(`Unexpected CJS output: ${cjs.stdout}`);

  process.stdout.write(`Installed ESM and CommonJS consumers: OK (${path.basename(tarball)})\n`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
