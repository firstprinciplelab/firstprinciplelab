'use strict';

import { parseArgs } from 'node:util';

export function parseCli(argv) {
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      config: { type: 'string' },
      grep: { type: 'string' },
      tag: { type: 'string', multiple: true },
      'exclude-tag': { type: 'string', multiple: true },
      file: { type: 'string', multiple: true },
      related: { type: 'string', multiple: true },
      changed: { type: 'boolean' },
      failed: { type: 'boolean' },
      invert: { type: 'boolean' },
      seed: { type: 'string' },
      shard: { type: 'string' },
      concurrency: { type: 'string' },
      'test-concurrency': { type: 'string' },
      timeout: { type: 'string' },
      'hook-timeout': { type: 'string' },
      retries: { type: 'string' },
      'file-retries': { type: 'string' },
      bail: { type: 'boolean' },
      'fail-on-flaky': { type: 'boolean' },
      'bail-mode': { type: 'string' },
      coverage: { type: 'boolean' },
      threshold: { type: 'string' },
      reporter: { type: 'string', multiple: true },
      output: { type: 'string' },
      update: { type: 'boolean' },
      'update-snapshots': { type: 'boolean' },
      prune: { type: 'boolean' },
      watch: { type: 'boolean' },
      poll: { type: 'boolean' },
      'strict-non-blocking': { type: 'string' },
      'fail-on-real-network': { type: 'boolean' },
      colors: { type: 'string' },
      'colors-module': { type: 'string' },
      json: { type: 'boolean' },
      compact: { type: 'boolean' },
      base: { type: 'string' },
      url: { type: 'string' },
      duration: { type: 'string' },
      connections: { type: 'string' },
      samples: { type: 'string' },
      warmup: { type: 'string' },
      force: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  const [command = 'run', ...positionals] = parsed.positionals;
  return { command, positionals, values: parsed.values };
}

export function overridesFromCli(values, command = 'run') {
  const overrides = {};
  const set = (path, value) => {
    if (value === undefined) return;
    const parts = path.split('.');
    let cursor = overrides;
    for (const part of parts.slice(0, -1)) cursor = cursor[part] ||= {};
    cursor[parts.at(-1)] = value;
  };
  set('filters.grep', values.grep);
  set('filters.invert', values.invert);
  set('filters.tags', values.tag);
  set('filters.excludeTags', values['exclude-tag']);
  set('filters.files', values.file);
  set('filters.related', values.related);
  set('filters.changed', values.changed);
  set('filters.failed', command === 'failed' ? true : values.failed);
  set('seed', values.seed);
  set('shard', values.shard);
  if (values.concurrency !== undefined) set('concurrency', values.concurrency === 'auto' ? 'auto' : Number(values.concurrency));
  if (values['test-concurrency'] !== undefined) set('testConcurrency', Number(values['test-concurrency']));
  set('timeouts.test', values.timeout);
  set('timeouts.hook', values['hook-timeout']);
  if (values.retries !== undefined) set('retries.tests', Number(values.retries));
  if (values['file-retries'] !== undefined) set('retries.files', Number(values['file-retries']));
  set('bail', values.bail);
  set('failOnFlaky', values['fail-on-flaky']);
  set('bailMode', values['bail-mode']);
  set('coverage.enabled', command === 'coverage' ? true : values.coverage);
  if (values.threshold !== undefined) set('coverage.thresholds.lines', Number(values.threshold));
  set('reporters', values.reporter);
  set('outputDir', values.output);
  set('snapshots.update', command === 'snapshots' ? true : (values.update === true || values['update-snapshots'] === true ? true : undefined));
  set('snapshots.prune', values.prune);
  set('watch.enabled', command === 'watch' ? true : values.watch);
  set('watch.usePolling', values.poll);
  if (values['strict-non-blocking'] !== undefined) set('strictNonBlocking.mode', values['strict-non-blocking'] === 'true' ? 'enforce' : values['strict-non-blocking']);
  set('strictNonBlocking.realNetwork', values['fail-on-real-network']);
  if (values.colors !== undefined) {
    const normalized = String(values.colors).toLowerCase();
    set('colors.enabled', !['0', 'false', 'off', 'no'].includes(normalized));
    if (/^[0-3]$/.test(normalized)) set('colors.level', Number(normalized));
  }
  set('colors.module', values['colors-module']);
  return overrides;
}
