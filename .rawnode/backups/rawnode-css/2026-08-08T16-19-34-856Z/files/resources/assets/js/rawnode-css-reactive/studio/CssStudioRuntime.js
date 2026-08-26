'use strict';
import { styleRegistry } from '../runtime/StyleRegistry.js';
import { styleSchedulerSnapshot } from '../runtime/StyleScheduler.js';
export class CssStudioRuntime {
  constructor(options={}){this.tokens=options.tokens||null;this.started=false;this.events=[];this.maxEvents=Math.max(10,Number(options.maxEvents||200));this.listeners=[];}
  start(){if(this.started||typeof document==='undefined')return this;this.started=true;for(const name of ['rawnode:css:theme','rawnode:css:style','rawnode:css:dispose']){const handler=(event)=>{this.events.push({name,at:Date.now(),detail:event.detail||null});if(this.events.length>this.maxEvents)this.events.splice(0,this.events.length-this.maxEvents);};document.addEventListener(name,handler);this.listeners.push([name,handler]);}return this;}
  stop(){for(const [name,handler] of this.listeners)document.removeEventListener(name,handler);this.listeners=[];this.started=false;return this;}
  snapshot(){return Object.freeze({started:this.started,registry:styleRegistry.snapshot(),scheduler:styleSchedulerSnapshot(),tokens:this.tokens?.snapshot?.()||null,events:[...this.events]});}
}
export default CssStudioRuntime;
