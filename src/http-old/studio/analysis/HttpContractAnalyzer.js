'use strict';
export class HttpContractAnalyzer {
  analyze(context={}) {
    const definitions=context.contracts?.definitions||context.definitions||[];
    const issues=[];
    const seen=new Set();
    for(const entry of definitions){
      const key=`${entry.kind}:${entry.id}`;
      if(seen.has(key))issues.push(issue('HTTP_DEFINITION_DUPLICATE','error',entry.id,`Duplicate HTTP definition [${key}].`));
      seen.add(key);
      if(entry.kind!=='endpoint')continue;
      if(!entry.request?.maxBytes)issues.push(issue('HTTP_REQUEST_LIMIT_MISSING','error',entry.id,'Endpoint request limit is missing.'));
      if(entry.response?.mode!=='stream'&&entry.response?.mode!=='sse'&&entry.response?.maxBytes===0)issues.push(issue('HTTP_RESPONSE_LIMIT_MISSING','warning',entry.id,'Non-streaming endpoint has no response limit.'));
      if(!entry.timeoutMs)issues.push(issue('HTTP_TIMEOUT_MISSING','error',entry.id,'Endpoint timeout is missing.'));
      if(['POST','PUT','PATCH','DELETE'].includes(entry.method)&&entry.idempotency?.required!==true)issues.push(issue('HTTP_MUTATION_IDEMPOTENCY_MISSING','warning',entry.id,'Mutating endpoint does not require idempotency.'));
    }
    return report(issues,{definitions:definitions.length,endpoints:definitions.filter((entry)=>entry.kind==='endpoint').length});
  }
}
function issue(code,severity,definition,message){return Object.freeze({code,severity,definition,message});}
function report(issues,extra={}){const errors=issues.filter((entry)=>entry.severity==='error').length;return Object.freeze({ok:errors===0,errors,warnings:issues.length-errors,issues:Object.freeze(issues),...extra});}
export default HttpContractAnalyzer;
