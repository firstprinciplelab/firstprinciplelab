#!/usr/bin/env node
'use strict';
import { access, cp, mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const temporary = await mkdtemp(path.join(os.tmpdir(), 'rawnode-live-assets-'));
const destination = path.join(temporary, 'public/assets/rawnode');
try {
  await mkdir(destination, { recursive: true });
  await cp(path.join(root, 'reference/browser/live.js'), path.join(destination, 'live.js'));
  await cp(path.join(root, 'vendor/app/resources/assets/js/live'), path.join(destination, 'live'), { recursive: true });
  await cp(path.join(root, 'vendor/app/resources/assets/js/rawnode-ws'), path.join(destination, 'rawnode-ws'), { recursive: true });
  await access(path.join(destination, 'live/transport/LiveClientTransport.js'));
  await access(path.join(destination, 'rawnode-ws/client/index.js'));
  const transport = await readFile(path.join(destination, 'live/transport/LiveClientTransport.js'), 'utf8');
  if (!transport.includes("../../rawnode-ws/client/index.js")) throw new Error('Transport no longer references the published RawSocketClient graph.');
  const verifier = path.join(root, 'examples/live/01-install-and-assets/verify-published-assets.mjs');
  const output = await run(process.execPath, [verifier, destination], root);
  const result = JSON.parse(output.stdout);
  process.stdout.write(JSON.stringify({ ok: true, modules: result.modules, destination: '<temporary>' }) + '\n');
} finally { await rm(temporary, { recursive: true, force: true }); }
function run(command, args, cwd) { return new Promise((resolve, reject) => { const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }); let stdout=''; let stderr=''; child.stdout.on('data',(c)=>stdout+=c); child.stderr.on('data',(c)=>stderr+=c); child.once('error',reject); child.once('close',(code)=>code===0?resolve({stdout,stderr}):reject(new Error(`${command} failed (${code})\n${stdout}\n${stderr}`))); }); }
