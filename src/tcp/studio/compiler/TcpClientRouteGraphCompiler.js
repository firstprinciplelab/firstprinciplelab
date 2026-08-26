'use strict';
import { deepFreeze } from '../support/index.js';
const OPERATION_KINDS=new Set(['rpc','command','event','broadcast']);
export class TcpClientRouteGraphCompiler {
  constructor(options={}){this.registry=options.registry;}
  compile(){
    const routes=[];
    for(const entry of this.registry.all()){
      if(!OPERATION_KINDS.has(entry.kind))continue;
      routes.push({
        id:entry.id,
        kind:entry.kind==='rpc'?'rpc':entry.direction==='client-to-server'?'command':'event',
        method:entry.method||null,
        path:entry.path||null,
        event:entry.event||null,
        direction:entry.direction,
        ack:entry.acknowledgement,
        timeoutMs:entry.timeoutMs,
        maxPayloadBytes:entry.maxPayloadBytes,
        maxResponseBytes:entry.maxResponseBytes,
        version:entry.version,
        codec:entry.codec,
        idempotency:entry.idempotency,
        durability:entry.durability,
      });
    }
    return deepFreeze({protocol:'tcp',routes:routes.sort((a,b)=>a.id.localeCompare(b.id))});
  }
}
export default TcpClientRouteGraphCompiler;
