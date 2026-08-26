#!/usr/bin/env node
'use strict';

import Colors from '../index.js';
import { BenchmarkCommand } from '../src/console/commands/BenchmarkCommand.js';

const result = await new BenchmarkCommand(Colors).handle({
  iterations: process.env.BENCH_ITERATIONS || process.argv[2],
});
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
await Colors.dispose();
