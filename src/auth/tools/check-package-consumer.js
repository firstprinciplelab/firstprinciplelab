#!/usr/bin/env node
'use strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function run(command, args, cwd = root) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`)));
  });
}

const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-auth-consumer-'));
try {
  const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary]);
  const metadata = JSON.parse(packed.stdout);
  const tarball = path.join(temporary, metadata[0].filename);
  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer, { recursive: true });
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], consumer);
  await writeFile(path.join(consumer, 'consumer.mjs'), `
    import Auth, { AuthManager, AuthPrincipal, AuthenticationResult, CredentialBroker } from 'rawnode-auth';
    import { IdentityPlatform } from 'rawnode-auth/identity';
    import config from 'rawnode-auth/config';
    import { MemoryAuthSession, FakeClock } from 'rawnode-auth/testing';
    import { AuthServiceProvider } from 'rawnode-auth/provider';
    import { createAuthMiddleware } from 'rawnode-auth/middleware';
    if (!Auth || typeof AuthManager !== 'function' || typeof IdentityPlatform !== 'function') throw new Error('root/identity exports unavailable');
    if (typeof AuthServiceProvider !== 'function' || typeof createAuthMiddleware !== 'function') throw new Error('provider/middleware exports unavailable');
    if (!config.defaults || !(new MemoryAuthSession()) || !(new FakeClock())) throw new Error('config/testing exports unavailable');
    const principal = AuthPrincipal.fromUser({ id: 'consumer' }, { guard: 'web', assurance: 1 });
    const result = AuthenticationResult.authenticated(principal);
    const broker = new CredentialBroker({ conflictPolicy: 'reject' });
    if (!result.authenticated || !broker) throw new Error('identity contracts failed');
    const hasher = { async hash(v){return 'fake$'+v;}, async verify(v,h){return h==='fake$'+v;}, needsRehash(){return false;} };
    const auth = new AuthManager({ profile:'test', defaults:{guard:'web',provider:'users'}, guards:{web:{driver:'session',provider:'users',remember:false}}, providers:{users:{driver:'memory',users:[]}}, hashing:{secret:'0123456789abcdef0123456789abcdef'}, keys:{masterKey:'0123456789abcdef0123456789abcdef'}, mfa:{enabled:false,store:'memory'}, atomic:{driver:'memory',required:true}, diagnostics:{failFast:false}, security:{allowMemoryProviderInProduction:true} }, { hasher, logger:{debug(){},info(){},warn(){},error(){},log(){}} });
    await auth.close();
    process.stdout.write('consumer-ok');
  `);
  const result = await run(process.execPath, ['consumer.mjs'], consumer);
  if (result.stdout !== 'consumer-ok') throw new Error(`Unexpected consumer output: ${result.stdout}`);
  process.stdout.write(`Installed package consumer: OK (${path.basename(tarball)})\n`);
} finally { await rm(temporary, { recursive: true, force: true }); }
