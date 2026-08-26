'use strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, digest, exists, rootOf, stableJson, stableValue } from '../support/index.js';
import { CacheManifestError } from '../errors/CacheStudioError.js';
import { CacheStudioManifestValidator } from './CacheStudioManifestValidator.js';
export class CacheStudioManifestManager {
  constructor(options={}){this.app=options.app||null;this.root=rootOf(this.app,options.root);this.path=options.path||'storage/framework/cache-studio/manifests/cache-studio.json';this.registry=options.registry;this.compiler=options.compiler;this.validator=options.validator||new CacheStudioManifestValidator();this.runtime=options.runtime||(()=>({}));this.profile=options.profile||'enterprise';this._current=null;}
  file(){return path.resolve(this.root,this.path);}
  async build(options={}){await this.registry.discover({refresh:options.refresh});this._current=this.compiler.compile(this.registry.list(),{profile:options.profile||this.profile,runtime:await this.runtime(),runtimeContract:options.runtimeContract});return this._current;}
  async write(options={}){const manifest=options.manifest||await this.build(options);const validation=this.validator.validate(manifest,{required:true});if(!validation.ok)throw new CacheManifestError('Refusing to write an invalid Cache Studio manifest.',{details:validation});await atomicWrite(this.file(),stableJson(manifest,2)+'\n',{mode:0o600});return Object.freeze({ok:true,path:this.path,buildId:manifest.buildId,sha256:digest(await readFile(this.file()))});}
  async read(){if(!(await exists(this.file())))return null;return JSON.parse(await readFile(this.file(),'utf8'));}
  async verify(options={}){const manifest=await this.read();if(!manifest){if(options.required)throw new CacheManifestError(`Required Cache Studio manifest is missing: ${this.path}`,{code:'CACHE_MANIFEST_MISSING'});return Object.freeze({ok:true,required:false,missing:true,path:this.path});}const validation=this.validator.validate(manifest,{required:options.required});return Object.freeze({...validation,path:this.path,buildId:manifest.buildId});}
  async diff(options={}){const stored=await this.read();const current=await this.build({...options,refresh:true});if(!stored)return Object.freeze({ok:true,changed:true,stored:null,current:current.buildId});const storedDefs=new Map((stored.definitions||[]).map((d)=>[`${d.kind}:${d.id}`,d]));const currentDefs=new Map((current.definitions||[]).map((d)=>[`${d.kind}:${d.id}`,d]));const added=[];const removed=[];const changed=[];for(const [key,value] of currentDefs){if(!storedDefs.has(key))added.push(key);else if(digest(stableValue(value))!==digest(stableValue(storedDefs.get(key))))changed.push(key);}for(const key of storedDefs.keys())if(!currentDefs.has(key))removed.push(key);return Object.freeze({ok:true,changed:stored.buildId!==current.buildId,stored:stored.buildId,current:current.buildId,added:Object.freeze(added),removed:Object.freeze(removed),changedDefinitions:Object.freeze(changed)});}
}
export default CacheStudioManifestManager;
