#!/usr/bin/env node
'use strict';

const { mkdir, readFile, readdir, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const write = process.argv.includes('--write');
const sourceUniversal = path.join(root, 'src/universal');
const sourceBrowser = path.join(root, 'src/runtime/browser');
const targetRoot = path.join(root, 'resources/assets/js/validator');
const targetUniversal = path.join(targetRoot, 'universal');
const targetBrowser = path.join(targetRoot, 'browser');
const mismatches = [];

async function files(directory) {
  return (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.mjs'))
    .map((entry) => entry.name)
    .sort();
}

function transformBrowser(name, source) {
  let output = source.replaceAll("'../../universal/", "'../universal/").replaceAll('"../../universal/', '"../universal/');
  if (name === 'worker.mjs') {
    output = output.replace(
      "new URL('../../../resources/assets/js/validator/workers/validator-worker.js', import.meta.url)",
      "new URL('../workers/validator-worker.js', import.meta.url)",
    );
  }
  return output;
}

async function compareOrWrite(file, content) {
  let current = null;
  try { current = await readFile(file, 'utf8'); } catch {}
  if (current === content) return;
  if (!write) { mismatches.push(path.relative(root, file)); return; }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

async function syncDirectory(source, target, transform = (_name, value) => value) {
  const names = await files(source);
  if (write) {
    await mkdir(target, { recursive: true });
    for (const entry of await readdir(target, { withFileTypes: true }).catch(() => [])) {
      if (entry.isFile() && entry.name.endsWith('.mjs') && !names.includes(entry.name)) await rm(path.join(target, entry.name));
    }
  }
  for (const name of names) {
    const content = transform(name, await readFile(path.join(source, name), 'utf8'));
    await compareOrWrite(path.join(target, name), content);
  }
}

async function main() {
  await syncDirectory(sourceUniversal, targetUniversal);
  await syncDirectory(sourceBrowser, targetBrowser, transformBrowser);
  const wrappers = new Map([
    [path.join(targetRoot, 'index.js'), "'use strict';\nexport * from './browser/index.mjs';\nexport * from './browser/worker.mjs';\nexport * from './integrations/reactive.js';\n"],
    [path.join(targetRoot, 'boot.js'), "'use strict';\nexport { runtime as default, runtime } from './browser/boot.mjs';\n"],
    [path.join(targetRoot, 'forms/BrowserFormController.js'), "'use strict';\nexport * from '../browser/BrowserFormController.mjs';\nexport { default } from '../browser/BrowserFormController.mjs';\n"],
    [path.join(targetRoot, 'workers/validator-worker.js'), "'use strict';\n\nimport { UniversalValidatorManager } from '../universal/UniversalValidatorManager.mjs';\n\nconst manager = new UniversalValidatorManager({ profile: 'browser', target: 'worker' });\n\nself.addEventListener('message', async (event) => {\n  const message = event.data || {};\n  if (!message.id || message.type !== 'validate') return;\n  try {\n    const result = await manager.validateAsync(message.schema, message.data || {}, message.context || {}, { ...(message.options || {}), target: 'worker' });\n    self.postMessage({ id: message.id, ok: true, result: result.toJSON() });\n  } catch (error) {\n    self.postMessage({ id: message.id, ok: false, error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } });\n  }\n});\n"],
  ]);
  for (const [file, content] of wrappers) await compareOrWrite(file, content);

  if (mismatches.length) {
    for (const file of mismatches) process.stderr.write(`Browser asset drift: ${file}\n`);
    process.stderr.write('Run: node tools/sync-browser-assets.js --write\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Browser assets: ${write ? 'synchronized' : 'in sync'}\n`);
}

main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
