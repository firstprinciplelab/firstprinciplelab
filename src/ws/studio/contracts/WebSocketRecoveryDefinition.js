'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze } from '../support/index.js';
export class WebSocketRecoveryDefinition extends WebSocketDefinition { static kind='recovery'; static enabled=true; static ttlMs=120000; static maxOperations=1024; static maxBytes=1048576; static tokenBinding='session'; static distributed=false;
static describe(){ return deepFreeze({ ...super.describe(),enabled:this.enabled!==false,ttlMs:Math.max(1000,Number(this.ttlMs)||120000),maxOperations:Math.max(1,Number(this.maxOperations)||1024),maxBytes:Math.max(1,Number(this.maxBytes)||1048576),tokenBinding:String(this.tokenBinding||'session'),distributed:this.distributed===true }); }}
export default WebSocketRecoveryDefinition;
