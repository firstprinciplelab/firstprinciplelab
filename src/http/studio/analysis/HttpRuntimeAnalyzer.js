'use strict';
import { inspectBinding, projectDiagnostic } from '../support/index.js';
export class HttpRuntimeAnalyzer { constructor(options={}){this.app=options.app||null;} analyze(context={}){return{ok:true,listenerOwned:false,transportOwned:false,bindings:['http.server.manager','http.server.runtime','http.handler','router','Kernel'].map((name)=>inspectBinding(this.app,name)),settings:projectDiagnostic(context.runtimeSettings||{},context.diagnosticLimits||{})};} }
export default HttpRuntimeAnalyzer;
