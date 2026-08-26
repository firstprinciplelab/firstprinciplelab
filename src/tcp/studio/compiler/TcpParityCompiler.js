'use strict';
import { deepFreeze } from '../support/index.js';
export class TcpParityCompiler {
  compare(server,client){
    const issues=[];const serverRoutes=new Map((server?.routes||server?.operations||[]).map((entry)=>[entry.id,entry]));const clientRoutes=new Map((client?.routes||[]).map((entry)=>[entry.id,entry]));
    for(const [id,left] of serverRoutes){
      const right=clientRoutes.get(id);
      if(!right){if(left.client?.required!==false)issues.push({code:'TCP_CLIENT_ROUTE_MISSING',severity:'error',operation:id,message:`Client route [${id}] is missing.`});continue;}
      check(issues,id,'kind',left.kind==='broadcast'?'event':left.kind==='event'&&left.direction==='client-to-server'?'command':left.kind,right.kind);
      check(issues,id,'method',left.method||null,right.method||null);
      check(issues,id,'path',left.path||null,right.path||null);
      check(issues,id,'event',left.event||null,right.event||null);
      check(issues,id,'direction',left.direction,right.direction);
      check(issues,id,'ack.mode',left.acknowledgement?.mode,right.ack?.mode);
      if((right.ack?.timeoutMs||0)<(left.acknowledgement?.timeoutMs||0))issues.push({code:'TCP_ACK_TIMEOUT_INCOMPATIBLE',severity:'error',operation:id,message:`Client acknowledgement timeout for [${id}] is shorter than the server contract.`});
      if((right.maxPayloadBytes||0)>(left.maxPayloadBytes||0))issues.push({code:'TCP_PAYLOAD_LIMIT_INCOMPATIBLE',severity:'error',operation:id,message:`Client payload limit for [${id}] exceeds the server limit.`});
      if((right.maxResponseBytes||0)<(left.maxResponseBytes||0))issues.push({code:'TCP_RESPONSE_LIMIT_INCOMPATIBLE',severity:'error',operation:id,message:`Client response limit for [${id}] is smaller than the server limit.`});
      if((right.timeoutMs||0)<(left.timeoutMs||0))issues.push({code:'TCP_DEADLINE_INCOMPATIBLE',severity:'warning',operation:id,message:`Client deadline for [${id}] is shorter than the server deadline.`});
      check(issues,id,'version',left.version,right.version);
    }
    for(const id of clientRoutes.keys())if(!serverRoutes.has(id))issues.push({code:'TCP_SERVER_ROUTE_MISSING',severity:'error',operation:id,message:`Server route [${id}] is missing.`});
    return deepFreeze({ok:!issues.some((entry)=>entry.severity==='error'),issues,serverRoutes:serverRoutes.size,clientRoutes:clientRoutes.size});
  }
}
function check(issues,id,field,left,right){if((left??null)!==(right??null))issues.push({code:`TCP_PARITY_${field.toUpperCase().replace(/[^A-Z0-9]+/g,'_')}`,severity:'error',operation:id,field,server:left??null,client:right??null,message:`TCP parity mismatch for [${id}] field [${field}].`});}
export default TcpParityCompiler;
