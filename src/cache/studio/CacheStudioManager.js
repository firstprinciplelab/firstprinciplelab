'use strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { clone, redact, resolveService, rootOf } from './support/index.js';
import defaultConfig from '../../../config/cache-studio.js';
import { CacheDefinitionRegistry } from './registry/CacheDefinitionRegistry.js';
import { CacheWarmerRegistry } from './registry/CacheWarmerRegistry.js';
import { CacheStoryLoader } from './registry/CacheStoryLoader.js';
import { CacheManifestCompiler } from './compiler/CacheManifestCompiler.js';
import { CacheStudioManifestManager } from './manifest/CacheStudioManifestManager.js';
import { CacheDefinitionValidator } from './validation/CacheDefinitionValidator.js';
import { CacheWarmerValidator } from './validation/CacheWarmerValidator.js';
import { CacheObserverValidator } from './validation/CacheObserverValidator.js';
import { CachePolicyValidator } from './validation/CachePolicyValidator.js';
import { CacheIntegrationValidator } from './validation/CacheIntegrationValidator.js';
import { CacheLintReport } from './validation/CacheLintReport.js';
import { CacheGenerator } from './generation/CacheGenerator.js';
import { CachePresetRegistry } from './generation/CachePresetRegistry.js';
import { CachePreviewManager } from './preview/CachePreviewManager.js';
import { CacheStudioServer } from './preview/CacheStudioServer.js';
import { CacheScenarioRunner } from './testing/CacheScenarioRunner.js';
import { CacheSnapshotManager } from './testing/CacheSnapshotManager.js';
import { CacheKeyInspector } from './keys/CacheKeyInspector.js';
import { CacheInvalidationGraph } from './invalidation/CacheInvalidationGraph.js';
import { CacheInvalidationPlanner } from './invalidation/CacheInvalidationPlanner.js';
import { CacheInvalidationReconciler } from './invalidation/CacheInvalidationReconciler.js';
import { CacheWarmerOperations } from './operations/CacheWarmerOperations.js';
import { CacheRedisOperations } from './operations/CacheRedisOperations.js';
import { CacheCoherenceOperations } from './operations/CacheCoherenceOperations.js';
import { CacheDefinitionOperations } from './operations/CacheDefinitionOperations.js';
import { CacheCommandGuard } from './operations/CacheCommandGuard.js';
import { CacheEffectivenessAnalyzer } from './analysis/CacheEffectivenessAnalyzer.js';
export class CacheStudioManager {
  constructor(options={}){
    this.app=options.app||null;this.provider=options.provider||null;this.root=rootOf(this.app,options.root);this.config=normalizeConfig(readConfig(this.app),options.config||{});this.registry=options.registry||new CacheDefinitionRegistry({app:this.app,root:this.root,paths:this.config.paths.definitions,maxDefinitions:this.config.limits.definitions});this.warmers=options.warmers||new CacheWarmerRegistry();this.stories=options.stories||new CacheStoryLoader({app:this.app,root:this.root,paths:this.config.paths.stories,maxStories:this.config.limits.stories});this.compiler=options.compiler||new CacheManifestCompiler();this.manifest=options.manifest||new CacheStudioManifestManager({app:this.app,root:this.root,path:this.config.manifest.path,registry:this.registry,compiler:this.compiler,profile:this.config.profile,runtime:()=>this.runtimeTopology()});this.validators={cache:new CacheDefinitionValidator({config:this.config}),warmer:new CacheWarmerValidator(),observer:new CacheObserverValidator(),policy:new CachePolicyValidator(),integration:new CacheIntegrationValidator()};this.presets=options.presets||new CachePresetRegistry();this.generator=options.generator||new CacheGenerator({app:this.app,root:this.root,presets:this.presets});this.preview=options.preview||new CachePreviewManager({app:this.app,root:this.root,path:this.config.storage.previews,registry:this.registry,stories:this.stories});this.scenarios=new CacheScenarioRunner({stories:this.stories});this.snapshots=new CacheSnapshotManager({app:this.app,root:this.root,path:this.config.storage.snapshots});this.keys=new CacheKeyInspector();this.invalidationGraph=new CacheInvalidationGraph();this.invalidationPlanner=new CacheInvalidationPlanner();this.invalidationReconciler=new CacheInvalidationReconciler({app:this.app});this.guard=new CacheCommandGuard({allowMutations:this.config.safety.cliMutations,requireReason:this.config.safety.requireReason,allowedOperations:this.config.safety.allowedOperations});this.warmerOps=new CacheWarmerOperations({manager:this,app:this.app,registry:this.registry,definitions:this.registry,maxItems:this.config.limits.warmItems||100000,maxConcurrency:this.config.limits.warmConcurrency||32});this.redisOps=new CacheRedisOperations({app:this.app});this.coherenceOps=new CacheCoherenceOperations({app:this.app});this.definitionOps=new CacheDefinitionOperations({manager:this,app:this.app,registry:this.registry,guard:this.guard});this.definitionOperations=this.definitionOps;this.effectivenessAnalyzer=new CacheEffectivenessAnalyzer();this.startedAt=Date.now();this.counters={discoveries:0,validations:0,manifests:0,generations:0,previews:0,errors:0};this._server=null;
  }
  cacheManager(){return resolveService(this.app,['cache.manager'],null);}
  async discover(options={}){const records=await this.registry.discover(options);this.counters.discoveries++;for(const record of records.filter((r)=>r.kind==='warmer')){try{this.warmers.register(record.id,record.target);}catch{}}return records;}
  async list(kind=null,options={}){await this.discover(options);return Object.freeze(this.registry.list(kind).map((r)=>r.definition));}
  async record(id,kind=null,options={}){await this.discover(options);return this.registry.require(id,kind);}
  async require(id,kind=null,options={}){return this.record(id,kind,options);}
  async show(kind,id,options={}){return (await this.record(id,kind,options)).definition;}
  async validate(id=null,options={}){
    await this.discover({refresh:options.refresh});
    this.counters.validations++;
    const records=options.all||!id?this.registry.list():[this.registry.require(id,options.kind||null)];
    const knownCaches=new Set(this.registry.list('cache').map((record)=>record.id));
    const results=records.map((record)=>{
      const validator=this.validators[record.kind];
      const result=!validator?{ok:true,issues:[]}:record.kind==='cache'?validator.validate(record,options):validator.validate(record.definition,knownCaches,options);
      return {key:record.key,...result};
    });
    return Object.freeze({ok:results.every((r)=>r.ok),results:Object.freeze(results)});
  }
  async lint(options={}){await this.discover({refresh:options.refresh});const report=new CacheLintReport('cache-studio');const knownCaches=new Set(this.registry.list('cache').map((record)=>record.id));for(const record of this.registry.list()){const validator=this.validators[record.kind];const result=!validator?{issues:[]}:record.kind==='cache'?validator.validate(record,{...options,strict:true}):validator.validate(record.definition,knownCaches,{...options,strict:true});report.merge(result);}const manifest=this.compiler.compile(this.registry.list(),{profile:this.config.profile,runtime:await this.runtimeTopology()});for(const [name,value] of Object.entries(manifest.analyses||{}))if(value?.ok===false)report.error('CACHE_ANALYSIS_FAILED',`Cache analysis [${name}] failed.`,value);return Object.freeze({...report.toJSON(),analyses:manifest.analyses});}
  async buildManifest(options={}){this.counters.manifests++;return this.manifest.build({...options,profile:this.config.profile});}
  async writeManifest(options={}){return this.manifest.write({manifest:await this.buildManifest(options)});}
  async verifyManifest(options={}){return this.manifest.verify({required:options.required??this.config.manifest.required});}
  async generate(kind,name,options={}){this.counters.generations++;if(!this.generator.generation)this.generator.generation=resolveService(this.app,['console.generation'],null);return this.generator.generate(kind,name,options);}
  async previewDefinition(subject,story='default',options={}){this.counters.previews++;return this.preview.preview(subject,story,options);}
  async keyExplain(id,variables={}){return this.keys.inspect(await this.record(id,'cache'),variables);}
  async invalidation(){await this.discover();return this.invalidationGraph.build(this.registry.list());}
  async invalidationPlan(event,payload={}){return this.invalidationPlanner.plan(event,payload,await this.invalidation());}
  async topology(){await this.discover();const manifest=this.compiler.compile(this.registry.list(),{profile:this.config.profile,runtime:await this.runtimeTopology()});return manifest.analyses.topology;}
  async runtimeTopology(){
    const manager=this.cacheManager();
    const safe=this.provider?.safeSettings?.()||manager?.safeConfiguration?.()||{};
    const providerConfig=this.provider?.settings?.cacheConfig||{};
    const configured=manager?.configuredStores?.()||safe.configuredStores||Object.keys(providerConfig.stores||{});
    const instantiated=new Set(manager?.instantiatedStores?.()||[]);
    const stores={};
    for(const name of configured){
      let engine=null;
      try{if(instantiated.has(name))engine=manager?.store?.(name);}catch{}
      const storeConfig=providerConfig.stores?.[name]||{};
      const encryptionEnabled=Boolean(engine?.encryption?.enabled??storeConfig.encryption?.enabled??storeConfig.encryption);
      stores[name]={configured:true,instantiated:instantiated.has(name),redis:Boolean(engine?.useRedis??storeConfig.redis?.enabled??storeConfig.redis??storeConfig.useRedis),encryption:Object.freeze({enabled:encryptionEnabled}),encryptionEnabled,consistency:storeConfig.consistency||null,durability:storeConfig.durability||null,profile:storeConfig.profile||providerConfig.profile||null};
    }
    return Object.freeze({available:Boolean(manager),redis:safe.redis||providerConfig.redis||{},invalidation:safe.invalidation||providerConfig.invalidation||{},stores:Object.freeze(stores),manager:redact(manager?.health?.()||null)});
  }
  async effectiveness(store=null){const manager=this.cacheManager();const stats=manager?.stats?.()||{};const value=store?stats[store]||{}:Object.values(stats).reduce((out,item)=>{for(const [k,v] of Object.entries(item||{}))if(Number.isFinite(Number(v)))out[k]=(out[k]||0)+Number(v);return out;},{});return this.effectivenessAnalyzer.analyze(value);}
  metrics(){return Object.freeze({uptimeMs:Date.now()-this.startedAt,definitions:this.registry.size(),stories:this.stories.records?.size||0,warmers:this.warmers.size(),...this.counters});}
  configSnapshot(){return redact(this.config);}
  async health(){const manifest=this.config.manifest.required?await this.verifyManifest({required:true}).catch((e)=>({ok:false,error:e.message})):{ok:true,required:false};const provider=this.provider?.snapshot?.()||null;return Object.freeze({ok:this.config.enabled&&manifest.ok!==false,enabled:this.config.enabled,profile:this.config.profile,manifest,registry:this.registry.snapshot(),provider:redact(provider)});}
  async doctor(options={}){try{await this.discover({refresh:options.refresh});const validation=await this.validate(null,{all:true,strict:true});const lint=await this.lint();const manifest=options.requireManifest?await this.verifyManifest({required:true}):await this.manifest.verify({required:false});return Object.freeze({ok:validation.ok&&lint.ok&&manifest.ok!==false,health:await this.health(),validation,lint,manifest,topology:await this.runtimeTopology(),config:this.configSnapshot()});}catch(error){this.counters.errors++;return Object.freeze({ok:false,error:{name:error.name,code:error.code||null,message:error.message}});}}
  assertMutation(operation,options={}){return this.guard.assert(operation,options);}
  async clear(options={}){this.assertMutation('studio:clear',options);await Promise.all([this.config.storage.previews,this.config.storage.snapshots,this.config.storage.reports].map((relative)=>rm(path.resolve(this.root,relative),{recursive:true,force:true})));return Object.freeze({ok:true,cleared:[this.config.storage.previews,this.config.storage.snapshots,this.config.storage.reports]});}
  studio(options={}){if(!this._server)this._server=new CacheStudioServer({manager:this,host:options.host||this.config.studio.host,port:options.port??this.config.studio.port,token:options.token,readOnly:this.config.studio.readOnly,allowRemote:options.allowRemote??this.config.studio.allowRemote});return this._server;}
  async close(){await this._server?.close?.();this._server=null;}
}
function readConfig(app){const config=resolveService(app,['config'],null);try{return config?.get?.('cache-studio')||config?.get?.('cacheStudio')||{};}catch{return {};}}
function normalizeConfig(base,overrides){return deepMerge(defaultConfig,deepMerge(base,overrides));}
function deepMerge(base,overlay){const output=clone(base||{});for(const [key,value] of Object.entries(overlay||{}))output[key]=value&&typeof value==='object'&&!Array.isArray(value)&&output[key]&&typeof output[key]==='object'?deepMerge(output[key],value):value;return output;}
export function createCacheStudio(options={}){return new CacheStudioManager(options);}export default CacheStudioManager;
