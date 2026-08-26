#!/usr/bin/env node
'use strict';

import path from 'node:path';
import process from 'node:process';
import { access, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const REQUIRED = [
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
];

function parseArgs(argv) {
  let root = process.cwd();
  let json = false;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--root') root = argv[++index];
    else if (arg.startsWith('--root=')) root = arg.slice(7);
    else if (arg === '--json') json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return { root: path.resolve(root), json };
}

async function exists(filePath) {
  try { await access(filePath); return true; } catch { return false; }
}

function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: 'pipe' });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

const options = parseArgs(process.argv.slice(2));
const checks = [];

for (const relativePath of REQUIRED) {
  checks.push({
    name: `file:${relativePath}`,
    ok: await exists(path.join(options.root, relativePath)),
  });
}

const routesPath = path.join(options.root, 'routes/web.js');
const routesText = await exists(routesPath) ? await readFile(routesPath, 'utf8') : '';
checks.push({
  name: 'routes:web-import',
  ok: routesText.includes("import './live-chat.js';"),
  detail: routesText ? undefined : 'routes/web.js not found',
});

const jsFiles = REQUIRED.filter((file) => /\.(?:js|mjs)$/.test(file));
for (const file of jsFiles) {
  const result = await run(process.execPath, ['--check', file], options.root);
  checks.push({
    name: `syntax:${file}`,
    ok: result.code === 0,
    detail: result.code === 0 ? undefined : (result.stderr || result.stdout).trim(),
  });
}

const testResult = await run(process.execPath, [
  '--test',
  'tests/live-chat/LiveChatSupport.test.js',
  'tests/live-chat/Room.integration.test.js',
], options.root);
checks.push({
  name: 'tests:live-chat',
  ok: testResult.code === 0,
  detail: testResult.code === 0 ? undefined : (testResult.stderr || testResult.stdout).trim(),
});

const ok = checks.every((check) => check.ok);
const report = {
  ok,
  root: options.root,
  checks,
  notes: [
    'Confirm config/ws.js path matches the URL used by resources/assets/js/live.js.',
    'Confirm MongoServiceProvider boots before the chat is opened.',
    'Run the RawMongo migration command before sending messages.',
  ],
};

if (options.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const check of checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}${check.detail ? ` — ${check.detail}` : ''}`);
  }
  console.log(`\n${ok ? 'Live Chat package verification passed.' : 'Live Chat package verification failed.'}`);
}

if (!ok) process.exitCode = 1;
