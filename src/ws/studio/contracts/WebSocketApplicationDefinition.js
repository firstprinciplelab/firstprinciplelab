'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, normalizeNamespace, uniqueStrings } from '../support/index.js';
export class WebSocketApplicationDefinition extends WebSocketDefinition {
  static kind='application'; static namespace='/'; static definitions=Object.freeze([]); static middleware=Object.freeze([]); static clientApplication=null; static preset=null;
  static describe(){ return deepFreeze({ ...super.describe(), namespace:normalizeNamespace(this.namespace), definitions:uniqueStrings((this.definitions||[]).map((entry)=>typeof entry==='string'?entry:entry?.id||entry?.name)), middleware:uniqueStrings(this.middleware), clientApplication:this.clientApplication==null?null:String(this.clientApplication), preset:this.preset==null?null:String(this.preset) }); }
  static register(router, context={}){ for(const definition of this.definitions||[]){ const target=typeof definition==='string'?context.registry?.require?.(definition)?.implementation:definition; if(typeof target?.registerServer==='function')target.registerServer(router, context.handlers?.[target.id]||context.handlerFor?.(target)); } return router; }
}
export default WebSocketApplicationDefinition;
