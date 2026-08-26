'use strict';
import { CACHE_STUDIO_SCHEMA_VERSION, CACHE_STUDIO_VERSION, digest, stableValue } from '../support/index.js';
import { CacheDefinitionCompiler } from './CacheDefinitionCompiler.js';
import { CacheWarmerCompiler } from './CacheWarmerCompiler.js';
import { CacheObserverCompiler } from './CacheObserverCompiler.js';
import { CacheIntegrationCompiler } from './CacheIntegrationCompiler.js';
import { CacheDependencyGraph } from '../analysis/CacheDependencyGraph.js';
import { CacheCardinalityAnalyzer } from '../analysis/CacheCardinalityAnalyzer.js';
import { CacheCoherenceAnalyzer } from '../analysis/CacheCoherenceAnalyzer.js';
import { CacheKeyCollisionAnalyzer } from '../analysis/CacheKeyCollisionAnalyzer.js';
import { CacheOwnershipAnalyzer } from '../analysis/CacheOwnershipAnalyzer.js';
import { CacheSecurityScanner } from '../analysis/CacheSecurityScanner.js';
import { CacheStampedeAnalyzer } from '../analysis/CacheStampedeAnalyzer.js';
import { CacheTopologyAnalyzer } from '../analysis/CacheTopologyAnalyzer.js';
import { CacheInvalidationGraph } from '../invalidation/CacheInvalidationGraph.js';
import { CacheKeyManifest } from '../keys/CacheKeyManifest.js';
export class CacheManifestCompiler {
  constructor(options={}){
    this.compilers={cache:new CacheDefinitionCompiler(),warmer:new CacheWarmerCompiler(),observer:new CacheObserverCompiler(),integration:new CacheIntegrationCompiler(),...(options.compilers||{})};
    this.analysis={dependencies:new CacheDependencyGraph(),cardinality:new CacheCardinalityAnalyzer(),coherence:new CacheCoherenceAnalyzer(),collisions:new CacheKeyCollisionAnalyzer(),ownership:new CacheOwnershipAnalyzer(),security:new CacheSecurityScanner(),stampede:new CacheStampedeAnalyzer(),topology:new CacheTopologyAnalyzer(),invalidation:new CacheInvalidationGraph(),keys:new CacheKeyManifest(),...(options.analysis||{})};
  }
  compile(records=[],options={}){
    const compiled=records.map((record)=>{const compiler=this.compilers[record.kind];const value=compiler?compiler.compile(record):stableValue(record.definition);return Object.freeze({...value,kind:record.kind,id:record.id,source:record.source,sourceSha256:record.sourceSha256});}).sort((a,b)=>`${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));
    const cacheRecords=records.filter((r)=>r.kind==='cache');
    const analyses={dependencies:this.analysis.dependencies.analyze(cacheRecords),cardinality:this.analysis.cardinality.analyze(cacheRecords,options),coherence:this.analysis.coherence.analyze(cacheRecords,options.runtime||{}),collisions:this.analysis.collisions.analyze(cacheRecords),ownership:this.analysis.ownership.analyze(records),security:this.analysis.security.analyze(records,options.runtime||{}),stampede:this.analysis.stampede.analyze(cacheRecords),topology:this.analysis.topology.analyze(cacheRecords,options.runtime||{}),invalidation:this.analysis.invalidation.build(records),keys:this.analysis.keys.build(cacheRecords)};
    const body={schemaVersion:CACHE_STUDIO_SCHEMA_VERSION,studioVersion:CACHE_STUDIO_VERSION,profile:options.profile||'enterprise',definitions:compiled,analyses:stableValue(analyses),runtimeContract:stableValue(options.runtimeContract||{})};
    const buildId=digest(body);
    return Object.freeze({...body,buildId,generatedAt:new Date().toISOString()});
  }
}
export default CacheManifestCompiler;
