'use strict';
import { styleRegistry } from '../runtime/StyleRegistry.js';
import { BrowserCascadeTracer } from './BrowserCascadeTracer.js';
import { CssElementPicker } from './CssElementPicker.js';
import { CssCoverageProfiler } from '../coverage/CssCoverageProfiler.js';
import { CssRuntimeProfiler } from '../profiling/CssRuntimeProfiler.js';
import { DesignSystemWorkbench } from '../design/DesignSystemWorkbench.js';
import { TransitionCoordinator } from '../transitions/TransitionCoordinator.js';

export class CssStudioRuntime {
  constructor(options={}){this.registry=options.registry||styleRegistry;this.events=[];this.historyLimit=Math.max(10,Number(options.historyLimit||500));this.started=false;this.listeners=[];this.selected=null;this.trace=null;this.coverage=null;this.tracer=options.tracer||new BrowserCascadeTracer(options.cascade);this.coverageProfiler=options.coverageProfiler||new CssCoverageProfiler(options.coverage);this.profiler=options.profiler||new CssRuntimeProfiler(options.profiling);this.workbench=options.workbench||new DesignSystemWorkbench(options.designSystem);this.transitions=options.transitions||new TransitionCoordinator(options.transitionOptions);this.picker=null;this.autoTransitions=options.autoTransitions===true||globalThis.__RAWNODE_CSS_CONFIG__?.transitions?.enabled===true;}
  start(){if(this.started||typeof document==='undefined')return this;this.started=true;this.profiler.start();if(this.autoTransitions)this.transitions.start();for(const name of ['rawnode:css:theme','css:hot:update','rawnode:view:companion:mounted','sdspa:navigation:ready','raw:updated']){const handler=(event)=>{this.events.push({name,at:Date.now(),detail:summarize(event.detail)});if(this.events.length>this.historyLimit)this.events.splice(0,this.events.length-this.historyLimit);};document.addEventListener(name,handler);this.listeners.push([name,handler]);}return this;}
  pick(options={}){if(typeof document==='undefined')return null;this.picker?.stop?.();this.picker=new CssElementPicker({document,onPick:(element)=>{this.select(element,options.property||'color');options.onPick?.(element,this.trace);}}).start();return this.picker;}
  select(element,property='color'){this.selected=element||null;this.trace=element?this.tracer.trace(element,property):null;if(element)this.profiler.measureComputedStyle(element,[property]);return this.trace;}
  traceProperty(property){if(!this.selected)return null;this.trace=this.tracer.trace(this.selected,property);return this.trace;}
  async scanCoverage(options={}){this.coverage=await this.coverageProfiler.scan(options);return this.coverage;}
  async startCoverage(options={}){return await this.coverageProfiler.startSession(options);}
  stopCoverage(){this.coverage=this.coverageProfiler.stopSession();return this.coverage;}
  exportCoverage(){return JSON.stringify(this.coverage||this.coverageProfiler.stopSession?.()||{summary:{rules:0},sheets:[]},null,2);}
  exportProfile(){return JSON.stringify(this.profiler.snapshot(),null,2);}
  snapshot(){return Object.freeze({started:this.started,registry:this.registry.snapshot(),events:Object.freeze([...this.events]),selected:this.trace?.element||null,trace:this.trace,coverage:this.coverage,profiling:this.profiler.snapshot(),designSystem:this.workbench.snapshot(),transitions:this.transitions.snapshot()});}
  stop(){this.picker?.stop?.();this.picker=null;this.coverageProfiler.stopSession?.();this.profiler.stop();this.transitions.stop();for(const[name,handler]of this.listeners)document.removeEventListener(name,handler);this.listeners=[];this.started=false;return this;}
}
function summarize(value){if(!value||typeof value!=='object')return value;return{id:value.id||value.page?.id||null,theme:value.theme||null,hash:value.hash||null,file:value.file||null,navigationId:value.navigationId||value.navigation?.id||null};}
export default CssStudioRuntime;
