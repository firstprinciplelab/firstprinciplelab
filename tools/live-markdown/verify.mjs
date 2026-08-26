#!/usr/bin/env node
'use strict';

import { access, readdir, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.cwd());
const json = process.argv.includes('--json');
const report = { ok: true, root, phases: [] };

try {
  const syntaxFiles = [
    ...await walk(path.join(root, 'src/live/src/views'), /\.(?:js|mjs)$/),
    path.join(root, 'src/live/src/pages/LivePageRenderer.js'),
    path.join(root, 'src/live/src/components/LiveComponent.js'),
    path.join(root, 'src/live/src/server/LiveRuntime.js'),
    path.join(root, 'resources/assets/js/rawnode-live-page.js'),
    path.join(root, 'src/view/markdown/index.js'),
  ];
  await phase('syntax', syntaxFiles.length, async () => {
    for (const file of syntaxFiles) {
      await access(file);
      const result = await run(process.execPath, ['--check', file]);
      if (result.code !== 0) throw new Error(`${path.relative(root, file)}\n${result.stderr}`);
    }
  });

  const imports = [
    './src/live/src/index.js',
    './src/live/src/views/index.js',
    './src/live/src/pages/LivePageRenderer.js',
    './src/view/markdown/index.js',
  ];
  await phase('imports', imports.length, async () => {
    for (const relative of imports) await import(pathToFileURL(path.join(root, relative)).href);
  });

  const packageSubpaths = ['./live', './live/views', './live/config'];
  await phase('package-exports', packageSubpaths.length, async () => {
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    for (const subpath of packageSubpaths) await import(`${pkg.name}/${subpath.slice(2)}`);
  });

  const tests = await walk(path.join(root, 'tests/live-markdown'), /\.test\.js$/);
  await phase('tests', tests.length, async () => {
    const result = await run(process.execPath, ['--test', ...tests], { timeoutMs: 120_000 });
    if (result.code !== 0) throw new Error(result.stderr || result.stdout);
    report.tests = summarizeTap(result.stdout);
  });

  await phase('types', 1, async () => {
    const available = await run(process.env.TSC || 'tsc', ['--version']);
    if (available.code !== 0) {
      const source = await readFile(path.join(root, 'types/live/views.d.ts'), 'utf8');
      if (!/LiveViewRenderer/.test(source) || !/LiveViewDescriptorInput/.test(source)) throw new Error('Type declaration structural verification failed.');
      report.types = { tool: 'structural-fallback', skipped: true };
      return;
    }
    const temporary = path.join(root, '.rawnode', 'tmp', `live-markdown-types-${randomUUID()}`);
    await mkdir(temporary, { recursive: true });
    const config = path.join(temporary, 'tsconfig.json');
    await writeFile(config, JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      },
      files: [path.join(root, 'tests/live-markdown/types-consumer.ts')],
    }, null, 2));
    const result = await run(process.env.TSC || 'tsc', ['-p', config], { timeoutMs: 60_000 });
    await rm(temporary, { recursive: true, force: true });
    if (result.code !== 0) throw new Error(result.stderr || result.stdout);
    report.types = { tool: 'tsc', skipped: false };
  });
} catch (error) {
  report.ok = false;
  report.error = { name: error?.name || 'Error', message: error?.message || String(error) };
}

if (json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
else {
  for (const entry of report.phases) process.stdout.write(`${entry.ok ? '✓' : '✗'} ${entry.phase}: ${entry.files}\n`);
  if (!report.ok) process.stderr.write(`${report.error.message}\n`);
}
process.exitCode = report.ok ? 0 : 1;

async function phase(name, files, operation) {
  const started = Date.now();
  try {
    await operation();
    report.phases.push({ phase: name, ok: true, files, durationMs: Date.now() - started });
  } catch (error) {
    report.phases.push({ phase: name, ok: false, files, durationMs: Date.now() - started, error: error?.message || String(error) });
    throw error;
  }
}

async function walk(directory, pattern, output = []) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, pattern, output);
    else if (entry.isFile() && pattern.test(entry.name)) output.push(absolute);
  }
  return output.sort();
}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timer = null;
    if (options.timeoutMs) timer = setTimeout(() => child.kill('SIGTERM'), options.timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ code: 1, stdout, stderr: `${stderr}${error.message}` }));
    child.once('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function summarizeTap(output) {
  const find = (name) => Number(output.match(new RegExp(`# ${name} (\\d+)`))?.[1] || 0);
  return { tests: find('tests'), pass: find('pass'), fail: find('fail'), skipped: find('skipped') };
}
