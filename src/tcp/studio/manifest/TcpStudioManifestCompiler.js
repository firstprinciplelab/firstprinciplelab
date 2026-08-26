'use strict';
import { deepFreeze, projectDiagnostic, sha256, stableStringify } from '../support/index.js';
export class TcpStudioManifestCompiler {
  constructor(options={}){this.registry=options.registry;this.contractCompiler=options.contractCompiler;this.clientCompiler=options.clientCompiler;this.graphCompiler=options.graphCompiler;this.sourceDiscovery=options.sourceDiscovery;this.analyzers=options.analyzers||[];this.maxBytes=Math.max(1024,Number(options.maxBytes)||16*1024*1024);}
  async compile(context={}){
    const contracts=this.contractCompiler.compile();
    const client=this.clientCompiler.compile();
    const graph=this.graphCompiler.compile();
    const sources=await this.sourceDiscovery.discover();
    const analyses=[];const issues=[...sources.issues];
    for(const analyzer of this.analyzers){try{const result=await analyzer.analyze(this.registry,{...context,contracts,client,graph,sources});analyses.push({id:analyzer.constructor?.name||'Analyzer',result:projectDiagnostic(result)});issues.push(...(result?.issues||[]));}catch(error){issues.push({code:'TCP_MANIFEST_ANALYZER_FAILED',severity:'error',analyzer:analyzer.constructor?.name||'Analyzer',message:error?.message||String(error)});}}
    const stable={schemaVersion:1,studioVersion:'1.0.0',protocol:'tcp',environment:String(context.environment||process.env.APP_ENV||process.env.NODE_ENV||'development'),profile:String(context.profile||'enterprise'),contracts:stripBytes(contracts),client:stripBytes(client),graph,sources:sources.sources,analyses,issues:projectDiagnostic(issues)};
    const buildId=sha256(stableStringify(stable));const manifest={...stable,buildId};const bytes=Buffer.byteLength(stableStringify(manifest));if(bytes>this.maxBytes)throw new RangeError(`TCP Studio manifest exceeds ${this.maxBytes} bytes.`);return deepFreeze({...manifest,bytes});
  }
}
function stripBytes(value){const output={...value};delete output.bytes;return output;}
export default TcpStudioManifestCompiler;
