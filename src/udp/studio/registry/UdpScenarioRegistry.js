'use strict';
export class UdpScenarioRegistry {
  constructor() { this.entries = new Map(); }
  register(value, options={}) { const entry=typeof value?.describe==='function'?value.describe():value; const id=String(entry?.id||'').trim(); if(!id)throw new TypeError('UDP scenario id is required.'); if(this.entries.has(id)&&options.replace!==true)throw new Error(`UDP scenario [${id}] is already registered.`); this.entries.set(id,Object.freeze({...entry,implementation:typeof value==='function'?value:null})); return this.entries.get(id); }
  get(id){return this.entries.get(String(id))||null;}
  all(){return Object.freeze([...this.entries.values()].sort((a,b)=>a.id.localeCompare(b.id)));}
  clear(){this.entries.clear();}
}
export default UdpScenarioRegistry;
