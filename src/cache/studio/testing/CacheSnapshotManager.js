'use strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, digest, exists, kebab, rootOf, stableJson } from '../support/index.js';
export class CacheSnapshotManager { constructor(options={}){this.app=options.app||null;this.root=rootOf(this.app,options.root);this.path=options.path||'storage/framework/cache-studio/snapshots';} file(subject,story){return path.resolve(this.root,this.path,kebab(subject),`${kebab(story)}.json`);} async compare(subject,story,value,options={}){const file=this.file(subject,story);const serialized=stableJson(value,2)+'\n';if(options.update||!(await exists(file))){await atomicWrite(file,serialized,{mode:0o600});return Object.freeze({ok:true,updated:true,path:path.relative(this.root,file).split(path.sep).join('/'),sha256:digest(serialized)});}const expected=await readFile(file,'utf8');return Object.freeze({ok:expected===serialized,updated:false,path:path.relative(this.root,file).split(path.sep).join('/'),expectedSha256:digest(expected),actualSha256:digest(serialized)});} }
export default CacheSnapshotManager;
