#!/usr/bin/env node
'use strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
const root=path.resolve(new URL('..',import.meta.url).pathname);
const steps=[
 ['syntax','tools/check-source.mjs'],
 ['relative-imports','tools/check-relative-imports.mjs'],
 ['active-imports','tools/check-active-imports.mjs'],
 ['types','tools/check-types.mjs'],
 ['api-inventory','tools/build-api-inventory.mjs'],
 ['api-reference','tools/check-api-reference.mjs'],
 ['error-inventory','tools/build-error-inventory.mjs'],
 ['error-reference','tools/check-error-reference.mjs'],
 ['event-inventory','tools/build-event-inventory.mjs'],
 ['event-reference','tools/check-event-reference.mjs'],
 ['command-inventory','tools/build-command-inventory.mjs'],
 ['command-reference','tools/check-command-reference.mjs'],
 ['import-map','tools/check-importmap.mjs'],
 ['asset-publication','tools/verify-asset-publication.mjs'],
 ['documentation','tools/check-documentation.mjs'],
 ['benchmark-evidence','tools/check-benchmark-evidence.mjs'],
 ['tests','tools/run-tests.mjs'],
 ['manifest','tools/verify-manifest.mjs'],
];
const results=[];
for(const [name,file] of steps){const started=Date.now();const code=await run(process.execPath,[file],root);results.push({name,ok:code===0,durationMs:Date.now()-started});if(code!==0){process.stderr.write(JSON.stringify({ok:false,results},null,2)+'\n');process.exitCode=code;break;}}
if(!process.exitCode)process.stdout.write(JSON.stringify({ok:true,results},null,2)+'\n');
function run(command,args,cwd){return new Promise((resolve,reject)=>{const child=spawn(command,args,{cwd,stdio:'inherit',env:{...process.env,TERM:process.env.TERM||'dumb'}});child.once('error',reject);child.once('close',(code)=>resolve(code??1));});}
