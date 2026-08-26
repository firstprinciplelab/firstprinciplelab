'use strict';
export class WebSocketStoryRegistry { constructor(registry){this.registry=registry;} all(subject=null){const values=this.registry.all('story');return subject?values.filter((entry)=>entry.subject===subject):values;} get(id){return this.registry.get(id,'story');} require(id){return this.registry.require(id,'story');} }
export default WebSocketStoryRegistry;
