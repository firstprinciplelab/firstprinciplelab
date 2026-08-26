'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpIntegrationAnalyzer { constructor(options={}){this.app=options.app||null;} analyze(){const names=['router','Kernel','http.settings','http.server.manager','axios.manager','events','cache','security','view','sdspa.manager','live.runtime','ws.manager','unified'];return{ok:true,bindings:names.map((name)=>inspectBinding(this.app,name))};} }
export default HttpIntegrationAnalyzer;
