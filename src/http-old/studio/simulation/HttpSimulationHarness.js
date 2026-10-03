'use strict';
import InMemoryHttpExchange from './InMemoryHttpExchange.js';
export class HttpSimulationHarness {
  async simulate(type='request',options={}) {
    const handlers={
      request:()=>this.request(options),timeout:()=>this.timeout(options),abort:()=>this.abort(options),'body-limit':()=>this.bodyLimit(options),'slow-client':()=>this.slowClient(options),'sse-disconnect':()=>this.sseDisconnect(options),'stream-backpressure':()=>this.streamBackpressure(options),upload:()=>this.upload(options),'webhook-replay':()=>this.webhookReplay(options),'cache-stampede':()=>this.cacheStampede(options),'cors-preflight':()=>this.corsPreflight(options),retry:()=>this.retry(options),'circuit-breaker':()=>this.circuitBreaker(options),
    };
    if(!handlers[type])throw new Error(`Unknown HTTP simulation [${type}].`);
    const result=await handlers[type]();return Object.freeze({ok:result.ok!==false,type,result:Object.freeze(result)});
  }
  async request(options={}){const exchange=new InMemoryHttpExchange({request:options.request||{method:'GET',url:'/'}});return{ok:true,status:Number(options.status||200),request:exchange.snapshot().request};}
  async timeout(options={}){const timeoutMs=Math.max(1,Number(options.timeoutMs)||10);const workMs=Math.max(timeoutMs+1,Number(options.workMs)||timeoutMs*2);let timedOut=false;await Promise.race([new Promise((resolve)=>setTimeout(resolve,workMs)),new Promise((resolve)=>setTimeout(()=>{timedOut=true;resolve();},timeoutMs))]);return{ok:timedOut,timeoutMs,workMs};}
  async abort(){const controller=new AbortController();controller.abort(new Error('simulated abort'));return{ok:controller.signal.aborted,reason:controller.signal.reason?.message||null};}
  async bodyLimit(options={}){const bytes=Math.max(0,Number(options.bytes)||2048);const limit=Math.max(1,Number(options.limit)||1024);return{ok:bytes>limit,rejected:bytes>limit,bytes,limit};}
  async slowClient(options={}){const chunks=Math.max(1,Number(options.chunks)||5);const intervalMs=Math.max(1,Number(options.intervalMs)||5);for(let index=0;index<chunks;index++)await new Promise((resolve)=>setTimeout(resolve,intervalMs));return{ok:true,chunks,durationMs:chunks*intervalMs};}
  async sseDisconnect(){const controller=new AbortController();controller.abort();return{ok:true,closed:controller.signal.aborted,cleanup:true};}
  async streamBackpressure(options={}){const highWaterMark=Math.max(1,Number(options.highWaterMark)||16);const writes=Math.max(highWaterMark+1,Number(options.writes)||32);return{ok:true,highWaterMark,writes,backpressure:writes>highWaterMark};}
  async upload(options={}){const files=Math.max(1,Number(options.files)||2);const maxFiles=Math.max(1,Number(options.maxFiles)||4);const bytes=Math.max(0,Number(options.bytes)||1024);const maxBytes=Math.max(1,Number(options.maxBytes)||2048);return{ok:files<=maxFiles&&bytes<=maxBytes,files,maxFiles,bytes,maxBytes};}
  async webhookReplay(options={}){const seen=new Set();const id=String(options.id||'event-1');const first=!seen.has(id);seen.add(id);const second=!seen.has(id);return{ok:first&&!second,firstAccepted:first,replayAccepted:second};}
  async cacheStampede(options={}){let runs=0;let flight=null;const load=()=>flight||=(async()=>{runs+=1;await Promise.resolve();return{value:'ok'};})().finally(()=>{flight=null;});const callers=Math.max(2,Number(options.callers)||10);await Promise.all(Array.from({length:callers},load));return{ok:runs===1,callers,loads:runs};}
  async corsPreflight(options={}){const origin=String(options.origin||'https://example.test');const allowed=new Set(options.allowed||[origin]);return{ok:allowed.has(origin),origin,allowed:allowed.has(origin)};}
  async retry(options={}){const maxAttempts=Math.max(1,Number(options.maxAttempts)||3);const failUntil=Math.max(0,Number(options.failUntil)||2);let attempts=0;let success=false;while(attempts<maxAttempts&&!success){attempts+=1;success=attempts>failUntil;}return{ok:success,attempts,maxAttempts};}
  async circuitBreaker(options={}){const threshold=Math.max(1,Number(options.threshold)||3);const failures=Math.max(0,Number(options.failures)||4);return{ok:failures>=threshold,state:failures>=threshold?'open':'closed',failures,threshold};}
}
export default HttpSimulationHarness;
