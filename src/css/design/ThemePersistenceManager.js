'use strict';
export class ThemePersistenceManager {
  constructor(options={}){this.store=options.store||null;this.prefix=options.prefix||'rawnode:css:theme:';this.ttl=options.ttl||'30d';this.memory=new Map();this.metrics=options.metrics||null;}
  key(scope='application',id='default'){return `${this.prefix}${String(scope)}:${String(id)}`;}
  async get(scope='application',id='default'){const key=this.key(scope,id);let value=null;try{if(this.store?.get)value=await this.store.get(key);}catch{}if(value==null)value=this.memory.get(key)||null;this.metrics?.inc?.('theme_persistence_read_total');return value;}
  async set(scope='application',id='default',state={}){const key=this.key(scope,id);const value=Object.freeze({...structuredClone(state),scope:String(scope),id:String(id),updatedAt:Date.now()});this.memory.set(key,value);try{if(this.store?.put)await this.store.put(key,value,this.ttl);else if(this.store?.set)await this.store.set(key,value,{ttl:this.ttl});}catch{}this.metrics?.inc?.('theme_persistence_write_total');return value;}
  async delete(scope='application',id='default'){const key=this.key(scope,id);this.memory.delete(key);try{if(this.store?.forget)await this.store.forget(key);else if(this.store?.delete)await this.store.delete(key);else if(this.store?.del)await this.store.del(key);}catch{}return true;}
  snapshot(){return Object.freeze({prefix:this.prefix,ttl:this.ttl,memoryEntries:this.memory.size,external:!!this.store});}
}
export default ThemePersistenceManager;
