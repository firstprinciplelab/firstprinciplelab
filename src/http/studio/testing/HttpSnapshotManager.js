'use strict';
import path from 'node:path';
import { readJson, rootOf, sha256, stableStringify, writeAtomic } from '../support/index.js';
export class HttpSnapshotManager { constructor(options={}){this.root=path.resolve(options.root||rootOf(options.app));this.directory=path.resolve(this.root,options.directory||'storage/framework/http-studio/snapshots');} file(id){return path.join(this.directory,`${String(id).replace(/[^A-Za-z0-9_.-]+/g,'_')}.json`);} async read(id){return readJson(this.file(id),null);} async write(id,value){const snapshot={id:String(id),checksum:sha256(stableStringify(value)),value};await writeAtomic(this.file(id),`${JSON.stringify(snapshot,null,2)}\n`,{mode:0o600});return snapshot;} async update(id,value){return this.write(id,value);} async compare(id,value){const stored=await this.read(id);const checksum=sha256(stableStringify(value));return{ok:stored?.checksum===checksum,stored:stored?.checksum||null,current:checksum};} }
export default HttpSnapshotManager;
