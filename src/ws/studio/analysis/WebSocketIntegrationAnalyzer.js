'use strict';
import { inspectBinding, projectDiagnostic, resolveService } from '../support/index.js';
const DEFINITIONS={routes:['routes.ws','router.ws'],events:['events','event.dispatcher'],redis:['redis','redis.default'],cache:['cache','cache.repository'],security:['security','gate'],live:['live','live.runtime'],sdspa:['sdspa','sdspa.manager'],reactive:['reactive'],editor:['editor','editor.manager'],view:['view']};
export class WebSocketIntegrationAnalyzer { constructor(app,runtime=null){this.app=app;this.runtime=runtime;}
 probe(name){if(name==='runtime')return{integration:'runtime',available:Boolean(this.runtime),snapshot:projectDiagnostic({state:this.runtime?.state,health:safeCall(this.runtime,'health'),engineCreated:Boolean(this.runtime?.peekEngine?.())})};const bindings=DEFINITIONS[name]||[];for(const binding of bindings){const info=inspectBinding(this.app,binding);if(!info.bound)continue;let snapshot=null;if(!['redis','live','editor','view'].includes(name)){const value=resolveService(this.app,binding,null,{passive:true});snapshot=projectDiagnostic(safeCall(value,'health')||safeCall(value,'snapshot')||null);}return{integration:name,available:true,binding,owner:info.owner,snapshot};}return{integration:name,available:false,bindings};}
 all(){return Object.fromEntries(['runtime',...Object.keys(DEFINITIONS)].map((name)=>[name,this.probe(name)]));}}
function safeCall(target,method){try{return target?.[method]?.();}catch(error){return{error:error?.message||String(error)};}}
export default WebSocketIntegrationAnalyzer;
