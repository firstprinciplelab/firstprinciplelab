'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const moduleUrl = (relative) => pathToFileURL(path.join(root, relative)).href;

function run(script, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: options.cwd,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs || 4_000);
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
  });
}

async function createFixture(directory) {
  const source = `
import net from 'node:net';
import { Command } from ${JSON.stringify(moduleUrl('src/console/Command.js'))};
import { CommandRegistry } from ${JSON.stringify(moduleUrl('src/console/CommandRegistry.js'))};
import { Kernel } from ${JSON.stringify(moduleUrl('src/console/Kernel.js'))};
import { BootProfileResolver } from ${JSON.stringify(moduleUrl('src/console/execution/BootProfileResolver.js'))};
import { ConsoleLauncher } from ${JSON.stringify(moduleUrl('src/console/launcher/ConsoleLauncher.js'))};

const services = new Map();
const app = {
  container: null,
  isBooted: false,
  resolve(key) { return services.get(key); },
  async resolveAsync(key) { return services.get(key); },
  has(key) { return services.has(key); },
  bound(key) { return services.has(key); },
};
app.container = app;
class Runtime {
  setApplication() { return this; }
  async prepare() {}
  async boot() { return app; }
  async shutdown() {}
  snapshot() { return {}; }
}
const resolver = new BootProfileResolver({ application: app, runtime: new Runtime() });
const registry = new CommandRegistry(app, { strict: true });
class ProbeCommand extends Command {
  constructor(application) { super(application); this.signature = 'probe'; this.description = 'finite probe'; }
  async handle() { return { ok: true, marker: 'finite-complete' }; }
}
class LeakCommand extends Command {
  constructor(application) { super(application); this.signature = 'leak'; this.description = 'unauthorized listener probe'; }
  async handle() { const server = net.createServer(); server.listen(0, '127.0.0.1'); return { ok: true }; }
}
class ServeProbeCommand extends Command {
  constructor(application) { super(application); this.signature = 'serve'; this.description = 'occupied-port probe'; }
  async handle() {
    const server = net.createServer();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(Number(process.env.PORT), '127.0.0.1', resolve);
    });
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return { ok: true };
  }
}
registry.add(ProbeCommand);
registry.add(LeakCommand);
registry.add(ServeProbeCommand);
const kernel = new Kernel(app, { registry, bootResolver: resolver });
const manager = { run: (argv, options) => kernel.handle(argv, options), close: () => kernel.close() };
services.set('console.manager', manager);
services.set('unified.manager', { state: 'standby' });
const launcher = new ConsoleLauncher({ application: app, bootResolver: resolver, signals: false });
await launcher.run(process.argv);
`;
  const file = path.join(directory, 'fixture.mjs');
  await writeFile(file, source, 'utf8');
  return file;
}

test('finite JSON command emits one document, exits promptly, and does not start a listener', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-console-spawn-'));
  try {
    const script = await createFixture(directory);
    const result = await run(script, ['probe', '--json'], { cwd: directory });
    assert.equal(result.timedOut, false);
    assert.equal(result.code, 0, result.stderr);
    const document = JSON.parse(result.stdout);
    assert.equal(document.ok, true);
    assert.doesNotMatch(result.stdout, /Boot complete|Unified|UDP Engine|listening/i);
    assert.doesNotMatch(result.stderr, /MaxListenersExceededWarning/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('primitive guard turns an unauthorized listener attempt into a structured failure', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-console-spawn-'));
  try {
    const script = await createFixture(directory);
    const result = await run(script, ['leak', '--json'], { cwd: directory });
    assert.equal(result.timedOut, false);
    assert.equal(result.code, 5);
    const document = JSON.parse(result.stdout);
    assert.equal(document.ok, false);
    assert.equal(document.error.code, 'RUNTIME_START_DENIED');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('occupied RawNode port does not affect finite command but produces EADDRINUSE for serve', async () => {
  const sentinel = net.createServer();
  sentinel.listen(0, '127.0.0.1');
  await once(sentinel, 'listening');
  const port = sentinel.address().port;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-console-spawn-'));
  try {
    const script = await createFixture(directory);
    const finite = await run(script, ['probe', '--json'], { cwd: directory, env: { PORT: String(port) } });
    assert.equal(finite.code, 0, finite.stderr);
    const serve = await run(script, ['serve', '--json'], { cwd: directory, env: { PORT: String(port) } });
    assert.equal(serve.timedOut, false);
    assert.notEqual(serve.code, 0);
    const document = JSON.parse(serve.stdout);
    assert.equal(document.ok, false);
    assert.match(JSON.stringify(document), /EADDRINUSE|address already in use/i);
  } finally {
    await new Promise((resolve, reject) => sentinel.close((error) => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
