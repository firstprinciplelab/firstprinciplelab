'use strict';
import { parentPort } from 'node:worker_threads';
import { CssCompiler } from './CssCompiler.js';
parentPort.on('message',(message)=>{const {id,source,compilerOptions,compileOptions}=message;try{const compiler=new CssCompiler(compilerOptions||{});const result=compiler.compile(source,compileOptions||{});parentPort.postMessage({id,ok:true,result});}catch(error){parentPort.postMessage({id,ok:false,error:{name:error?.name||'Error',code:error?.code||null,message:error?.message||String(error),stack:error?.stack||null}});}});
