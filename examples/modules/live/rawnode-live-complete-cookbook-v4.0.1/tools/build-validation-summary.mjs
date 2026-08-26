#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const readJson = async (relative) => JSON.parse(await readFile(path.join(root, relative), 'utf8'));
const packageJson = await readJson('package.json');
const syntax = await readJson('validation/syntax.json');
const relativeImports = await readJson('validation/relative-imports.json');
const activeImports = await readJson('validation/active-imports.json');
const types = await readJson('validation/types.json');
const importMap = await readJson('validation/import-map.json');
const assetPublication = await readJson('validation/asset-publication.json');
const documentation = await readJson('validation/documentation.json');
const benchmarkEvidence = await readJson('validation/benchmark-evidence.json');
const benchmarks = await readJson('validation/benchmarks.json');
const api = await readJson('validation/api-inventory.json');
const errors = await readJson('validation/error-inventory.json');
const events = await readJson('validation/event-inventory.json');
const commands = await readJson('validation/command-inventory.json');
const testsTap = await readFile(path.join(root, 'validation/tests.tap'), 'utf8');

const tests = {
  ok: matchNumber(testsTap, /^# tests (\d+)$/m) === matchNumber(testsTap, /^# pass (\d+)$/m)
    && matchNumber(testsTap, /^# fail (\d+)$/m) === 0,
  tests: matchNumber(testsTap, /^# tests (\d+)$/m),
  passed: matchNumber(testsTap, /^# pass (\d+)$/m),
  failed: matchNumber(testsTap, /^# fail (\d+)$/m),
  cancelled: matchNumber(testsTap, /^# cancelled (\d+)$/m),
  skipped: matchNumber(testsTap, /^# skipped (\d+)$/m),
  todo: matchNumber(testsTap, /^# todo (\d+)$/m),
  durationMs: matchNumber(testsTap, /^# duration_ms ([\d.]+)$/m),
};

const dependencyCount = Object.keys(packageJson.dependencies || {}).length + Object.keys(packageJson.devDependencies || {}).length;
const summary = {
  schemaVersion: 2,
  package: packageJson.name,
  version: packageJson.version,
  executedAt: String(benchmarks.generatedAt || new Date().toISOString()).slice(0, 10),
  environment: benchmarks.environment,
  zeroExternalDependencies: dependencyCount === 0,
  externalDependencyCount: dependencyCount,
  syntax,
  relativeImports,
  activeImports,
  types,
  api: {
    serverExports: api.serverExports?.length || 0,
    browserExports: api.browserExports?.length || 0,
    clientProtocolExports: api.clientProtocolExports?.length || 0,
    providerBindings: api.providerBindings?.length || 0,
    applicationHelpers: api.applicationHelpers?.length || 0,
    browserGlobals: api.browserGlobals?.length || 0,
  },
  errors: { codes: errors.count || errors.errors?.length || 0 },
  events: { unique: events.uniqueEventCount || 0, emissions: events.emissionCount || 0 },
  commands: { count: commands.count || commands.commands?.length || 0 },
  importMap,
  assetPublication,
  documentation,
  benchmarkEvidence,
  tests,
  benchmarks: {
    schemaVersion: benchmarks.schemaVersion,
    scenarios: benchmarks.results?.length || 0,
    environment: benchmarks.environment,
    methodology: benchmarks.methodology,
    suite: benchmarks.suite,
    results: benchmarks.results,
    validationBoundaries: benchmarks.validationBoundaries,
  },
  externalValidation: {
    nativeBrowserMatrix: 'required',
    accessibilityAssistiveTechnology: 'required',
    multiHourMemorySoak: 'required',
    realRedisFailureAndRecovery: 'required',
    realRawMongoIntegration: 'required',
    realAuthSessionAccessIntegration: 'required',
    multiProcessMultiNodeChaos: 'required',
    productionLoadAndCapacity: 'required',
  },
};

await writeFile(path.join(root, 'validation/summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ok: true, output: 'validation/summary.json', tests: tests.tests, benchmarks: summary.benchmarks.scenarios })}\n`);

function matchNumber(source, expression) {
  const value = source.match(expression)?.[1];
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
