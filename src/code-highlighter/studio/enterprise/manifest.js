'use strict';

import path from 'node:path';
import fs from 'node:fs/promises';
import { atomicWrite, sha256, stableStringify, within } from './support.js';

function stripClass(entry){const value={...entry};delete value.class;delete value.source;return value;}
export class CodeHighlighterManifestCompiler {
  constructor(options={}){this.manager=options.manager;this.registry=options.registry;this.integrations=options.integrations||{};this.maxBytes=Math.max(1,Number(options.maxBytes)||16*1024*1024);}
  async compile(context={}){const base=this.manager?.();const languages=base?.languages?.()||[];const themes=base?.themes?.()||[];const integrations=[];for(const [id,adapter] of Object.entries(this.integrations))integrations.push(await adapter.probe());const stable={schemaVersion:1,studioVersion:'1.0.2',environment:String(context.environment||process.env.APP_ENV||process.env.NODE_ENV||'development'),runtime:{version:base?.runtime?.version||base?.snapshot?.()?.runtime?.version||null,profile:base?.config?.profile||null,tokenSchema:base?.runtime?.tokenContract?.version||base?.snapshot?.()?.runtime?.tokenSchemaVersion||null},languages:languages.map((entry)=>({name:entry.name||entry.id,aliases:entry.aliases||[],version:entry.version||entry.grammarVersion||null,extensions:entry.extensions||[],mimeTypes:entry.mimeTypes||[],workerSafe:entry.workerSafe!==false})),themes:themes.map((entry)=>({name:entry.name||entry.id,scheme:entry.scheme||null})),definitions:this.registry.all().map(stripClass),integrations:integrations.map((entry)=>({id:entry.id,available:entry.available,ok:entry.ok,binding:entry.binding||null}))};const buildId=sha256(stableStringify(stable));const manifest={...stable,buildId};const bytes=Buffer.byteLength(stableStringify(manifest));if(bytes>this.maxBytes)throw new RangeError(`Highlighter manifest exceeds ${this.maxBytes} bytes.`);return Object.freeze({...manifest,bytes});}
}
export class CodeHighlighterManifestValidator {
  constructor(options={}){this.maxBytes=Math.max(1,Number(options.maxBytes)||16*1024*1024);}
  validate(manifest){const issues=[];if(!manifest||typeof manifest!=='object')return {ok:false,issues:[{code:'HIGHLIGHTER_MANIFEST_INVALID',severity:'error'}]};if(manifest.schemaVersion!==1)issues.push({code:'HIGHLIGHTER_MANIFEST_SCHEMA',severity:'error'});const copy={...manifest};delete copy.buildId;delete copy.bytes;if(manifest.buildId!==sha256(stableStringify(copy)))issues.push({code:'HIGHLIGHTER_MANIFEST_HASH',severity:'error'});if(Buffer.byteLength(stableStringify(manifest))>this.maxBytes)issues.push({code:'HIGHLIGHTER_MANIFEST_BYTES',severity:'error'});if(/"source"\s*:/i.test(stableStringify(manifest)))issues.push({code:'HIGHLIGHTER_MANIFEST_SOURCE_LEAK',severity:'error'});return {ok:!issues.some((issue)=>issue.severity==='error'),issues};}
}
export class CodeHighlighterManifestManager {
  constructor(options={}){this.root=path.resolve(options.root||process.cwd());this.path=within(this.root,options.path||'storage/framework/code-highlighter/manifests/code-highlighter-studio.json');this.compiler=options.compiler;this.validator=options.validator||new CodeHighlighterManifestValidator(options);}
  build(context={}){return this.compiler.compile(context);}
  async write(manifest){const result=this.validator.validate(manifest);if(!result.ok){const error=new Error('Highlighter manifest validation failed.');error.issues=result.issues;throw error;}await atomicWrite(this.path,`${stableStringify(manifest,2)}\n`,0o600);return {ok:true,path:this.path,buildId:manifest.buildId,bytes:manifest.bytes};}
  async load(){try{return JSON.parse(await fs.readFile(this.path,'utf8'));}catch(error){if(error?.code==='ENOENT')return null;throw error;}}
  async verify({required=false,compareCurrent=false}={}){const stored=await this.load();if(!stored)return {ok:!required,missing:true,path:this.path,issues:required?[{code:'HIGHLIGHTER_MANIFEST_MISSING',severity:'error',remediation:'Run: node raw highlighter:manifest:build --write'}]:[]};const result=this.validator.validate(stored);if(compareCurrent){const current=await this.build();if(current.buildId!==stored.buildId){result.ok=false;result.issues.push({code:'HIGHLIGHTER_MANIFEST_DRIFT',severity:'error'});}}return {...result,missing:false,path:this.path,manifest:stored,buildId:stored.buildId};}
  async diff(){const stored=await this.load();const current=await this.build();return {ok:Boolean(stored)&&stored.buildId===current.buildId,stored:stored?.buildId||null,current:current.buildId,changed:!stored||stored.buildId!==current.buildId};}
}
