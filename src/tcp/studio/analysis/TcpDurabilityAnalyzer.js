'use strict';
export class TcpDurabilityAnalyzer { analyze(registry){const issues=[];for(const entry of registry.all()){if(entry.kind==='durability'){if(!entry.stream)issues.push({code:'TCP_DURABILITY_STREAM_MISSING',severity:'error',definition:entry.id,message:'Durability stream is required.'});if(entry.maxAttempts<1)issues.push({code:'TCP_DURABILITY_ATTEMPTS_INVALID',severity:'error',definition:entry.id,message:'Durability maxAttempts must be positive.'});}}return{ok:!issues.some((entry)=>entry.severity==='error'),issues};} }
export default TcpDurabilityAnalyzer;
