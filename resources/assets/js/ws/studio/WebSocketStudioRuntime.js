'use strict';
export class WebSocketStudioRuntime { constructor(options={}){this.router=options.router||null;this.socket=options.socket||this.router?.socket||null;this.manifest=options.manifest||this.router?.manifest||null;this.historyLimit=Math.max(10,Number(options.historyLimit)||256);this.history=[];this.startedAt=Date.now();}
 record(type,value){const entry=Object.freeze({type,at:Date.now(),value});this.history.push(entry);if(this.history.length>this.historyLimit)this.history.splice(0,this.history.length-this.historyLimit);return entry;}
 snapshot(){return Object.freeze({startedAt:this.startedAt,router:this.router?.snapshot?.()||null,socket:this.socket?.snapshot?.()||{connected:Boolean(this.socket?.connected),state:this.socket?.state||null},manifest:this.manifest?.snapshot?.()||this.manifest||null,history:[...this.history]});}
 inspect(name){return this.router?.named?.(name)||this.manifest?.named?.(name)||null;} close(){this.history=[];}}
export default WebSocketStudioRuntime;
