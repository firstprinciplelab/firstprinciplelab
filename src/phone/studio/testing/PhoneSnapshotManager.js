'use strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { atomicWrite, ensureInside, fileExists, normalizeRelative, stableNormalize, stableStringify } from '../support/index.js';
export class PhoneSnapshotManager {
  constructor(options={}){this.root=path.resolve(options.root||process.cwd());this.directory=ensureInside(this.root,path.resolve(this.root,options.directory||'tests/Phone/__snapshots__'),'phone snapshot path');}
  normalize(result){const value=result?.toJSON?result.toJSON({includeBody:true,includeVariables:false}):result;const normalized=stableNormalize(value);delete normalized.durationMs;delete normalized.source?.filePath;return normalized;}
  path(definition,story='default'){return path.join(this.directory,`${normalizeRelative(String(definition).replace(/Message$/,''))}.${normalizeRelative(story)}.snap.json`);}
  async compare(definition,story,result,options={}){const file=this.path(definition,story);const actual=this.normalize(result);if(options.update===true||!await fileExists(file)){if(options.update!==true&&!options.create) return {ok:false,missing:true,file:path.relative(this.root,file),actual};await atomicWrite(file,`${stableStringify(actual,2)}\n`,{mode:0o644});return {ok:true,updated:true,file:path.relative(this.root,file)};}const expected=JSON.parse(await readFile(file,'utf8'));const ok=stableStringify(expected)===stableStringify(actual);return {ok,file:path.relative(this.root,file),expected:ok?undefined:expected,actual:ok?undefined:actual};}
}
export default PhoneSnapshotManager;
