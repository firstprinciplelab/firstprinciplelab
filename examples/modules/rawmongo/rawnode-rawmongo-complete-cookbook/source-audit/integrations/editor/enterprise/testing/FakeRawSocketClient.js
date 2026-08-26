export class FakeRawSocketClient{
 #listeners=new Map();#handlers=new Map();connected=false;sent=[];
 on(event,listener){const set=this.#listeners.get(event)??new Set();set.add(listener);this.#listeners.set(event,set);return()=>set.delete(listener);}
 off(event,listener){this.#listeners.get(event)?.delete(listener);}
 handle(event,handler){this.#handlers.set(event,handler);return this;}
 async connect(){this.connected=true;this.dispatch('connected');return this;}
 async disconnect(reason){this.connected=false;this.dispatch('disconnected',reason);}
 async request(event,payload){this.sent.push({event,payload,ack:true});const handler=this.#handlers.get(event);if(!handler)throw Object.assign(new Error(`No fake handler for ${event}`),{code:'ERR_FAKE_SOCKET_HANDLER'});return handler(payload);}
 emit(event,payload){this.sent.push({event,payload,ack:false});this.dispatch(event,payload);}
 dispatch(event,payload){for(const listener of this.#listeners.get(event)??[])listener(payload);}
}
