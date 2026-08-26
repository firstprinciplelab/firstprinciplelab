'use strict';

import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

function digest(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
function sign(envelope,key){return createHmac('sha256',key).update(JSON.stringify(unsigned(envelope))).digest('base64url');}
function unsigned(envelope){const copy={...envelope};delete copy.signature;return copy;}
function safeEqual(left,right){const a=Buffer.from(String(left||'')),b=Buffer.from(String(right||''));return a.length===b.length&&timingSafeEqual(a,b);}

export class ThemeDistributionManager {
  constructor(options = {}) {
    this.events=options.events||null; this.redis=options.redis||null; this.realtime=options.realtime||null; this.channel=options.channel||'rawnode:css:themes'; this.namespace=options.namespace||'default'; this.signingKey=options.signingKey||null; this.maxBytes=Math.max(1024,Number(options.maxBytes||256*1024)); this.subscription=null; this.started=false; this.listeners=new Set(); this.metrics=options.metrics||null;
  }
  envelope(theme, values, options={}) { const base={schemaVersion:1,id:options.id||randomUUID(),namespace:this.namespace,type:'theme:update',theme:String(theme),tenantId:options.tenantId==null?null:String(options.tenantId),revision:Number(options.revision||Date.now()),values:structuredClone(values||{}),createdAt:Date.now(),expiresAt:options.ttlMs?Date.now()+Number(options.ttlMs):0,hash:digest(values||{})}; const signature=this.signingKey?sign(base,this.signingKey):null; const envelope=Object.freeze({...base,signature}); const bytes=Buffer.byteLength(JSON.stringify(envelope)); if(bytes>this.maxBytes)throw Object.assign(new RangeError('CSS theme distribution envelope exceeds configured byte limit.'),{code:'CSS_THEME_DISTRIBUTION_BYTES',details:{bytes,maxBytes:this.maxBytes}}); return envelope; }
  verify(envelope){if(!envelope||envelope.namespace!==this.namespace||envelope.type!=='theme:update')return false;if(envelope.expiresAt&&envelope.expiresAt<=Date.now())return false;if(digest(envelope.values||{})!==envelope.hash)return false;if(this.signingKey&&!safeEqual(sign(envelope,this.signingKey),envelope.signature))return false;return true;}
  async publish(theme,values,options={}) { const envelope=this.envelope(theme,values,options); const serialized=JSON.stringify(envelope); const outcomes=[]; if(this.events?.dispatch) outcomes.push(await this.events.dispatch('css:theme:update',envelope)); else if(this.events?.emit) outcomes.push(this.events.emit('css:theme:update',envelope)); if(this.redis?.publish) outcomes.push(await this.redis.publish(this.channel,serialized)); const realtime=this.realtime; if(realtime?.broadcast) outcomes.push(await realtime.broadcast(options.room||'css.themes','css:theme:update',envelope)); else if(realtime?.emit) outcomes.push(await realtime.emit('css:theme:update',envelope)); this.metrics?.inc?.('theme_distribution_publish_total'); return Object.freeze({envelope,outcomes:Object.freeze(outcomes)}); }
  async start(){if(this.started)return this;this.started=true;if(this.redis?.subscribe){const handler=(message)=>{try{const envelope=typeof message==='string'?JSON.parse(message):JSON.parse(Buffer.from(message).toString());if(this.verify(envelope))this._deliver(envelope);}catch{this.metrics?.inc?.('theme_distribution_invalid_total');}};this.subscription=await this.redis.subscribe(this.channel,handler,{serial:true});await this.subscription?.ready?.();}return this;}
  onUpdate(listener){if(typeof listener!=='function')throw new TypeError('Theme distribution listener must be a function.');this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  _deliver(envelope){this.metrics?.inc?.('theme_distribution_receive_total');for(const listener of this.listeners)try{listener(envelope);}catch{};}
  async close(){try{await this.subscription?.unsubscribe?.();}catch{}this.subscription=null;this.listeners.clear();this.started=false;}
  snapshot(){return Object.freeze({started:this.started,channel:this.channel,namespace:this.namespace,signed:!!this.signingKey,listeners:this.listeners.size,maxBytes:this.maxBytes});}
}
export default ThemeDistributionManager;
