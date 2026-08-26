'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, projectDiagnostic } from '../support/index.js';
export class WebSocketRoomDefinition extends WebSocketDefinition { static kind='room'; static pattern=null; static maxMembers=0; static tenantScoped=false; static private=true; static metadata=Object.freeze({});
static describe(){ if(!this.pattern)throw new TypeError('WebSocket room definition requires a pattern.'); return deepFreeze({ ...super.describe(), pattern:String(this.pattern),maxMembers:Math.max(0,Number(this.maxMembers)||0),tenantScoped:this.tenantScoped===true,private:this.private!==false,roomMetadata:projectDiagnostic(this.metadata||{}) }); }}
export default WebSocketRoomDefinition;
