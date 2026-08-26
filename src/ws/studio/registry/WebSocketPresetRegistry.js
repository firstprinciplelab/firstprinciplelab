'use strict';
export class WebSocketPresetRegistry {
 constructor(){this.presets=new Map(); for(const preset of [
  {id:'chat',features:['server','client','rooms','presence','events','tests']},
  {id:'notifications',features:['server','client','durability','events','tests']},
  {id:'presence',features:['server','client','presence','tests']},
  {id:'collaboration',features:['server','client','rooms','presence','recovery','durability','events','tests']},
  {id:'dashboard',features:['server','client','events','tests']},
  {id:'webrtc',features:['server','client','rtc','presence','tests']},
  {id:'durable',features:['server','client','durability','recovery','events','tests']},
 ])this.register(preset);}
 register(value){const id=String(value?.id||'').trim();if(!id)throw new TypeError('WebSocket preset requires an id.');const preset=Object.freeze({...value,id,features:Object.freeze([...(value.features||[])])});this.presets.set(id,preset);return preset;}
 get(id){return this.presets.get(String(id))||null;} all(){return [...this.presets.values()].sort((a,b)=>a.id.localeCompare(b.id));}
}
export default WebSocketPresetRegistry;
