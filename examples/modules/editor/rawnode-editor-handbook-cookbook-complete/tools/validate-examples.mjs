#!/usr/bin/env node
'use strict';

import { access, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testsOnly = process.argv.includes('--tests-only');
const generatedNames = new Set([
  'MANIFEST.json',
  'SHA256SUMS.txt',
  'VALIDATION.json',
  'VALIDATION-TESTS.log',
]);
const ignoredDirectories = new Set(['.git', 'node_modules', 'coverage']);
const startedAt = Date.now();

async function exists(target) {
  try { await access(target, fsConstants.F_OK); return true; }
  catch { return false; }
}

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && !generatedNames.has(entry.name) && !entry.name.endsWith('.zip')) output.push(absolute);
  }
  return output;
}

function relative(target) {
  return path.relative(root, target).split(path.sep).join('/');
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        TERM: 'dumb',
        ...(options.env || {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code: code ?? 1, signal, stdout, stderr }));
  });
}

async function runPool(items, worker, concurrency = 8) {
  let cursor = 0;
  const failures = [];
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length || 1)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        const result = await worker(items[index], index);
        if (result) failures.push(result);
      } catch (error) {
        failures.push({ item: items[index], error: error?.stack || error?.message || String(error) });
      }
    }
  }));
  return failures;
}

async function runTests() {
  const files = (await walk(path.join(root, 'examples', 'editor')))
    .filter((file) => /\.test\.(?:m?js)$/.test(file))
    .sort();
  const result = await run(process.execPath, [
    '--no-warnings',
    '--import', './tools/browser-globals.mjs',
    '--experimental-loader', './tools/rawnode-loader.mjs',
    '--test',
    ...files.map(relative),
  ]);
  const rawOutput = `${result.stdout}${result.stderr}`;
  const output = rawOutput
    .replace(/\u001B\[[0-?]*[ -\/]*[@-~]/g, '')
    .replace(/^TERM environment variable not set\.\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n');
  await writeFile(path.join(root, 'VALIDATION-TESTS.log'), output.trimEnd() + '\n', 'utf8');
  const number = (label) => Number(output.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1] || 0);
  const summary = {
    testFiles: files.length,
    tests: number('tests'),
    pass: number('pass'),
    fail: number('fail'),
    cancelled: number('cancelled'),
    skipped: number('skipped'),
    todo: number('todo'),
    exitCode: result.code,
  };
  if (result.code !== 0 || summary.fail !== 0 || summary.pass !== summary.tests) {
    const tail = output.split('\n').slice(-100).join('\n');
    throw Object.assign(new Error(`Node test suite failed.\n${tail}`), { details: summary });
  }
  return summary;
}

if (testsOnly) {
  const summary = await runTests();
  process.stdout.write(`${JSON.stringify({ ok: true, ...summary }, null, 2)}\n`);
  process.exit(0);
}

const checks = [];
async function check(name, operation) {
  const began = Date.now();
  try {
    const details = await operation();
    checks.push({ name, ok: true, durationMs: Date.now() - began, details: details ?? 'Verified' });
  } catch (error) {
    checks.push({
      name,
      ok: false,
      durationMs: Date.now() - began,
      error: error?.message || String(error),
      details: error?.details || null,
    });
  }
}

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const catalogPath = path.join(root, 'examples', 'editor', 'EXAMPLES.json');
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const catalogReadme = await readFile(path.join(root, 'examples', 'editor', 'README.md'), 'utf8');
const allFiles = await walk(root);
const javascriptFiles = allFiles.filter((file) => /\.(?:m?js)$/.test(file));

await check('catalog-exactly-45-examples', async () => {
  const markdownRows = Array.from(catalogReadme.matchAll(/^\|\s*(\d+)\s*\|/gm), (match) => Number(match[1]));
  if (catalog.count !== 45 || catalog.examples?.length !== 45 || markdownRows.length !== 45) {
    throw new Error(`Expected 45 examples; JSON count=${catalog.count}, JSON rows=${catalog.examples?.length}, Markdown rows=${markdownRows.length}.`);
  }
  return { json: catalog.examples.length, markdown: markdownRows.length };
});

await check('catalog-numbers-1-through-45', async () => {
  const numbers = catalog.examples.map((entry) => entry.number);
  const expected = Array.from({ length: 45 }, (_, index) => index + 1);
  if (JSON.stringify(numbers) !== JSON.stringify(expected)) throw new Error(`Unexpected catalog sequence: ${numbers.join(', ')}`);
  return { first: numbers[0], last: numbers.at(-1) };
});

await check('every-example-directory-has-readme', async () => {
  const directory = path.join(root, 'examples', 'editor');
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && (/^\d{2}-/.test(entry.name) || ['article-editor', 'enterprise-studio'].includes(entry.name)));
  const missing = [];
  for (const entry of entries) if (!await exists(path.join(directory, entry.name, 'README.md'))) missing.push(entry.name);
  if (missing.length) throw new Error(`Missing README.md: ${missing.join(', ')}`);
  return { directories: entries.length };
});

