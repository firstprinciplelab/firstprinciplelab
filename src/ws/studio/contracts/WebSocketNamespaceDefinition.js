'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, normalizeNamespace, uniqueStrings } from '../support/index.js';
export class WebSocketNamespaceDefinition extends WebSocketDefinition {
  static kind='namespace'; static namespace='/'; static middleware=Object.freeze([]); static maxConnections=0; static dynamic=false; static auth=false;
  static describe(){ return deepFreeze({ ...super.describe(), namespace:normalizeNamespace(this.namespace), middleware:uniqueStrings(this.middleware), maxConnections:Math.max(0,Number(this.maxConnections)||0), dynamic:this.dynamic===true, auth:this.auth||false }); }
}
export default WebSocketNamespaceDefinition;
