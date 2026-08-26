'use strict';
import { CacheLintReport } from '../validation/CacheLintReport.js';
import { digest } from '../support/index.js';
export class CacheStudioManifestValidator {
  validate(manifest,options={}){
    const r=new CacheLintReport('cache-manifest');
    if(!manifest||typeof manifest!=='object')return r.error('CACHE_MANIFEST_REQUIRED','Cache manifest is required.').toJSON();
    if(manifest.schemaVersion!==1)r.error('CACHE_MANIFEST_SCHEMA_UNSUPPORTED',`Unsupported schema version [${manifest.schemaVersion}].`);
    if(!Array.isArray(manifest.definitions))r.error('CACHE_MANIFEST_DEFINITIONS_REQUIRED','Manifest definitions must be an array.');
    const body={schemaVersion:manifest.schemaVersion,studioVersion:manifest.studioVersion,profile:manifest.profile,definitions:manifest.definitions,analyses:manifest.analyses,runtimeContract:manifest.runtimeContract};
    if(manifest.buildId!==digest(body))r.error('CACHE_MANIFEST_DIGEST_MISMATCH','Manifest buildId does not match its content.');
    for(const [name,value] of Object.entries(manifest.analyses||{})){if(value?.ok===false){const severity=['collisions','security','coherence','dependencies','stampede'].includes(name)?'error':'warning';r[severity]('CACHE_MANIFEST_ANALYSIS_FAILED',`Manifest analysis [${name}] failed.`,value);}}
    if(options.required&&!(manifest.definitions||[]).length)r.warning('CACHE_MANIFEST_EMPTY','Required manifest contains no definitions.');
    return r.toJSON();
  }
}
export default CacheStudioManifestValidator;
