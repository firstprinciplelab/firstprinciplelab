#!/usr/bin/env node
'use strict';
import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';
const runtime=await getFileRuntime();const result=await runtime.recovery.snapshot({persist:process.argv.includes('--persist')});console.log(JSON.stringify(result,null,2));process.exitCode=result.reconciliation.status==='UNHEALTHY'?2:0;
