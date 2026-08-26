'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class WebSocketPresenceDefinition extends WebSocketDefinition { static kind='presence'; static scope='user'; static heartbeatMs=10000; static ttlMs=30000; static distributed=false; static metadata=Object.freeze({});
static describe(){ const heartbeat=Math.max(250,Number(this.heartbeatMs)||10000); const ttl=Math.max(heartbeat*2,Number(this.ttlMs)||30000); return deepFreeze({ ...super.describe(),scope:String(this.scope||'user'),heartbeatMs:heartbeat,ttlMs:ttl,distributed:this.distributed===true,presenceMetadata:projectDiagnostic(this.metadata||{}) }); }}
export default WebSocketPresenceDefinition;
