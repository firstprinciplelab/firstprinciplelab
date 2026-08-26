#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCli, overridesFromCli } from './parser.mjs';
import { HELP } from './help.mjs';
import { ConfigLoader, mergeConfig } from '../config/ConfigLoader.mjs';
import { TestApplication } from '../foundation/TestApplication.mjs';
import { WatchController } from '../watch/WatchController.mjs';
import { diagnose } from '../observability/Diagnostics.mjs';
import { listTests } from './commands/list.mjs';
import { relatedTests } from './commands/related.mjs';
import { gitChangedFiles } from './commands/changed.mjs';
import { benchmark } from './commands/bench.mjs';
import { loadTest } from './commands/load.mjs';
import { initialize } from './commands/init.mjs';
import { inspectProject } from './commands/inspect.mjs';
import { serializeError } from '../runtime/errors.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function output(value, { json = false, compact = false } = {}) {
  if (json || typeof value !== 'string') process.stdout.write(`${JSON.stringify(value, null, compact ? 0 : 2)}\n`);
  else process.stdout.write(`${value}\n`);
}

async function version() {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  return pkg.version;
}

async function loadConfiguration(parsed, extraOverrides = {}) {
  const overrides = mergeConfig(Object.create(null), overridesFromCli(parsed.values, parsed.command), extraOverrides);
  return new ConfigLoader({ cwd: process.cwd() }).load({ configFile: parsed.values.config, overrides });
}

export async function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCli(argv);
  if (parsed.values.help || parsed.command === 'help') { output(HELP); return 0; }
  if (parsed.values.version) { output(await version()); return 0; }

  if (parsed.command === 'bench') { output(await benchmark(parsed.values), { json: parsed.values.json, compact: parsed.values.compact }); return 0; }
  if (parsed.command === 'load') { const result = await loadTest(parsed.values); output(result, { json: true, compact: parsed.values.compact }); return result.failed ? 1 : 0; }
  if (parsed.command === 'init') { output({ ok: true, file: await initialize(process.cwd(), { force: parsed.values.force }) }, { json: parsed.values.json }); return 0; }

  let extra = {};
  if (parsed.command === 'changed') {
    const baseConfig = await loadConfiguration(parsed);
    const changed = await gitChangedFiles(baseConfig, parsed.values.base);
    extra = { filters: { related: changed } };
  }
  const config = await loadConfiguration(parsed, extra);

  if (parsed.command === 'doctor') { const result = await diagnose(config); output(result, { json: true, compact: parsed.values.compact }); return result.ok ? 0 : 3; }
  if (parsed.command === 'inspect') { output(await inspectProject(config), { json: true, compact: parsed.values.compact }); return 0; }
  if (parsed.command === 'list') { output(await listTests(config), { json: parsed.values.json || true, compact: parsed.values.compact }); return 0; }
  if (parsed.command === 'related') { output(await relatedTests(config, parsed.positionals), { json: true, compact: parsed.values.compact }); return 0; }

  const application = new TestApplication(config);
  await application.boot();
  let watchController = null;
  const terminate = (signal) => {
    const reason = Object.assign(new Error(`Received ${signal}.`), { code: 'RNT_SIGNAL', signal });
    watchController?.stop(reason);
    application.abort(reason);
  };
  const onSigint = () => terminate('SIGINT');
  const onSigterm = () => terminate('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  try {
    if (parsed.command === 'watch' || config.watch.enabled) {
      watchController = new WatchController(application);
      await watchController.start();
      return 0;
    }
    const summary = await application.run();
    return summary.exitCode;
  } finally {
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
    await application.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().then((code) => { process.exitCode = code; }).catch((error) => {
    process.stderr.write(`${JSON.stringify({ ok: false, error: serializeError(error) }, null, 2)}\n`);
    process.exitCode = error?.code === 'RNT_CONFIGURATION_ERROR' ? 3 : 1;
  });
}
