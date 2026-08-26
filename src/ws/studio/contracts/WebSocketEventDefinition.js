'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, normalizeEvent, normalizeNamespace, projectDiagnostic, uniqueStrings } from '../support/index.js';
const DIRECTIONS=new Set(['client-to-server','server-to-client']);
const ACKS=new Set(['none','optional','required']);
export class WebSocketEventDefinition extends WebSocketDefinition {
  static kind='event'; static namespace='/'; static event=null; static direction='client-to-server';
  static acknowledgement=Object.freeze({mode:'optional',timeoutMs:5000}); static maxPayloadBytes=512*1024; static timeoutMs=30000; static concurrency=0;
  static middleware=Object.freeze([]); static auth=false; static ability=null; static abilityResource=null; static schema=null; static variables=Object.freeze({});
  static mutates=false; static reserved=false;
  static durability=Object.freeze({enabled:false,required:false,stream:null});
  static recovery=Object.freeze({enabled:false,required:false,ttlMs:0});
  static backpressure=Object.freeze({strategy:'inherit',maxBufferedBytes:0,maxQueuedMessages:0,dropVolatile:false});
  static client=Object.freeze({required:true,handler:null,module:null});
  static describe(){
    const base=super.describe(); const direction=String(this.direction||'client-to-server'); if(!DIRECTIONS.has(direction))throw new TypeError(`Unsupported direction [${direction}].`);
    const mode=String(this.acknowledgement?.mode || (direction==='server-to-client'?'none':'optional')); if(!ACKS.has(mode))throw new TypeError(`Unsupported acknowledgement mode [${mode}].`);
    return deepFreeze({ ...base, namespace:normalizeNamespace(this.namespace), event:normalizeEvent(this.event), direction,
      acknowledgement:{mode,timeoutMs:Math.max(1,Number(this.acknowledgement?.timeoutMs)||5000)},
      maxPayloadBytes:Math.max(1,Number(this.maxPayloadBytes)||512*1024), timeoutMs:Math.max(1,Number(this.timeoutMs)||30000), concurrency:Math.max(0,Number(this.concurrency)||0),
      middleware:uniqueStrings(this.middleware), auth:this.auth||false, ability:this.ability==null?null:String(this.ability), abilityResource:projectDiagnostic(this.abilityResource),
      schema:describeSchema(this.schema), variables:projectDiagnostic(this.variables||{}), mutates:this.mutates===true, reserved:this.reserved===true,
      durability:{enabled:this.durability?.enabled===true,required:this.durability?.required===true,stream:this.durability?.stream==null?null:String(this.durability.stream)},
      recovery:{enabled:this.recovery?.enabled===true,required:this.recovery?.required===true,ttlMs:Math.max(0,Number(this.recovery?.ttlMs)||0)},
      backpressure:{strategy:String(this.backpressure?.strategy||'inherit'),maxBufferedBytes:Math.max(0,Number(this.backpressure?.maxBufferedBytes)||0),maxQueuedMessages:Math.max(0,Number(this.backpressure?.maxQueuedMessages)||0),dropVolatile:this.backpressure?.dropVolatile===true},
      client:{required:this.client?.required!==false,handler:this.client?.handler==null?null:String(this.client.handler),module:this.client?.module==null?null:String(this.client.module)},
    });
  }
  static registerServer(router, handler=null){
    const contract=this.describe(); if(!router)throw new TypeError('A RawNode WsRouter is required.');
    if(contract.direction==='client-to-server'&&!handler)throw new TypeError(`WebSocket event [${contract.id}] requires a server handler.`);
    const route=contract.direction==='server-to-client'?router.outbound(contract.event):router.event(contract.event,handler);
    route.namespace(contract.namespace).name(contract.id).ack(contract.acknowledgement).maxPayload(contract.maxPayloadBytes).timeout(contract.timeoutMs).concurrency(contract.concurrency).tags(...contract.tags).meta({wsStudio:true,contractVersion:contract.version,direction:contract.direction,durability:contract.durability,recovery:contract.recovery,backpressure:contract.backpressure,...contract.metadata});
    if(contract.middleware.length)route.middleware(...contract.middleware); if(contract.auth&&contract.direction==='client-to-server')route.auth(contract.auth); if(contract.ability)route.can(contract.ability,contract.abilityResource); if(this.schema)route.schema(this.schema); if(contract.reserved)route.reserved(true); return route;
  }
}
function describeSchema(value){ if(value==null)return null; if(typeof value==='string')return value; if(typeof value==='function')return value.name||'function'; return projectDiagnostic(value); }
export default WebSocketEventDefinition;
