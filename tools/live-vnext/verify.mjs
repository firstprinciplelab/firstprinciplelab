#!/usr/bin/env node
'use strict';

import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const options = parse(process.argv.slice(2));
const root = path.resolve(String(options.root || process.cwd()));
const json = boolean(options.json);
const results = [];

try {
  await requireFile('package.json');
  await requireFile('src/live/src/index.js');
  await requireFile('src/live/src/vnext/index.js');
  await requireFile('resources/assets/js/live/transport/LiveClientTransport.js');
  await requireFile('types/live/index.d.ts');
  await requireFile('types/live/browser.d.ts');
  await requireFile('types/live/props.d.ts');
  await requireFile('types/live/tree.d.ts');

  const syntaxFiles = await collect(root, /\.(?:js|mjs|cjs)$/i, [
    'src/live/src/vnext',
    'resources/assets/js/live',
    'tests/live-vnext',
  ]);
  for (const file of syntaxFiles) {
    const result = await run(process.execPath, ['--check', file], 30_000);
    assertResult('syntax', path.relative(root, file), result);
  }
  results.push({ phase: 'syntax', ok: true, files: syntaxFiles.length });

  const canonicalImports = [
    'src/live/src/index.js',
    'src/live/src/vnext/index.js',
    'resources/assets/js/live/protocol/LiveProtocolClient.js',
    'resources/assets/js/live/delivery/LiveOperationJournal.js',
    'resources/assets/js/live/transport/LiveClientTransport.js',
    'resources/assets/js/live/browser/index.js',
  ];
  const importScript = canonicalImports
    .map((file) => `await import(${JSON.stringify(pathToFileURL(path.join(root, file)).href)});`)
    .join('\n');
  assertResult('imports', 'canonical module graph', await run(process.execPath, ['--input-type=module', '--eval', importScript], 30_000));
  results.push({ phase: 'imports', ok: true, files: canonicalImports.length });

  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const packageImports = ['./live', './live/protocol', './live/client', './live/browser', './live/props', './live/tree', './live/config'];
  const packageScript = packageImports.map((subpath) => `await import(${JSON.stringify(`${pkg.name}/${String(subpath).replace(/^\.\//, '')}`)});`).join('\n');
  assertResult('package-exports', 'RawNode Live subpaths', await run(process.execPath, ['--input-type=module', '--eval', packageScript], 30_000));
  results.push({ phase: 'package-exports', ok: true, files: packageImports.length });

  const importMapUrl = pathToFileURL(path.join(root, 'config/importmap.js')).href;
  const importMapScript = `const m=await import(${JSON.stringify(importMapUrl)}); const i=m.imports||m.default?.imports||m.default||{}; const required=['#rawsocket-client','#rawnode-live','#rawnode-live/','#rawnode-live-protocol','#rawnode-live/browser','#directives','#reactive-live-dom']; const missing=required.filter((key)=>!(key in i)); if(missing.length) throw new Error('Missing aliases: '+missing.join(', '));`;
  assertResult('import-map', 'canonical aliases', await run(process.execPath, ['--input-type=module', '--eval', importMapScript], 30_000));
  results.push({ phase: 'import-map', ok: true, files: 7 });

  const tests = await collect(root, /\.test\.js$/i, ['src/live/tests/live', 'tests/live-vnext']);
  if (tests.length) {
    assertResult('tests', `${tests.length} test files`, await run(process.execPath, ['--test', ...tests], 120_000));
  }
  results.push({ phase: 'tests', ok: true, files: tests.length });

  const tsc = await run(process.env.TSC || 'tsc', ['--version'], 5_000);
  if (tsc.code === 0) {
    const temporary = path.join(root, '.rawnode', 'tmp', `live-vnext-verify-${randomUUID()}`);
    await mkdir(temporary, { recursive: true });
    const config = path.join(temporary, 'tsconfig.json');
    await writeFile(config, `${JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      },
      files: [
        path.join(root, 'types/live/index.d.ts'),
        path.join(root, 'types/live/client.d.ts'),
        path.join(root, 'types/live/protocol.d.ts'),
        path.join(root, 'types/live/browser.d.ts'),
        path.join(root, 'types/live/props.d.ts'),
        path.join(root, 'types/live/tree.d.ts'),
        path.join(root, 'tests/live-vnext/types-consumer.ts'),
      ],
    }, null, 2)}\n`);
    const typeResult = await run(process.env.TSC || 'tsc', ['-p', config], 60_000);
    await rm(temporary, { recursive: true, force: true });
    assertResult('types', 'Live package declarations', typeResult);
    results.push({ phase: 'types', ok: true, tool: 'tsc' });
  } else {
    const declarations = await readFile(path.join(root, 'types/live/index.d.ts'), 'utf8');
    const ok = declarations.includes('export class LiveRuntime') && declarations.includes('LiveOperationLedger');
    if (!ok) throw error('types', 'Type declaration structural verification failed.');
    results.push({ phase: 'types', ok: true, tool: 'structural-fallback', skipped: true });
  }

  const report = { ok: true, root, checkedAt: new Date().toISOString(), results };
  process.stdout.write(`${JSON.stringify(report, null, json ? 2 : 2)}\n`);
} catch (failure) {
  const report = {
    ok: false,
    root,
    checkedAt: new Date().toISOString(),
    results,
    error: {
      name: failure?.name || 'Error',
      phase: failure?.phase || null,
      target: failure?.target || null,
      message: failure?.message || String(failure),
    },
  };
  process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = 1;
}

async function requireFile(relative) {
  try { await access(path.join(root, relative)); }
  catch { throw error('preflight', `Missing required file: ${relative}`, relative); }
}

async function collect(base, pattern, directories) {
  const files = [];
  for (const relative of directories) await walk(path.join(base, relative), pattern, files);
  return Array.from(new Set(files)).sort();
}

async function walk(directory, pattern, output) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, pattern, output);
    else if (entry.isFile() && pattern.test(entry.name)) output.push(absolute);
  }
}

function run(command, args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timer = null;
    if (timeoutMs > 0) timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    timer?.unref?.();
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (failure) => resolve({ code: 1, stdout, stderr: `${stderr}${failure.message}\n` }));
    child.once('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, signal, stdout, stderr });
    });
  });
}

function assertResult(phase, target, result) {
  if (result.code === 0) return;
  throw error(phase, `${phase} verification failed for ${target}.\n${result.stderr || result.stdout}`, target);
}

function error(phase, message, target = null) {
  const failure = new Error(message);
  failure.phase = phase;
  failure.target = target;
  return failure;
}

function parse(argv) {
  const output = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const token = String(argv[index]);
    if (!token.startsWith('--')) continue;
    const equal = token.indexOf('=');
    if (equal !== -1) output[token.slice(2, equal)] = token.slice(equal + 1);
    else if (argv[index + 1] && !String(argv[index + 1]).startsWith('--')) output[token.slice(2)] = argv[++index];
    else output[token.slice(2)] = true;
  }
  return output;
}

function boolean(value) {
  return value === true || ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}
