'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze } from '../support/index.js';
export class WebSocketDurabilityDefinition extends WebSocketDefinition { static kind='durability'; static driver='redis-stream'; static stream='rawnode:ws:durable'; static deadLetterStream=null; static group='rawnode-ws'; static maxAttempts=5; static batchSize=100; static blockMs=5000; static required=false;
static describe(){ return deepFreeze({ ...super.describe(),driver:String(this.driver||'redis-stream'),stream:String(this.stream),deadLetterStream:String(this.deadLetterStream||`${this.stream}:dead`),group:String(this.group||'rawnode-ws'),maxAttempts:Math.max(1,Number(this.maxAttempts)||5),batchSize:Math.max(1,Number(this.batchSize)||100),blockMs:Math.max(0,Number(this.blockMs)||5000),required:this.required===true }); }}
export default WebSocketDurabilityDefinition;
