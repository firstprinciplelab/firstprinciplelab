#!/usr/bin/env node
'use strict';
import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';
const runtime=await getFileRuntime();const result=await runtime.workerHealth.snapshot();console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='HEALTHY'?0:result.status==='DEGRADED'?1:2;
