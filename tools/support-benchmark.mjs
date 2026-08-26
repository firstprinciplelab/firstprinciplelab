#!/usr/bin/env node
'use strict';

import { SupportManager } from '../src/support/SupportManager.js';

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1) return process.argv[index + 1] ?? fallback;
  return fallback;
}

const positional = process.argv.slice(2).filter((value) => !String(value).startsWith('--'));
const iterations = Math.max(1, Number(option('iterations', positional[0])) || 50_000);
const depth = Math.max(0, Number(option('depth', positional[1])) || 10);
const manager = new SupportManager({
  configuration: {
    profile: 'test',
    observability: { historyLimit: 0, recorderItems: 0, recorderBytes: 0 },
  },
});
await manager.start();
try { process.stdout.write(`${JSON.stringify(await manager.benchmark({ iterations, depth }), null, 2)}\n`); }
finally { await manager.close(); }