await check('catalog-entrypoints-and-tests-exist', async () => {
  const missing = [];
  for (const entry of catalog.examples) {
    for (const key of ['entrypoint', 'test', 'runbook']) {
      const target = path.join(root, entry[key]);
      if (!await exists(target)) missing.push(`${entry.number}:${key}:${entry[key]}`);
    }
  }
  if (missing.length) throw new Error(`Missing catalog targets:\n${missing.join('\n')}`);
  return { checked: catalog.examples.length * 3 };
});

await check('zero-npm-dependencies', async () => {
  const groups = ['dependencies', 'optionalDependencies', 'peerDependencies'];
  const violations = groups.filter((group) => Object.keys(packageJson[group] || {}).length > 0);
  if (violations.length) throw new Error(`Dependency groups are not empty: ${violations.join(', ')}`);
  return { dependencyGroups: groups.length, violations: 0 };
});

await check('javascript-syntax', async () => {
  const failures = await runPool(javascriptFiles, async (file) => {
    const result = await run(process.execPath, ['--check', file]);
    return result.code === 0 ? null : { file: relative(file), stderr: result.stderr.trim() };
  }, 8);
  if (failures.length) throw Object.assign(new Error(`${failures.length} JavaScript syntax checks failed.`), { details: failures.slice(0, 25) });
  return { checked: javascriptFiles.length };
});

