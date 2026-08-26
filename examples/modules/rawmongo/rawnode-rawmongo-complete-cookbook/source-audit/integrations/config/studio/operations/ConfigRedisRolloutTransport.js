'use strict';
import { resolveService } from '../support/index.js';
export class ConfigRedisRolloutTransport {
  constructor(app,options={}){if(!app)throw new TypeError('ConfigRedisRolloutTransport requires an application.');this.app=app;this.maxBytes=Math.max(1,Number(options.maxBytes)||1048576);}
  publisher(){const value=resolveService(this.app,'redis.publisher')||resolveService(this.app,'redis');if(!value?.publish)throw new Error('Redis publisher is unavailable.');return value;}
  subscriber(){const value=resolveService(this.app,'redis.subscriber')||resolveService(this.app,'redis');if(!value?.subscribe)throw new Error('Redis subscriber is unavailable.');return value;}
  async publish(channel,message){const payload=JSON.stringify(message);if(Buffer.byteLength(payload)>this.maxBytes)throw new RangeError(`Config rollout message exceeds ${this.maxBytes} bytes.`);return this.publisher().publish(String(channel),payload);}
  async subscribe(channel,handler){const client=this.subscriber();const subscription=await client.subscribe(String(channel),(payload)=>{let parsed=payload;if(Buffer.isBuffer(payload)||typeof payload==='string'){try{parsed=JSON.parse(String(payload));}catch{return;}}return handler(parsed);});return{unsubscribe:async()=>{if(typeof subscription?.unsubscribe==='function')return subscription.unsubscribe();if(typeof subscription==='function')return subscription();return client.unsubscribe?.(String(channel));}};}
}
export default ConfigRedisRolloutTransport;
