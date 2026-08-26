'use strict';
export class StyleRegistry {
  constructor(){this.styles=new Map();this.owners=new Map();this.metrics={created:0,disposed:0,adopted:0,updates:0,structuralUpdates:0,variableUpdates:0};}
  add(handle){const existing=this.styles.get(handle.id);if(existing&&existing!==handle)this.remove(handle.id);this.styles.set(handle.id,handle);if(handle.owner){const set=this.owners.get(handle.owner)||new Set();set.add(handle.id);this.owners.set(handle.owner,set);}this.metrics.created++;return handle;}
  get(id){return this.styles.get(String(id))||null;}
  detach(id,handle=null){const key=String(id),current=this.get(key);if(!current||(handle&&current!==handle))return false;this.styles.delete(key);if(current.owner){const set=this.owners.get(current.owner);set?.delete(key);if(set?.size===0)this.owners.delete(current.owner);}this.metrics.disposed++;return true;}
  remove(id){const key=String(id),handle=this.get(key);if(!handle)return false;this.styles.delete(key);if(handle.owner){const set=this.owners.get(handle.owner);set?.delete(key);if(set?.size===0)this.owners.delete(handle.owner);}handle.dispose?.();this.metrics.disposed++;return true;}
  disposeOwner(owner){const key=String(owner),ids=[...(this.owners.get(key)||[])];for(const id of ids)this.remove(id);this.owners.delete(key);return ids.length;}
  clear(){for(const id of [...this.styles.keys()])this.remove(id);this.owners.clear();}
  snapshot(){return Object.freeze({count:this.styles.size,owners:Object.fromEntries([...this.owners].map(([k,v])=>[k,v.size])),metrics:{...this.metrics},styles:[...this.styles.values()].map((h)=>h.snapshot?.()||{id:h.id,owner:h.owner||null})});}
}
export const styleRegistry=new StyleRegistry();
export default styleRegistry;
