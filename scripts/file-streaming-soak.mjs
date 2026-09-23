#!/usr/bin/env node
'use strict';
import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';
import { runStreamingProbe } from '../app/Operations/Commissioning/Files/Support/streaming.js';
function number(name,fallback){const i=process.argv.indexOf(name);const n=Number(i<0?undefined:process.argv[i+1]);return Number.isFinite(n)?n:fallback;}
const runtime=await getFileRuntime();const bytes=number('--bytes',Number(process.env.FPL_FILE_COMMISSIONING_STREAM_BYTES||256*1024*1024));const result=await runStreamingProbe({store:runtime.store,bytes,chunkBytes:number('--chunk',256*1024),maximumEventLoopP99Ms:number('--max-event-loop-p99-ms',50)});console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='PASS'?0:1;
