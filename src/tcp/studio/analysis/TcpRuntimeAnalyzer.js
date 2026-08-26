'use strict';
import { projectDiagnostic } from '../support/index.js';
export class TcpRuntimeAnalyzer { async analyze(manager){if(!manager)return{available:false};const call=async(name,...args)=>{try{return typeof manager?.[name]==='function'?await manager[name](...args):null;}catch(error){return{error:error?.message||String(error)};}};return projectDiagnostic({available:true,names:await call('names'),health:await call('health'),readiness:await call('readiness'),metrics:await call('metrics'),diagnostics:await call('diagnostics')});} }
export default TcpRuntimeAnalyzer;
