'use strict';
import { CacheStudioManager, createCacheStudio } from './CacheStudioManager.js';
import { createCacheStudioCommands } from './console/CacheStudioCommands.js';
import { bindService, registerNamespace, tagService } from './support/index.js';
const INSTALLED=Symbol.for('rawnode.cache.studio.installed.v1');
export function installCacheStudio(app,options={}){
  if(!app)return null;if(app[INSTALLED])return app[INSTALLED];
  const manager=options.manager||createCacheStudio({app,provider:options.provider,config:options.config});
  bindService(app,'cache.studio',manager);bindService(app,'cache.studio.manager',manager);bindService(app,'cache.studio.registry',manager.registry);bindService(app,'cache.studio.stories',manager.stories);bindService(app,'cache.studio.presets',manager.presets);bindService(app,'cache.studio.manifest',manager.manifest);bindService(app,'cache.studio.generator',manager.generator);bindService(app,'cache.studio.preview',manager.preview);bindService(app,'cache.studio.diagnostics',Object.freeze({doctor:(options={})=>manager.doctor(options),health:()=>manager.health(),metrics:()=>manager.metrics(),topology:()=>manager.topology()}));
  const commands=createCacheStudioCommands({manager});
  for(const command of commands){const binding=`command.cache-studio.${command.name.replace(/[^a-zA-Z0-9_.:-]/g,'_').replaceAll(':','.')}`;bindService(app,binding,command);tagService(app,binding,'console.command','cache.command','cache.studio.command');}
  registerNamespace(app,'cache',{title:'RawNode Cache',description:'Cache engines, stores, definitions, manifests, invalidation, coherence, Redis L2, and Cache Studio.',provider:'CacheServiceProvider',capabilities:['cache','redis','events','mongo','view'],priority:20});
  defineHelper(app,'cacheStudio',()=>manager);defineHelper(app,'cacheDefinition',async(id)=>{const record=await manager.record(id,'cache');return record.target;});defineHelper(app,'cacheManifest',()=>manager.manifest);
  try{Object.defineProperty(app,INSTALLED,{configurable:false,enumerable:false,writable:false,value:manager});}catch{app[INSTALLED]=manager;}
  return manager;
}
function defineHelper(app,name,value){if(typeof app?.[name]==='function')return false;try{Object.defineProperty(app,name,{configurable:true,enumerable:false,writable:true,value});return true;}catch{return false;}}
export { CacheStudioManager, createCacheStudio } from './CacheStudioManager.js';
export * from './contracts/CacheDefinition.js';export * from './contracts/CacheStoreDefinition.js';export * from './contracts/CacheVariableContract.js';export * from './contracts/CacheKeyDefinition.js';export * from './contracts/CacheWarmerDefinition.js';export * from './contracts/CacheObserverDefinition.js';export * from './contracts/CachePolicyDefinition.js';export * from './contracts/CacheIntegrationDefinition.js';export * from './contracts/CacheStoryDefinition.js';
export * from './registry/CacheDefinitionRegistry.js';export * from './registry/CacheWarmerRegistry.js';export * from './registry/CacheStoryLoader.js';
export * from './compiler/CacheDefinitionCompiler.js';export * from './compiler/CacheIntegrationCompiler.js';export * from './compiler/CacheObserverCompiler.js';export * from './compiler/CacheWarmerCompiler.js';export * from './compiler/CacheManifestCompiler.js';export * from './compiler/CacheKeyCompiler.js';export * from './compiler/CacheVariableCompiler.js';
export * from './manifest/CacheStudioManifestManager.js';export * from './manifest/CacheStudioManifestValidator.js';
export * from './generation/CacheGenerator.js';export * from './generation/CachePresetRegistry.js';
export * from './preview/CachePreviewManager.js';export * from './preview/CacheStudioServer.js';
export * from './testing/CacheScenario.js';export * from './testing/CacheScenarioRunner.js';export * from './testing/CacheSnapshotManager.js';
export * from './analysis/CacheDependencyGraph.js';export * from './analysis/CacheCardinalityAnalyzer.js';export * from './analysis/CacheCoherenceAnalyzer.js';export * from './analysis/CacheEffectivenessAnalyzer.js';export * from './analysis/CacheKeyCollisionAnalyzer.js';export * from './analysis/CacheOwnershipAnalyzer.js';export * from './analysis/CacheSecurityScanner.js';export * from './analysis/CacheStampedeAnalyzer.js';export * from './analysis/CacheTopologyAnalyzer.js';
export * from './invalidation/CacheInvalidationGraph.js';export * from './invalidation/CacheInvalidationPlanner.js';export * from './invalidation/CacheInvalidationReconciler.js';export * from './invalidation/CacheObserverRegistry.js';
export * from './keys/CacheKeyInspector.js';export * from './keys/CacheKeyManifest.js';export * from './keys/CacheKeyPolicy.js';
export * from './operations/CacheCommandGuard.js';export * from './operations/CacheDefinitionOperations.js';export * from './operations/CacheWarmerOperations.js';export * from './operations/CacheRedisOperations.js';export * from './operations/CacheCoherenceOperations.js';
export * from './events/CacheStudioEventBridge.js';export * from './events/CacheStudioEventEnvelope.js';export * from './validation/CacheDefinitionValidator.js';export * from './validation/CacheIntegrationValidator.js';export * from './validation/CacheObserverValidator.js';export * from './validation/CachePolicyValidator.js';export * from './validation/CacheVariableValidator.js';export * from './validation/CacheWarmerValidator.js';export * from './validation/CacheLintReport.js';export * from './console/index.js';export * from './support/index.js';export * from './errors/CacheStudioError.js';
export default CacheStudioManager;
