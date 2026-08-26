'use strict';

import path from 'node:path';
import { importFresh, resolveInside, rootOf, walkFiles } from '../support/index.js';

function exportedDefinition(module) {
  return [module?.default, ...Object.values(module || {})].find((value) => typeof value === 'function' && typeof value.describe === 'function') || null;
}

export class ConfigDefinitionRegistry {
  constructor(options = {}) {
    this.app=options.app||null;
    this.root=path.resolve(options.root||rootOf(this.app));
    this.paths=(options.paths||['app/Config/Definitions','app/Config/Schemas','app/Config/Policies','app/Config/Observers','app/Config/Patches','app/Config/Presets','resources/config/stories']).map((entry)=>resolveInside(this.root,entry,'Definition path'));
    this.maxDefinitions=Math.max(1,Number(options.maxDefinitions)||4096);
    this.definitions=new Map(); this.discovered=false; this.revision=0;
  }
  register(input,{replace=false}={}) {
    const contract=typeof input?.describe==='function'?input.describe():input;
    if(!contract?.id) throw new TypeError('Config definition requires an id.');
    const key=`${contract.kind||'definition'}:${contract.id}`;
    if(this.definitions.has(key)&&!replace) throw new Error(`Config definition [${key}] is already registered.`);
    if(!this.definitions.has(key)&&this.definitions.size>=this.maxDefinitions) throw new RangeError(`Config definitions exceed ${this.maxDefinitions}.`);
    this.definitions.set(key,contract); this.revision+=1; return contract;
  }
  get(id,kind=null){const raw=String(id||'');if(kind)return this.definitions.get(`${kind}:${raw}`)||null;const matches=[...this.definitions.values()].filter((entry)=>entry.id===raw);return matches.length===1?matches[0]:null;}
  require(id,kind=null){const value=this.get(id,kind);if(!value)throw new Error(`Config definition [${kind?`${kind}:`:''}${id}] was not found or is ambiguous.`);return value;}
  all(kind=null){const values=[...this.definitions.values()];return(kind?values.filter((entry)=>entry.kind===kind):values).sort((a,b)=>`${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));}
  modules(){return this.all('module');}
  async discover(){if(this.discovered)return{files:0,definitions:this.definitions.size,issues:[]};const files=[];for(const directory of this.paths)files.push(...await walkFiles(directory,{extensions:new Set(['.js','.mjs']),maxFiles:this.maxDefinitions*4}));const issues=[];for(const file of files){try{const module=await importFresh(file);const definition=exportedDefinition(module);if(!definition)continue;this.register(definition);}catch(error){issues.push({code:'CONFIG_DEFINITION_LOAD_FAILED',severity:'error',file:path.relative(this.root,file).split(path.sep).join('/'),message:error.message});}}this.discovered=true;return{files:files.length,definitions:this.definitions.size,issues};}
}

export default ConfigDefinitionRegistry;
