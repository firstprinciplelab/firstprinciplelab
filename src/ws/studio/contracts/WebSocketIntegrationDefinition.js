'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class WebSocketIntegrationDefinition extends WebSocketDefinition { static kind='integration'; static module=null; static bindings=Object.freeze([]); static capabilities=Object.freeze([]); static required=false;
static describe(){ return deepFreeze({ ...super.describe(),module:this.module==null?null:String(this.module),bindings:uniqueStrings(this.bindings),capabilities:uniqueStrings(this.capabilities),required:this.required===true }); }
static async probe(){ return { available:false }; }}
export default WebSocketIntegrationDefinition;
