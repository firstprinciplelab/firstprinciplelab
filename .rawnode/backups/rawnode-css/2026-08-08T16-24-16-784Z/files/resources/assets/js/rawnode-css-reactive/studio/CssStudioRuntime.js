'use strict';
import { styleRegistry } from '../runtime/StyleRegistry.js';
export class CssStudioRuntime {
  constructor(options={}){this.registry=options.registry||styleRegistry;this.events=[];this.historyLimit=Math.max(10,Number(options.historyLimit||200));this.started=false;this.listeners=[];}
  start(){if(this.started||typeof document==='undefined')return this;this.started=true;for(const name of ['rawnode:css:theme','css:hot:update','rawnode:view:companion:mounted','sdspa:navigation:ready']){const handler=(event)=>{this.events.push({name,at:Date.now(),detail:summarize(event.detail)});if(this.events.length>this.historyLimit)this.events.splice(0,this.events.length-this.historyLimit);};document.addEventListener(name,handler);this.listeners.push([name,handler]);}return this;}
  stop(){for(const [name,handler]of this.listeners)document.removeEventListener(name,handler);this.listeners=[];this.started=false;return this;}
  snapshot(){return Object.freeze({started:this.started,registry:this.registry.snapshot(),events:Object.freeze([...this.events])});}
}
function summarize(value){if(!value||typeof value!=='object')return value;return{id:value.id||null,theme:value.theme||null,hash:value.hash||null,file:value.file||null};}
export default CssStudioRuntime;
