#!/usr/bin/env node
'use strict';

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  access,
  copyFile,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = '.rawnode/live-chat-example.manifest.json';
const ROUTE_IMPORT = "import './live-chat.js';";

const PAYLOAD_FILES = [
  'config/livechat.js',
  'app/Support/LiveChat.js',
  'app/Models/ChatMessage.js',
  'app/Http/Live/Chat/Room.js',
  'database/migrations/20260728000000_create_live_chat_messages_collection.js',
  'resources/views/live/chat/room.rnv',
  'resources/views/live/chat/index.rnv',
  'resources/assets/css/live-chat.css',
  'resources/assets/js/live-chat.js',
  'public/assets/css/live-chat.css',
  'public/assets/js/live-chat.js',
  'routes/live-chat.js',
  'tests/live-chat/LiveChatSupport.test.js',
  'tests/live-chat/Room.integration.test.js',
  '.env.live-chat.example',
];

function parseArgs(argv) {
  const out = {
    root: process.cwd(),
    apply: false,
    rollback: false,
    force: false,
    patchRoutes: true,
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--root') out.root = argv[++index];
    else if (arg.startsWith('--root=')) out.root = arg.slice('--root='.length);
    else if (arg === '--apply') out.apply = true;
    else if (arg === '--rollback') out.rollback = true;
    else if (arg === '--force') out.force = true;
    else if (arg === '--no-route-patch') out.patchRoutes = false;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  out.root = path.resolve(out.root || process.cwd());
  return out;
}

function usage() {
  console.log(`RawNode Live Chat example installer

Usage:
  node tools/install-live-chat-example.mjs --root /path/to/rawnode
  node tools/install-live-chat-example.mjs --root /path/to/rawnode --apply
  node tools/install-live-chat-example.mjs --root /path/to/rawnode --apply --force
  node tools/install-live-chat-example.mjs --root /path/to/rawnode --rollback

Options:
  --root <path>       RawNode application root. Defaults to cwd.
  --apply             Write files. Without this flag, only a dry run is performed.
  --force             Back up and replace conflicting files.
  --rollback          Restore the last installer backup.
  --no-route-patch    Do not add import './live-chat.js' to routes/web.js.
`);
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function assertRoot(root) {
  const packageJson = path.join(root, 'package.json');
  const routesDir = path.join(root, 'routes');
  if (!(await exists(packageJson))) throw new Error(`No package.json found at ${root}`);
  if (!(await exists(routesDir))) throw new Error(`No routes directory found at ${root}`);
}

async function backupFile(root, backupRoot, relativePath) {
  const target = path.join(root, relativePath);
  const present = await exists(target);
  if (!present) return { path: relativePath, existed: false, backup: null };

  const backup = path.join(backupRoot, relativePath);
  await mkdir(path.dirname(backup), { recursive: true });
  await copyFile(target, backup);
  return {
    path: relativePath,
    existed: true,
    backup: path.relative(root, backup),
  };
}

async function install(options) {
  await assertRoot(options.root);

  const conflicts = [];
  for (const relativePath of PAYLOAD_FILES) {
    if (await exists(path.join(options.root, relativePath))) conflicts.push(relativePath);
  }

  const routesPath = path.join(options.root, 'routes/web.js');
  const routesExists = await exists(routesPath);
  const routesText = routesExists ? await readFile(routesPath, 'utf8') : '';
  const routePatchNeeded = options.patchRoutes && routesExists && !routesText.includes(ROUTE_IMPORT);

  console.log('RawNode Live Chat example installation plan');
  console.log(`root: ${options.root}`);
  console.log(`mode: ${options.apply ? 'apply' : 'dry-run'}`);
  console.log(`payload files: ${PAYLOAD_FILES.length}`);
  console.log(`route patch: ${routePatchNeeded ? 'required' : 'not required'}`);

  if (conflicts.length) {
    console.log(`conflicts: ${conflicts.length}`);
    for (const item of conflicts) console.log(`  - ${item}`);
  } else {
    console.log('conflicts: 0');
  }

  if (!options.apply) {
    console.log('\nDry run complete. Re-run with --apply to install.');
    return;
  }

  if (conflicts.length && !options.force) {
    throw new Error('Conflicting files exist. Re-run with --force to back them up and replace them.');
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = path.join(options.root, '.rawnode/backups/live-chat-example', timestamp);
  await mkdir(backupRoot, { recursive: true });

  const manifest = {
    package: 'rawnode-live-chat-example',
    version: 1,
    installedAt: new Date().toISOString(),
    root: options.root,
    backupRoot: path.relative(options.root, backupRoot),
    files: [],
    routePatch: null,
  };

  for (const relativePath of PAYLOAD_FILES) {
    const source = path.join(PACKAGE_ROOT, relativePath);
    const target = path.join(options.root, relativePath);
    const sourceInfo = await stat(source);
    if (!sourceInfo.isFile()) throw new Error(`Package payload is missing: ${relativePath}`);

    const backup = await backupFile(options.root, backupRoot, relativePath);
    manifest.files.push(backup);

    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
    console.log(`installed ${relativePath}`);
  }

  if (routePatchNeeded) {
    manifest.routePatch = await backupFile(options.root, backupRoot, 'routes/web.js');
    const anchor = 'export default Router;';
    if (!routesText.includes(anchor)) {
      throw new Error(`Could not patch routes/web.js: missing anchor ${anchor}`);
    }

    const next = routesText.replace(
      anchor,
      `\n/* RawNode Live Chat example */\n${ROUTE_IMPORT}\n\n${anchor}`,
    );
    await writeFile(routesPath, next, 'utf8');
    console.log('patched routes/web.js');
  } else if (options.patchRoutes && !routesExists) {
    console.warn('routes/web.js was not found; import routes/live-chat.js manually.');
  }

  const manifestFile = path.join(options.root, MANIFEST_PATH);
  await mkdir(path.dirname(manifestFile), { recursive: true });
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`\nInstalled. Manifest: ${MANIFEST_PATH}`);
  console.log('Next: merge .env.live-chat.example, run migrations, then open /live-chat.');
}

async function rollback(options) {
  await assertRoot(options.root);
  const manifestFile = path.join(options.root, MANIFEST_PATH);
  if (!(await exists(manifestFile))) {
    throw new Error(`No installation manifest found at ${manifestFile}`);
  }

  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  const records = Array.isArray(manifest.files) ? [...manifest.files].reverse() : [];

  for (const record of records) {
    const target = path.join(options.root, record.path);
    if (record.existed && record.backup) {
      const backup = path.join(options.root, record.backup);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(backup, target);
      console.log(`restored ${record.path}`);
    } else {
      await rm(target, { force: true });
      console.log(`removed ${record.path}`);
    }
  }

  const routeRecord = manifest.routePatch;
  if (routeRecord?.existed && routeRecord.backup) {
    await copyFile(path.join(options.root, routeRecord.backup), path.join(options.root, routeRecord.path));
    console.log('restored routes/web.js');
  }

  await rm(manifestFile, { force: true });
  console.log('Rollback complete. Backup files were retained under .rawnode/backups/live-chat-example/.');
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) usage();
  else if (options.rollback) await rollback(options);
  else await install(options);
} catch (error) {
  console.error(`\nInstallation failed: ${error?.message || error}`);
  process.exitCode = 1;
}
