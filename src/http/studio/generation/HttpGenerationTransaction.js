'use strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertNoSymlinkEscape, resolveInside, sha256, writeAtomic } from '../support/index.js';
export class HttpGenerationTransaction {
  constructor(options={}){this.root=path.resolve(options.root||process.cwd());}
  async plan(artifacts,options={}){const files=[];for(const artifact of artifacts){const absolute=resolveInside(this.root,artifact.path,'HTTP generation target');await assertNoSymlinkEscape(this.root,absolute);let current=null;try{current=await fs.readFile(absolute,'utf8');}catch(error){if(error?.code!=='ENOENT')throw error;}const status=current===null?'create':current===artifact.content?'unchanged':options.force?'replace':'conflict';files.push({path:artifact.path,absolute,content:artifact.content,status,currentHash:current===null?null:sha256(current),nextHash:sha256(artifact.content),...(options.diff?{current,next:artifact.content}:{})});}return{files,conflicts:files.filter((entry)=>entry.status==='conflict').map((entry)=>entry.path)};}
  async apply(plan){if(plan.conflicts.length)throw new Error(`HTTP generation conflicts: ${plan.conflicts.join(', ')}`);const writes=[];try{for(const file of plan.files){if(file.status==='unchanged')continue;let backup=null;try{backup=await fs.readFile(file.absolute);}catch(error){if(error?.code!=='ENOENT')throw error;}writes.push({file,backup});await writeAtomic(file.absolute,file.content,{mode:0o644});}return{...plan,ok:true,applied:true,written:writes.map((entry)=>entry.file.path)};}catch(error){for(const entry of writes.reverse()){if(entry.backup===null)await fs.rm(entry.file.absolute,{force:true});else await writeAtomic(entry.file.absolute,entry.backup,{mode:0o644});}throw error;}}
}
export default HttpGenerationTransaction;
