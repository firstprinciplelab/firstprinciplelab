'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const moduleUrl = (relative) => pathToFileURL(path.join(frameworkRoot, relative)).href;

function run(script, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: options.cwd,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    const timer = setTimeout(() => child.kill('SIGKILL'), 4_000);
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

test('the real make:view command runs through the canonical launcher without application or transport boot', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rawnode-make-view-'));
  const script = path.join(directory, 'make-view-fixture.mjs');
  const source = `
import { CommandRegistry } from ${JSON.stringify(moduleUrl('src/console/CommandRegistry.js'))};
import { Kernel } from ${JSON.stringify(moduleUrl('src/console/Kernel.js'))};
import { MakeViewCommand } from ${JSON.stringify(moduleUrl('src/console/commands/MakeViewCommand.js'))};
import { BootProfileResolver } from ${JSON.stringify(moduleUrl('src/console/execution/BootProfileResolver.js'))};
import { ConsoleLauncher } from ${JSON.stringify(moduleUrl('src/console/launcher/ConsoleLauncher.js'))};

const services = new Map();
const app = {
  rootPath: process.env.TARGET_ROOT,
  basePath: process.env.TARGET_ROOT,
  container: null,
  isBooted: false,
  resolve(key) { return services.get(key); },
  async resolveAsync(key) { return services.get(key); },
  has(key) { return services.has(key); },
  bound(key) { return services.has(key); },
};
app.container = app;
let prepareCalls = 0;
let bootCalls = 0;
let bootProfile = null;
class Runtime {
  setApplication() { return this; }
  async prepare() { prepareCalls++; }
  async boot(_descriptor, options = {}) { bootCalls++; bootProfile = options.profile || null; return app; }
  async shutdown() {}
  snapshot() { return { prepareCalls, bootCalls, bootProfile }; }
}
const resolver = new BootProfileResolver({ application: app, runtime: new Runtime() });
const registry = new CommandRegistry(app, { strict: true });
registry.add(MakeViewCommand);
const kernel = new Kernel(app, { registry, bootResolver: resolver });
services.set('console.manager', { run: (argv, options) => kernel.handle(argv, options), close: () => kernel.close() });
const launcher = new ConsoleLauncher({ application: app, bootResolver: resolver, signals: false });
const result = await launcher.run(process.argv);
if (result.ok && (bootCalls !== 1 || bootProfile !== 'none')) {
  throw new Error('make:view selected an unsafe boot profile: calls=' + bootCalls + ' profile=' + bootProfile);
}
`;
  await writeFile(script, source, 'utf8');

  try {
    const result = await run(script, ['make:view', 'LifecycleDemo', '--json'], {
      cwd: directory,
      env: { TARGET_ROOT: directory },
    });
    assert.equal(result.code, 0, result.stderr);
    const document = JSON.parse(result.stdout);
    assert.equal(document.ok, true);
    assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /Boot complete|Unified|UDP Engine|listening/i);
    const view = path.join(directory, 'resources', 'views', 'LifecycleDemo.rnv');
    await access(view);
    const content = await readFile(view, 'utf8');
    assert.match(content, /raw make:view/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
