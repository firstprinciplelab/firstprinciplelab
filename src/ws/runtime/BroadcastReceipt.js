'use strict';
import { randomUUID } from 'node:crypto';
export class BroadcastReceipt {
  constructor(meta={}){this.id=meta.id||randomUUID();this.event=meta.event||null;this.namespace=meta.namespace||null;this.room=meta.room||null;this.attempted=0;this.accepted=0;this.written=0;this.queued=0;this.backpressured=0;this.dropped=0;this.rejected=0;this.errors=0;this.local=0;this.remotePublished=0;this.remoteDelivered=0;this.reasons=Object.create(null);this.startedAt=Date.now();this.finishedAt=0}
  record(result,{local=true}={}){this.attempted++;if(local)this.local++;if(result?.accepted)this.accepted++;if(result?.written)this.written++;if(result?.queued)this.queued++;if(result?.backpressured)this.backpressured++;if(result?.dropped)this.dropped++;if(result?.rejected)this.rejected++;if(result?.error)this.errors++;if(result?.reason)this.reasons[result.reason]=(this.reasons[result.reason]||0)+1;return this}
  published(count=1){this.remotePublished+=Math.max(0,Number(count)||0);return this}
  delivered(count=1){this.remoteDelivered+=Math.max(0,Number(count)||0);return this}
  finish(){this.finishedAt=Date.now();return this}
  toJSON(){const end=this.finishedAt||Date.now();return{id:this.id,event:this.event,namespace:this.namespace,room:this.room,attempted:this.attempted,accepted:this.accepted,written:this.written,queued:this.queued,backpressured:this.backpressured,dropped:this.dropped,rejected:this.rejected,errors:this.errors,local:this.local,remotePublished:this.remotePublished,remoteDelivered:this.remoteDelivered,reasons:{...this.reasons},startedAt:this.startedAt,finishedAt:end,durationMs:end-this.startedAt}}
}
export default BroadcastReceipt;
