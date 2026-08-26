#!/usr/bin/env node
'use strict';

import process from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { access, cp, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE_ROOT = path.resolve(SCRIPT_DIR, '..');
const IMPORT_ANCHOR = "import TestServiceProvider from '#providers/TestServiceProvider.js';";
const REGISTER_ANCHOR = 'this.register(LiveServiceProvider);';

function parseArgs(argv = []) {
  const options = { root: process.cwd(), apply: false, withTests: false };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--with-tests') options.withTests = true;
    else if (arg === '--root') options.root = argv[++index] || options.root;
    else if (arg.startsWith('--root=')) options.root = arg.slice(7);
    else if (arg === '--json') options.json = true;
    else if (arg === '--no-backup') options.backup = false;
  }
  options.root = path.resolve(options.root);
  options.backup = options.backup !== false;
  return options;
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.editor-upgrade-${process.pid}-${Date.now()}`;
  await writeFile(temporary, data, 'utf8');
  await rename(temporary, file);
}

function patchPackage(pkg) {
  const next = structuredClone(pkg);
  next.imports = { ...(next.imports || {}) };
  next.imports['#editor'] = './src/editor/index.js';
  next.imports['#editor/*'] = './src/editor/*';

  next.exports = { ...(next.exports || {}) };
  next.exports['./editor'] = {
    types: './types/editor/index.d.ts',
    import: './src/editor/index.js',
  };
  next.exports['./editor/client'] = {
    types: './types/editor/client.d.ts',
    import: './resources/assets/js/editor/index.js',
  };
  next.exports['./editor/testing'] = {
    types: './types/editor/testing.d.ts',
    import: './src/editor/testing/index.js',
  };
  next.exports['./editor/config'] = {
    types: './types/editor/config.d.ts',
    import: './config/editor.js',
  };
  return next;
}

function patchApplication(source) {
  let next = source;
  const actions = [];

  if (!/from\s+['"]#editor['"]/.test(next)) {
    if (!next.includes(IMPORT_ANCHOR)) {
      const error = new Error(`Application import anchor not found: ${IMPORT_ANCHOR}`);
      error.code = 'EDITOR_INSTALL_IMPORT_ANCHOR_MISSING';
      throw error;
    }
    next = next.replace(IMPORT_ANCHOR, `${IMPORT_ANCHOR}\nimport { EditorServiceProvider } from '#editor';`);
    actions.push('application.import');
  }

  if (!/this\.register\(EditorServiceProvider\)/.test(next)) {
    if (!next.includes(REGISTER_ANCHOR)) {
      const error = new Error(`Application registration anchor not found: ${REGISTER_ANCHOR}`);
      error.code = 'EDITOR_INSTALL_REGISTER_ANCHOR_MISSING';
      throw error;
    }
    next = next.replace(REGISTER_ANCHOR, `${REGISTER_ANCHOR}\n        this.register(EditorServiceProvider);`);
    actions.push('application.register');
  }

  return { source: next, actions };
}

function sourceCopies(withTests = false) {
  const copies = [
    ['src/editor', 'src/editor'],
    ['resources/assets/js/editor', 'resources/assets/js/editor'],
    ['config/editor.js', 'config/editor.js'],
    ['database/migrations/20260714000000_upgrade_editor_enterprise.js', 'database/migrations/20260714000000_upgrade_editor_enterprise.js'],
    ['types/editor', 'types/editor'],
  ];
  if (withTests) copies.push(['tests/editor', 'tests/editor'], ['tests/types', 'tests/types']);
  return copies;
}

async function backupTargets(root, targets) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = path.join(root, 'storage', 'framework', 'editor-upgrade-backup', stamp);
  const copied = [];
  for (const relative of targets) {
    const source = path.join(root, relative);
    if (!(await exists(source))) continue;
    const destination = path.join(backupRoot, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await cp(source, destination, { recursive: true, force: true });
    copied.push(relative);
  }
  return { backupRoot, copied };
}

export async function planEditorUpgrade(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const packageFile = path.join(root, 'package.json');
  const applicationFile = path.join(root, 'src', 'foundation', 'Application.js');
  const errors = [];
  const warnings = [];

  if (!(await exists(packageFile))) errors.push({ code: 'EDITOR_INSTALL_PACKAGE_MISSING', file: packageFile });
  if (!(await exists(applicationFile))) errors.push({ code: 'EDITOR_INSTALL_APPLICATION_MISSING', file: applicationFile });

  let packageChanged = false;
  let applicationChanged = false;
  let applicationActions = [];

  if (!errors.length) {
    try {
      const pkg = await readJson(packageFile);
      packageChanged = JSON.stringify(patchPackage(pkg)) !== JSON.stringify(pkg);
    } catch (error) {
      errors.push({ code: error.code || 'EDITOR_INSTALL_PACKAGE_INVALID', message: error.message });
    }

    try {
      const source = await readFile(applicationFile, 'utf8');
      const patched = patchApplication(source);
      applicationChanged = patched.source !== source;
      applicationActions = patched.actions;
    } catch (error) {
      errors.push({ code: error.code || 'EDITOR_INSTALL_APPLICATION_INVALID', message: error.message });
    }
  }

  for (const [source, destination] of sourceCopies(options.withTests)) {
    if (!(await exists(path.join(BUNDLE_ROOT, source)))) warnings.push({ code: 'EDITOR_INSTALL_SOURCE_MISSING', source });
    if (await exists(path.join(root, destination))) warnings.push({ code: 'EDITOR_INSTALL_OVERWRITE', destination });
  }

  return {
    ok: errors.length === 0,
    apply: options.apply === true,
    root,
    bundleRoot: BUNDLE_ROOT,
    packageChanged,
    applicationChanged,
    applicationActions,
    copies: sourceCopies(options.withTests).map(([source, destination]) => ({ source, destination })),
    errors,
    warnings,
  };
}

export async function installEditorUpgrade(options = {}) {
  const settings = { ...options, root: path.resolve(options.root || process.cwd()) };
  const plan = await planEditorUpgrade(settings);
  if (!plan.ok || settings.apply !== true) return plan;

  const packageFile = path.join(settings.root, 'package.json');
  const applicationFile = path.join(settings.root, 'src', 'foundation', 'Application.js');
  const copyTargets = sourceCopies(settings.withTests).map(([, destination]) => destination);
  const backupTargetsList = [...copyTargets, 'package.json', 'src/foundation/Application.js'];
  const backup = settings.backup === false ? null : await backupTargets(settings.root, backupTargetsList);

  for (const [sourceRelative, destinationRelative] of sourceCopies(settings.withTests)) {
    const source = path.join(BUNDLE_ROOT, sourceRelative);
    const destination = path.join(settings.root, destinationRelative);
    const info = await stat(source);
    await mkdir(path.dirname(destination), { recursive: true });
    await cp(source, destination, { recursive: info.isDirectory(), force: true });
  }

  const pkg = patchPackage(await readJson(packageFile));
  await atomicWrite(packageFile, `${JSON.stringify(pkg, null, 2)}\n`);

  const application = await readFile(applicationFile, 'utf8');
  const patched = patchApplication(application);
  await atomicWrite(applicationFile, patched.source);

  const report = {
    ...plan,
    applied: true,
    backup,
    completedAt: new Date().toISOString(),
  };
  await mkdir(path.join(settings.root, 'storage', 'framework'), { recursive: true });
  await atomicWrite(
    path.join(settings.root, 'storage', 'framework', 'editor-upgrade-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  return report;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await installEditorUpgrade(options);
  const output = `${JSON.stringify(result, null, 2)}\n`;
  if (options.json || !process.stdout.isTTY) process.stdout.write(output);
  else {
    process.stdout.write(result.ok
      ? `${result.applied ? 'Applied' : 'Planned'} RawNode Editor enterprise upgrade at ${result.root}.\n`
      : `RawNode Editor upgrade validation failed.\n`);
    if (!result.applied && result.ok) process.stdout.write('Re-run with --apply after reviewing the plan.\n');
  }
  if (!result.ok) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`[editor-upgrade] ${error?.stack || error}\n`);
    process.exitCode = 1;
  });
}
