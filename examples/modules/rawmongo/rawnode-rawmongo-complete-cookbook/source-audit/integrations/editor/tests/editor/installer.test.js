'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { installEditorUpgrade, planEditorUpgrade } from '../../integration/install-editor-upgrade.mjs';

async function target() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-editor-install-'));
  await mkdir(path.join(root, 'src', 'foundation'), { recursive: true });
  await writeFile(path.join(root, 'package.json'), JSON.stringify({
    name: 'target',
    type: 'module',
    exports: { '.': { import: './src/index.js' } },
    imports: { '#rawmongo': './src/rawmongo/index.js' },
  }, null, 2));
  await writeFile(path.join(root, 'src', 'foundation', 'Application.js'), `
import TestServiceProvider from '#providers/TestServiceProvider.js';
export class Application {
  constructor() {
    this.register(LiveServiceProvider);
  }
}
`);
  return root;
}

test('installer plans without changing the target by default', async () => {
  const root = await target();
  const before = await readFile(path.join(root, 'package.json'), 'utf8');
  const plan = await planEditorUpgrade({ root });
  assert.equal(plan.ok, true);
  assert.equal(plan.packageChanged, true);
  assert.equal(await readFile(path.join(root, 'package.json'), 'utf8'), before);
});

test('installer applies aliases, exports, provider registration, source, config and migration atomically', async () => {
  const root = await target();
  const result = await installEditorUpgrade({ root, apply: true, backup: true });
  assert.equal(result.ok, true);
  assert.equal(result.applied, true);
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.imports['#editor'], './src/editor/index.js');
  assert.equal(pkg.exports['./editor/client'].import, './resources/assets/js/editor/index.js');
  const app = await readFile(path.join(root, 'src', 'foundation', 'Application.js'), 'utf8');
  assert.match(app, /EditorServiceProvider/);
  assert.match(app, /this\.register\(EditorServiceProvider\)/);
  assert.match(await readFile(path.join(root, 'config', 'editor.js'), 'utf8'), /EDITOR_PROFILE/);
  assert.match(await readFile(path.join(root, 'database', 'migrations', '20260714000000_upgrade_editor_enterprise.js'), 'utf8'), /editor_operations_unique_identity/);
});
