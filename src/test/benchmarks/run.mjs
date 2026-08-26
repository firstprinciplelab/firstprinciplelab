#!/usr/bin/env node
'use strict';

import { benchmark } from '../src/cli/commands/bench.mjs';

const result = await benchmark({
  samples: Number(process.env.RNT_BENCH_SAMPLES) || 20,
  warmup: Number(process.env.RNT_BENCH_WARMUP) || 5,
});

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
