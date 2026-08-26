'use strict';
import { clone, maskPhone, redact } from '../support/index.js';
export class PhoneMessageTimeline {
  constructor(options = {}) { this.receipts=options.receipts||null; this.inbound=options.inbound||null; this.audit=options.audit||null; this.queue=options.queue||null; }
  async build(id, options = {}) { const entries=[]; await collect(entries,this.receipts,['timeline','history','listByMessage'],id,'receipt'); await collect(entries,this.inbound,['timeline','history','listByMessage'],id,'inbound'); await collect(entries,this.audit,['timeline','query','list'],{ messageId:id, ...options },'audit'); const queue=this.queue; if(queue) { const jobs=typeof queue.listJobs==='function'?await queue.listJobs({messageId:id}):[]; for(const job of jobs?.jobs||jobs||[]) entries.push(normalize(job,'queue')); } entries.sort((a,b)=>Date.parse(a.at||0)-Date.parse(b.at||0)); return { ok:true, messageId:id, entries:redact(entries), count:entries.length }; }
}
async function collect(out,target,methods,arg,type){for(const method of methods)if(typeof target?.[method]==='function'){const value=await target[method](arg);for(const item of value?.entries||value?.items||value||[])out.push(normalize(item,type));return;}}
function normalize(item,type){return { type, at:item.at||item.createdAt||item.created_at||item.updatedAt||item.updated_at||null, status:item.status||item.state||item.event||null, provider:item.provider||null, recipient:item.recipient?maskPhone(item.recipient):undefined, data:clone(item) };}
export default PhoneMessageTimeline;