await check('no-placeholder-code', async () => {
  const patterns = [
    /implementation\s+omitted/i,
    /TODO\s*:\s*implement/i,
    /YOUR[_ ]CODE[_ ]HERE/i,
    /throw\s+new\s+Error\s*\(\s*['"]not implemented['"]\s*\)/i,
  ];
  const failures = [];
  for (const file of javascriptFiles.filter((file) => relative(file).startsWith('examples/editor/'))) {
    const source = await readFile(file, 'utf8');
    const matched = patterns.find((pattern) => pattern.test(source));
    if (matched) failures.push({ file: relative(file), pattern: String(matched) });
  }
  if (failures.length) throw Object.assign(new Error('Placeholder code detected.'), { details: failures });
  return { checked: javascriptFiles.filter((file) => relative(file).startsWith('examples/editor/')).length };
});

const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'";]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
async function resolveRelativeImport(sourceFile, specifier) {
  const clean = specifier.split(/[?#]/, 1)[0];
  const base = path.resolve(path.dirname(sourceFile), clean);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js'), path.join(base, 'index.mjs')];
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

await check('relative-import-contracts', async () => {
  const failures = [];
  for (const file of javascriptFiles.filter((entry) => !relative(entry).startsWith('src/editor/tests/'))) {
    const source = await readFile(file, 'utf8');
    importPattern.lastIndex = 0;
    let match;
    while ((match = importPattern.exec(source))) {
      const specifier = match[1];
      if (!specifier.startsWith('.') || specifier.includes('${')) continue;
      if (!await resolveRelativeImport(file, specifier)) failures.push({ file: relative(file), specifier });
    }
  }
  if (failures.length) throw Object.assign(new Error(`${failures.length} relative imports do not resolve.`), { details: failures.slice(0, 50) });
  return { checkedFiles: javascriptFiles.length };
});

await check('public-package-imports-resolve', async () => {
  const script = `
    const names = [
      'rawnode/editor',
      'rawnode/editor/testing',
      'rawnode/editor/config',
      'rawnode/editor/client',
      'rawnode/editor/enterprise',
      'rawnode/editor/transport',
      'rawnode/editor/studio',
      '#editor'
    ];
    for (const name of names) {
      const module = await import(name);
      if (!module || Object.keys(module).length === 0) throw new Error('Empty module: ' + name);
    }
    process.stdout.write('imports-ok');
  `;
  const result = await run(process.execPath, [
    '--no-warnings',
    '--import', './tools/browser-globals.mjs',
    '--experimental-loader', './tools/rawnode-loader.mjs',
    '--input-type=module',
    '--eval', script,
  ]);
  if (result.code !== 0 || result.stdout.trim() !== 'imports-ok') throw new Error(`${result.stdout}\n${result.stderr}`.trim());
  return { imports: 8 };
});

await check('native-websocket-only-in-explicit-compatibility-adapter', async () => {
  const roots = [
    'src/editor/resources/assets/js/editor/enterprise',
    'src/editor/resources/assets/js/editor/studio',
    'examples/editor/enterprise-studio/resources/assets/js',
  ];
  const violations = [];
  for (const prefix of roots) {
    const absolute = path.join(root, prefix);
    if (!await exists(absolute)) continue;
    for (const file of (await walk(absolute)).filter((entry) => /\.(?:m?js)$/.test(entry))) {
      if (path.basename(file) === 'NativeWebSocketCompatibilityAdapter.js') continue;
      const source = await readFile(file, 'utf8');
      if (/\bnew\s+(?:globalThis\.)?WebSocket\s*\(/.test(source)) violations.push(relative(file));
    }
  }
  if (violations.length) throw new Error(`Native WebSocket construction found in normal runtime: ${violations.join(', ')}`);
  return { violations: 0 };
});

async function verifyApplicationReadme(application) {
  const base = path.join(root, 'examples', 'editor', application);
  const readme = await readFile(path.join(base, 'README.md'), 'utf8');
  const files = (await walk(base)).filter((file) => path.basename(file) !== 'README.md');
  const missing = files.filter((file) => !readme.includes(`**File**: \`${relative(file)}\``)).map(relative);
  if (missing.length) throw Object.assign(new Error(`${application} README is missing complete payload markers.`), { details: missing });
  return { files: files.length, markers: (readme.match(/^\*\*File\*\*:/gm) || []).length };
}

await check('application-readmes-contain-complete-file-payloads', async () => ({
  articleEditor: await verifyApplicationReadme('article-editor'),
  enterpriseStudio: await verifyApplicationReadme('enterprise-studio'),
}));

await check('enterprise-shared-source-has-complete-payloads', async () => {
  const appendix = await readFile(path.join(root, 'ENTERPRISE-APPLICATION-SOURCE.md'), 'utf8');
  const sourceRoot = path.join(root, 'src', 'editor', 'enterprise');
  const files = (await walk(sourceRoot)).filter((file) => /\.(?:m?js)$/.test(file));
  const missing = files.filter((file) => !appendix.includes(`**File**: \`${relative(file)}\``)).map(relative);
  if (missing.length) throw Object.assign(new Error('Enterprise source appendix is incomplete.'), { details: missing });
  return { files: files.length };
});

await check('handbook-has-exact-27-section-structure', async () => {
  const handbook = await readFile(path.join(root, 'RAWNODE-EDITOR-HANDBOOK.md'), 'utf8');
  const numbers = Array.from(handbook.matchAll(/^##\s+(\d+)\./gm), (match) => Number(match[1]));
  const expected = Array.from({ length: 27 }, (_, index) => index + 1);
  if (JSON.stringify(numbers) !== JSON.stringify(expected)) throw new Error(`Handbook sections: ${numbers.join(', ')}`);
  return { sections: numbers.length };
});

await check('api-matrix-includes-required-surface', async () => {
  const matrix = JSON.parse(await readFile(path.join(root, 'API-MATRIX.json'), 'utf8'));
  const symbols = new Set((matrix.rows || []).map((row) => row.symbol || row.name || row.feature));
  const required = ['EditorEngine', 'EditorSchema', 'EditorManager', 'RawEditor', 'RawEditorState', 'OfflineOperationQueue'];
  const missing = required.filter((name) => !symbols.has(name));
  if (matrix.rowCount !== 72 || matrix.rows?.length !== 72 || missing.length) {
    throw new Error(`API matrix rowCount=${matrix.rowCount}, rows=${matrix.rows?.length}, missing=${missing.join(', ') || 'none'}`);
  }
  return { rows: matrix.rows.length, requiredSymbols: required.length };
});

const testSummaryHolder = {};
await check('node-and-contract-tests', async () => {
  const summary = await runTests();
  Object.assign(testSummaryHolder, summary);
  return summary;
});

await check('article-editor-complete-file-set', async () => {
  const required = [
    'app/Editor/Blocks/ArticleCalloutBlock.js',
    'app/Http/Controllers/ArticleApiController.js',
    'app/Http/Controllers/ArticleEditorController.js',
    'app/Models/Article.js',
    'app/Providers/ArticleEditorServiceProvider.js',
    'config/editor.js',
    'config/importmap.js',
    'database/migrations/20260731010000_create_article_editor_indexes.js',
    'resources/assets/css/article-editor.css',
    'resources/assets/js/article-editor.js',
    'resources/views/articles/edit.rnv',
    'resources/views/articles/show.rnv',
    'resources/views/layouts/editor.rnv',
    'routes/web.js',
    'routes/ws.js',
    'tests/article-editor.test.js',
  ];
  const base = path.join(root, 'examples', 'editor', 'article-editor');
  const missing = [];
  for (const entry of required) if (!await exists(path.join(base, entry))) missing.push(entry);
  if (missing.length) throw new Error(`Missing Article Editor files: ${missing.join(', ')}`);
  return { files: required.length };
});

await check('enterprise-studio-complete-file-set', async () => {
  const required = [
    'app/Editor/EnterpriseSource.js',
    'app/Editor/Extensions/DocumentationExtension.js',
    'app/Http/Controllers/StudioApiController.js',
    'app/Http/Controllers/StudioController.js',
    'app/Policies/DocumentationEditorPolicy.js',
    'app/Providers/DocumentationStudioServiceProvider.js',
    'app/Repositories/RawMongoCommentRepository.js',
    'app/Repositories/RawMongoWorkflowAuditRepository.js',
    'app/Services/EditorEventBus.js',
    'app/Services/EditorScope.js',
    'app/Services/RedisEditorFanout.js',
    'app/Services/ScopedDocumentService.js',
    'app/Services/ScopedTransactionService.js',
    'config/editor.enterprise.js',
    'config/importmap.js',
    'database/migrations/20260731020000_create_documentation_studio_collections.js',
    'resources/assets/css/documentation-studio.css',
    'resources/assets/js/documentation-studio.js',
    'resources/assets/js/documentation-studio/editor-adapter.js',
    'resources/assets/js/documentation-studio/main.js',
    'resources/assets/js/documentation-studio/ws-routes.js',
    'resources/views/docs/show.rnv',
    'resources/views/docs/studio.rnv',
    'resources/views/layouts/docs.rnv',
    'resources/views/layouts/studio.rnv',
    'routes/web.js',
    'routes/ws.js',
    'tests/enterprise-studio.test.js',
  ];
  const base = path.join(root, 'examples', 'editor', 'enterprise-studio');
  const missing = [];
  for (const entry of required) if (!await exists(path.join(base, entry))) missing.push(entry);
  if (missing.length) throw new Error(`Missing Enterprise Studio files: ${missing.join(', ')}`);
  return { files: required.length };
});

await check('source-snapshot-and-provider-contract-present', async () => {
  const required = [
    'SOURCE-SNAPSHOT.md',
    '.env.d/42-editor-pwa.env',
    'src/editor/src/editor/index.js',
    'src/editor/resources/assets/js/editor/index.js',
    'src/editor/enterprise/index.js',
    'src/foundation/providers/EditorServiceProvider.js',
  ];
  const missing = [];
  for (const entry of required) if (!await exists(path.join(root, entry))) missing.push(entry);
  if (missing.length) throw new Error(`Missing source snapshot files: ${missing.join(', ')}`);
  return { files: required.length };
});

const ok = checks.every((entry) => entry.ok);
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  ok,
  status: ok ? 'PASS' : 'FAIL',
  package: { name: packageJson.name, version: packageJson.version },
  summary: {
    checks: checks.length,
    passed: checks.filter((entry) => entry.ok).length,
    failed: checks.filter((entry) => !entry.ok).length,
    examples: catalog.examples.length,
    apiMatrixRows: 72,
    javascriptFiles: javascriptFiles.length,
    ...testSummaryHolder,
    durationMs: Date.now() - startedAt,
  },
  checks,
  externalValidationNotPerformed: [
    'Real browser caret, selection, IME, clipboard, accessibility, responsive-layout, and mobile testing.',
    'Real RawMongo transaction, durability, index, backup, restore, replication, and failover testing.',
    'Real Redis cache, fanout, shared-rate-limit, stream, and multi-node presence testing.',
    'Live HTTP, WebSocket, RawSocketClient, network-partition, and backpressure testing.',
    'Multi-node convergence, rolling deployment, and worker failover testing.',
  ],
};

await writeFile(path.join(root, 'VALIDATION.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

const detail = (value) => {
  if (value == null) return 'Verified';
  if (typeof value === 'string') return value.replace(/\|/g, '\\|');
  return `\`${JSON.stringify(value)}\``;
};
const markdown = [
  '# RawNode Editor Handbook Validation',
  '',
  `- Status: **${report.status}**`,
  `- Checks: ${report.summary.passed}/${report.summary.checks} passed`,
  `- Catalog: ${report.summary.examples} examples`,
  `- Node/contract tests: ${report.summary.pass || 0}/${report.summary.tests || 0} passed`,
  `- Test files: ${report.summary.testFiles || 0}`,
  `- JavaScript files syntax-checked: ${report.summary.javascriptFiles}`,
  `- API matrix rows: ${report.summary.apiMatrixRows}`,
  `- Duration: ${report.summary.durationMs} ms`,
  '',
  '## Checks',
  '',
  '| Check | Status | Details |',
  '|---|---|---|',
  ...checks.map((entry) => `| ${entry.name} | ${entry.ok ? 'PASS' : 'FAIL'} | ${entry.ok ? detail(entry.details) : String(entry.error || 'Failed').replace(/\|/g, '\\|')} |`),
  '',
  '## External validation not performed',
  '',
  ...report.externalValidationNotPerformed.map((entry) => `- ${entry}`),
  '',
  '## Validation boundary',
  '',
  'The executable Node and source-contract suite validates the packaged code, imports, examples, server-side behavior, browser-module contracts under a minimal DOM shim, and application composition. It does not replace real browser, database, Redis, network, or multi-node deployment validation.',
  '',
].join('\n');
await writeFile(path.join(root, 'VALIDATION.md'), markdown, 'utf8');

process.stdout.write(`${JSON.stringify(report.summary, null, 2)}\n`);
if (!ok) process.exitCode = 1;
