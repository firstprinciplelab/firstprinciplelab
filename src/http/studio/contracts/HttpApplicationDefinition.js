'use strict';
import HttpDefinition from './HttpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class HttpApplicationDefinition extends HttpDefinition {
  static kind = 'application';
  static prefix = '';
  static namePrefix = '';
  static middleware = Object.freeze([]);
  static endpoints = Object.freeze([]);
  static describe() { const base=super.describe(); return deepFreeze({...base,prefix:String(this.prefix||''),namePrefix:String(this.namePrefix||''),middleware:uniqueStrings(this.middleware),endpoints:Object.freeze([...(this.endpoints||[])].map((e)=>typeof e?.manifest==='function'?e.manifest():e))}); }
  static register(router){for(const endpoint of this.endpoints||[]){if(typeof endpoint?.registerServer==='function'&&typeof endpoint?.handler==='function')endpoint.registerServer(router,endpoint.handler);}return router;}
}
export default HttpApplicationDefinition;
