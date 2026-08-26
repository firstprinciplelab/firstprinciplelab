'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoMetrics } from '#rawmongo/observability';

export async function main() {
    const metrics = new RawMongoMetrics({ enabled: true, prefix: 'cookbook', maxSeries: 100 });
metrics.increment('commands_total', 1, { command: 'find' });
metrics.observe('command_duration_ms', 12, { command: 'find' });
const snapshot = metrics.snapshot();
const prometheus = metrics.prometheus();
assert.match(prometheus, /cookbook_commands_total/);
print('metrics', { snapshot, prometheus });
  }

  if (isMain(import.meta.url)) await main();
