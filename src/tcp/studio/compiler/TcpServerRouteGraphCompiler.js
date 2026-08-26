'use strict';
import { deepFreeze } from '../support/index.js';
const OPERATION_KINDS=new Set(['rpc','command','event','broadcast']);
export class TcpServerRouteGraphCompiler {
  constructor(options={}){this.registry=options.registry;}
  compile(){
    const nodes=[];const edges=[];
    for(const entry of this.registry.all()){
      nodes.push({id:`${entry.kind}:${entry.id}`,kind:entry.kind,definition:entry.id});
      for(const dependency of entry.dependencies||[])edges.push({from:`${entry.kind}:${entry.id}`,to:dependency,type:'dependency'});
      if(OPERATION_KINDS.has(entry.kind)){
        if(entry.kind==='rpc')nodes.push({id:`route:${entry.method}:${entry.path}`,kind:'server-route',method:entry.method,path:entry.path,operation:entry.id});
        else nodes.push({id:`route:event:${entry.event}`,kind:'server-route',event:entry.event,direction:entry.direction,operation:entry.id});
        edges.push({from:`${entry.kind}:${entry.id}`,to:entry.kind==='rpc'?`route:${entry.method}:${entry.path}`:`route:event:${entry.event}`,type:'compiles-to'});
      }
    }
    return deepFreeze({protocol:'tcp',nodes,edges});
  }
}
export default TcpServerRouteGraphCompiler;
