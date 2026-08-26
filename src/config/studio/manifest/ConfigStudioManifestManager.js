'use strict';

import path from 'node:path';
import { readJson, resolveInside, stableStringify, writeAtomic } from '../support/index.js';

export class ConfigStudioManifestManager {
  constructor(options={}){this.root=path.resolve(options.root||process.cwd());this.path=resolveInside(this.root,options.path||'storage/framework/config-studio/manifests/config-studio.json','Config Studio manifest path');this.compiler=options.compiler;this.maxBytes=Math.max(1,Number(options.maxBytes)||16777216);}
  async build(context={}){if(!this.compiler)throw new Error('Config Studio manifest compiler is unavailable.');return this.compiler.compile(context);}
  validate(manifest){const issues=[];if(!manifest||typeof manifest!=='object')issues.push({code:'CONFIG_MANIFEST_INVALID',severity:'error',message:'Manifest must be an object.'});if(manifest?.schemaVersion!==1)issues.push({code:'CONFIG_MANIFEST_SCHEMA',severity:'error',message:`Unsupported manifest schema [${manifest?.schemaVersion}].`});if(!manifest?.buildId)issues.push({code:'CONFIG_MANIFEST_BUILD_ID',severity:'error',message:'Manifest buildId is missing.'});const bytes=Buffer.byteLength(stableStringify(manifest||{}));if(bytes>this.maxBytes)issues.push({code:'CONFIG_MANIFEST_BYTES',severity:'error',message:`Manifest exceeds ${this.maxBytes} bytes.`});return{ok:!issues.some((i)=>i.severity==='error'),bytes,issues};}
  async write(manifest){const validation=this.validate(manifest);if(!validation.ok){const error=new Error('Config Studio manifest validation failed.');error.issues=validation.issues;throw error;}await writeAtomic(this.path,`${stableStringify(manifest,2)}\n`,{mode:0o600});return{ok:true,path:this.path,bytes:validation.bytes,buildId:manifest.buildId};}
  async load(){return readJson(this.path,null);}
  async verify({required=false,expected=null}={}){const manifest=await this.load();if(!manifest)return{ok:!required,missing:true,path:this.path,issues:required?[{code:'CONFIG_MANIFEST_MISSING',severity:'error',message:`Required Config Studio manifest [${path.relative(this.root,this.path)}] is missing.`,remediation:'Run: node raw config:manifest:build --write'}]:[]};const validation=this.validate(manifest);const issues=[...validation.issues];if(expected?.buildId&&expected.buildId!==manifest.buildId)issues.push({code:'CONFIG_MANIFEST_DRIFT',severity:'error',message:`Manifest drift detected: stored [${manifest.buildId}], current [${expected.buildId}].`});return{ok:!issues.some((i)=>i.severity==='error'),missing:false,path:this.path,buildId:manifest.buildId,manifest,issues};}
}
export default ConfigStudioManifestManager;
