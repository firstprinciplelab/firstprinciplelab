'use strict';
const { parseArgs } = require('node:util');
const path = require('node:path');

const { runController } = require('../controller');

const parsed = parseArgs({
  options: {
    grep: { type: 'string' },
    seed: { type: 'string' },
    only: { type: 'boolean', default: false },
    skip: { type: 'boolean', default: false },
    bail: { type: 'boolean', default: false },
    retries: { type: 'string' },
    concurrency: { type: 'string', default: 'auto' },
    timeout: { type: 'string' },
    coverage: { type: 'boolean', default: false },
    reporter: { type: 'string', default: 'spec' },
    update: { type: 'boolean', default: false },
    'update-snapshots': { type: 'boolean', default: false },
    watch: { type: 'boolean', default: false },
    threshold: { type: 'string' },
    strictNonBlocking: { type: 'boolean', default: false },
    failOnRealNetwork: { type: 'boolean', default: false },
    config: { type: 'string' }
  },
  allowPositionals: true
});

const [command = 'run'] = parsed.positionals;
runController({ command, argv: parsed, cwd: process.cwd(), exe: process.argv[1], now: Date.now() })
  .catch((err) => {
    console.error('[rnt] Fatal:', err && err.stack ? err.stack : String(err));
    process.exit(3);
  });
