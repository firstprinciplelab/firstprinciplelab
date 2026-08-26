'use strict';
export class UdpDefinitionRegistrar {
  constructor(options={}){this.app=options.app||null;this.registry=options.registry;this.registered=new Map();}
  async registerAll(context={}){const router=context.router||null;const results=[];for(const entry of this.registry.all()){if(entry.autoRegister!==true)continue;const implementation=entry.implementation;if(!implementation)continue;try{let applied=false;if(router&&typeof implementation.registerServer==='function'){implementation.registerServer(router,context.handlers?.[entry.id]||null);applied=true;}else if(router&&entry.kind==='application'&&typeof implementation.register==='function'){implementation.register(router);applied=true;}const result={ok:true,key:`${entry.kind}:${entry.id}`,applied,transportCreated:false,listenerOwned:false};this.registered.set(result.key,result);results.push(result);}catch(error){results.push({ok:false,key:`${entry.kind}:${entry.id}`,applied:false,error:{name:error.name,code:error.code||null,message:error.message}});}}return{ok:results.every((entry)=>entry.ok),results};}
  clear(){this.registered.clear();}
  snapshot(){return{count:this.registered.size,entries:[...this.registered.values()]};}
}
export default UdpDefinitionRegistrar;
