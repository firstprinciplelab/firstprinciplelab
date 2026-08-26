#!/usr/bin/env node
'use strict';

import fsp from 'node:fs/promises';
import path from 'node:path';

import {
  BUNDLED_ENVIRONMENT,
  PACKAGE_ROOT,
  asBool,
  assertInside,
  collectEnvironmentTargets,
  compareCurrentToBundled,
  copyPath,
  exists,
  hashObject,
  mergeGitignore,
  parseFlags,
  printJson,
  removePath,
  timestampId,
  writeJsonAtomic,
  loadSnapshot,
  comparisonReport,
} from './migration-lib.mjs';

const { options } = parseFlags();
const root = path.resolve(options.root || process.cwd());
const apply = asBool(options.apply, false);
const allowDrift = asBool(options['allow-drift'] ?? options.force, false);
const environmentOnly = asBool(options['environment-only'], false);
const codeOnly = asBool(options['code-only'], false);
const includeCode = !environmentOnly;
const includeEnvironment = !codeOnly;

if (environmentOnly && codeOnly) {
  throw new Error('--environment-only and --code-only cannot be used together.');
}

await fsp.access(root);
const rootReal = await fsp.realpath(root);
const id = timestampId();
const backupRoot = path.join(rootReal, '.rawnode-env-backups', id);
const stageRoot = path.join(rootReal, `.rawnode-env-stage-${id}`);
const installManifestPath = path.join(rootReal, '.rawnode-env-install.json');

for (const candidate of [backupRoot, stageRoot, installManifestPath]) assertInside(rootReal, candidate, 'installer path');

let equivalence = null;
if (includeEnvironment) {
  if (!await exists(path.join(rootReal, '.env'))) {
    throw new Error(`No current .env found under ${rootReal}; refusing to infer a migration baseline.`);
  }
  equivalence = await compareCurrentToBundled(rootReal, BUNDLED_ENVIRONMENT);
  if (!equivalence.equal && !allowDrift) {
    const error = new Error('The bundled modular environment is not equivalent to the current environment. Re-run only after reviewing the drift report, or use --allow-drift intentionally.');
    error.report = equivalence;
    throw error;
  }
}

const targets = [];
if (includeEnvironment) {
  const environmentTargets = await collectEnvironmentTargets(BUNDLED_ENVIRONMENT);
  for (const relative of environmentTargets) {
    targets.push({
      kind: 'environment',
      relative,
      source: path.join(BUNDLED_ENVIRONMENT, relative),
      target: path.join(rootReal, relative),
    });
  }
}

if (includeCode) {
  targets.push(
    {
      kind: 'code',
      relative: 'src/dotenv',
      source: path.join(PACKAGE_ROOT, 'dotenv'),
      target: path.join(rootReal, 'src/dotenv'),
    },
    {
      kind: 'code',
      relative: 'src/foundation/providers/DotenvServiceProvider.js',
      source: path.join(PACKAGE_ROOT, 'foundation/providers/DotenvServiceProvider.js'),
      target: path.join(rootReal, 'src/foundation/providers/DotenvServiceProvider.js'),
    },
    {
      kind: 'code',
      relative: 'config/dotenv.js',
      source: path.join(PACKAGE_ROOT, 'config/dotenv.js'),
      target: path.join(rootReal, 'config/dotenv.js'),
    },
  );
}

for (const item of targets) assertInside(rootReal, item.target, `target '${item.relative}'`);

const gitignoreMerge = includeEnvironment
  ? await mergeGitignore(rootReal, path.join(BUNDLED_ENVIRONMENT, '.gitignore.additions'))
  : null;
if (gitignoreMerge) {
  targets.push({
    kind: 'metadata',
    relative: '.gitignore',
    source: null,
    target: gitignoreMerge.path,
    content: gitignoreMerge.content,
  });
}

const preview = {
  ok: equivalence?.equal ?? true,
  mode: apply ? 'apply' : 'dry-run',
  root: rootReal,
  includeEnvironment,
  includeCode,
  allowDrift,
  equivalence,
  backupRoot,
  targets: targets.map((item) => ({ kind: item.kind, path: item.relative })),
};

if (!apply) {
  printJson(preview);
  process.exit(0);
}

await removePath(stageRoot);
await fsp.mkdir(stageRoot, { recursive: true, mode: 0o700 });
await fsp.mkdir(backupRoot, { recursive: true, mode: 0o700 });

const records = [];
const touched = [];

async function stageItem(item) {
  const staged = path.join(stageRoot, item.relative);
  assertInside(stageRoot, staged, 'staged path');
  if (item.content !== undefined) {
    await fsp.mkdir(path.dirname(staged), { recursive: true });
    await fsp.writeFile(staged, item.content, { mode: 0o644 });
  } else {
    await copyPath(item.source, staged);
  }
  return staged;
}

async function restoreTouched() {
  for (const record of [...touched].reverse()) {
    await removePath(record.target).catch(() => {});
    if (record.existed) {
      const backedUp = path.join(backupRoot, record.relative);
      if (await exists(backedUp)) await copyPath(backedUp, record.target);
    }
  }
}

try {
  for (const item of targets) {
    const staged = await stageItem(item);
    const existed = await exists(item.target);
    const record = { ...item, staged, existed };
    records.push(record);
    if (existed) await copyPath(item.target, path.join(backupRoot, item.relative));
  }

  // Verify the exact staged source tree before touching the application.
  if (includeEnvironment) {
    const stagedSnapshot = await loadSnapshot(stageRoot);
    const bundledSnapshot = await loadSnapshot(BUNDLED_ENVIRONMENT);
    const stagedReport = comparisonReport(bundledSnapshot, stagedSnapshot);
    if (!stagedReport.equal) {
      const error = new Error('Staged modular environment failed equivalence verification.');
      error.report = stagedReport;
      throw error;
    }
  }

  for (const record of records) {
    touched.push(record);
    await removePath(record.target);
    await fsp.mkdir(path.dirname(record.target), { recursive: true });
    await fsp.rename(record.staged, record.target);
  }

  const secretPath = path.join(rootReal, '.env.secrets.local');
  if (await exists(secretPath)) await fsp.chmod(secretPath, 0o600);

  const manifest = {
    format: 'rawnode-dotenv-modular-install-v1',
    installedAt: new Date().toISOString(),
    id,
    root: rootReal,
    backupRoot,
    packageFingerprint: hashObject({
      dotenv: 'modular-enterprise',
      environmentChecksum: equivalence?.right?.checksum || null,
    }),
    equivalence,
    targets: records.map((record) => ({
      kind: record.kind,
      path: record.relative,
      existedBefore: record.existed,
    })),
  };

  await writeJsonAtomic(path.join(backupRoot, 'install-manifest.json'), manifest, 0o600);
  await writeJsonAtomic(installManifestPath, manifest, 0o600);
  await removePath(stageRoot);

  printJson({
    ok: true,
    installed: true,
    root: rootReal,
    backupRoot,
    manifest: installManifestPath,
    equivalence,
    targets: manifest.targets,
    next: 'Run: node tools/verify-modular-env.mjs --root <application-root>',
  });
} catch (error) {
  await restoreTouched().catch(() => {});
  await removePath(stageRoot).catch(() => {});
  if (error.report) printJson({ ok: false, error: error.message, report: error.report });
  throw error;
}
