#!/usr/bin/env node
'use strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(process.argv[2] || new URL('..', import.meta.url).pathname);
const manifest = JSON.parse(await readFile(path.join(root,'MANIFEST.json'),'utf8'));
const failures=[];
for (const item of manifest.files) {
  const absolute=path.join(root,item.path);
  try { const bytes=await readFile(absolute); const info=await stat(absolute); const sha256=createHash('sha256').update(bytes).digest('hex'); if(sha256!==item.sha256||bytes.length!==item.bytes||(info.mode&0o777)!==item.mode) failures.push({path:item.path,expected:item,actual:{sha256,bytes:bytes.length,mode:info.mode&0o777}}); }
  catch(error){ failures.push({path:item.path,error:error.message}); }
}
if(failures.length){process.stderr.write(JSON.stringify({ok:false,failures},null,2)+'\n');process.exitCode=1;}else process.stdout.write(JSON.stringify({ok:true,files:manifest.files.length,totalBytes:manifest.totalBytes})+'\n');
