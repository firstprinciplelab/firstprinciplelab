#!/usr/bin/env node
'use strict';
import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';
const runtime=await getFileRuntime();const result=await runtime.scanners.health();console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='UNHEALTHY'?2:result.status==='DEGRADED'?1:0;
