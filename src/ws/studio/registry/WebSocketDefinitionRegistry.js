'use strict';

import path from 'node:path';
import { importFresh, resolveInside, rootOf, walkFiles } from '../support/index.js';

function definitionsFromModule(module) {
  const values=[]; const seen=new Set();
  for (const candidate of [module?.default,...Object.values(module||{})]) {
    if (typeof candidate !== 'function' || typeof candidate.describe !== 'function' || seen.has(candidate)) continue;
    seen.add(candidate); values.push(candidate);
  }
  return values;
}

export class WebSocketDefinitionRegistry {
  constructor(options={}) {
    this.app=options.app||null; this.root=path.resolve(options.root||rootOf(this.app));
    this.paths=[...new Set((options.paths||['app/Websocket','resources/websocket-studio/definitions','resources/websocket-studio/stories','resources/websocket-studio/scenarios']).map((entry)=>resolveInside(this.root,entry,'WebSocket Studio discovery path')))];
    this.maxDefinitions=Math.max(1,Number(options.maxDefinitions)||10000); this.entries=new Map(); this.byId=new Map(); this.revision=0; this.discovered=false; this.frozen=false;
  }
  register(input, options={}) {
    if(this.frozen&&!options.force)throw new Error('WebSocket Studio registry is frozen.');
    const implementation=typeof input?.describe==='function'?input:options.implementation||null; const contract=implementation?implementation.describe():input;
    if(!contract?.kind||!contract?.id)throw new TypeError('WebSocket definition requires kind and id.');
    const key=`${contract.kind}:${contract.id}`;
    if(this.entries.has(key)&&options.replace!==true)throw new Error(`WebSocket definition [${key}] is already registered.`);
    if(!this.entries.has(key)&&this.entries.size>=this.maxDefinitions)throw new RangeError(`WebSocket definitions exceed ${this.maxDefinitions}.`);
    const entry=Object.freeze({...contract,sourceFile:options.sourceFile||null,implementation}); this.entries.set(key,entry);
    const set=this.byId.get(contract.id)||new Set(); set.add(key); this.byId.set(contract.id,set); this.revision++; return entry;
  }
  unregister(kind,id){ const key=`${kind}:${id}`; const entry=this.entries.get(key); if(!entry)return false; this.entries.delete(key); const set=this.byId.get(id); set?.delete(key); if(!set?.size)this.byId.delete(id); this.revision++; return true; }
  get(id,kind=null){ if(kind)return this.entries.get(`${kind}:${id}`)||null; const keys=[...(this.byId.get(String(id))||[])]; return keys.length===1?this.entries.get(keys[0])||null:null; }
  require(id,kind=null){ const value=this.get(id,kind); if(!value)throw new Error(`WebSocket definition [${kind?`${kind}:`:''}${id}] was not found or is ambiguous.`); return value; }
  all(kind=null){ return [...this.entries.values()].filter((entry)=>!kind||entry.kind===kind).sort((a,b)=>`${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`)); }
  kinds(){ return [...new Set(this.all().map((entry)=>entry.kind))].sort(); }
  async discover(options={}) {
    const files=[]; for(const directory of options.paths||this.paths)files.push(...await walkFiles(directory,{extensions:new Set(['.js','.mjs']),maxFiles:this.maxDefinitions*4}));
    const issues=[]; let loaded=0;
    for(const file of files){ try{ const module=await importFresh(file); for(const definition of definitionsFromModule(module)){ this.register(definition,{sourceFile:file,replace:options.replace===true}); loaded++; } }catch(error){ issues.push({code:'WS_DEFINITION_LOAD_FAILED',severity:'error',file,message:error?.message||String(error)}); } }
    this.discovered=true; return {files:files.length,loaded,definitions:this.entries.size,issues};
  }
  freeze(){ this.frozen=true; return this; }
  snapshot(){ return Object.freeze({revision:this.revision,frozen:this.frozen,definitions:this.all().map(({implementation,...entry})=>entry)}); }
}
export default WebSocketDefinitionRegistry;
