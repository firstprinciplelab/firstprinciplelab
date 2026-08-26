'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class ClientWebSocketApplicationDefinition extends WebSocketDefinition { static kind='client-application'; static module=null; static routes=Object.freeze([]); static controllers=Object.freeze([]); static stores=Object.freeze([]); static strictManifest=true;
static describe(){ if(!this.module)throw new TypeError('Client WebSocket application requires a browser module.'); return deepFreeze({ ...super.describe(),module:String(this.module),routes:uniqueStrings(this.routes),controllers:uniqueStrings(this.controllers),stores:uniqueStrings(this.stores),strictManifest:this.strictManifest!==false }); }}
export default ClientWebSocketApplicationDefinition;
