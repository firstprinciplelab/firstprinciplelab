#!/usr/bin/env node
'use strict';

import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const runtime = await bootFirstPrincipleLabFiles();
const limit = Math.max(1, Number(process.argv[process.argv.indexOf('--max') + 1] || 1000));
let claimed = 0;
let loops = 0;
while (claimed < limit) {
  const result = await runtime.worker.drainOnce();
  loops += 1;
  claimed += result.claimed;
  if (!result.claimed) break;
}
console.log(JSON.stringify({ claimed, loops, snapshot: runtime.worker.snapshot() }, null, 2));
