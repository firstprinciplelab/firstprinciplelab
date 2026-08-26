const ACK_OPTIONS=Object.freeze({ack:true,requiresAck:true});
function configure(route,{name,ack=true}={}){if(!route)return route;route.name?.(name);if(ack){route.ack?.(true);route.requiresAck?.(true);route.requireAck?.();}return route;}
function addEvent(router,event,handler,{name,ack=true}={}){
 if(typeof router.event==='function')return configure(router.event(event,handler,ack?ACK_OPTIONS:undefined),{name,ack});
 if(typeof router.route==='function')return configure(router.route(event,handler,ack?ACK_OPTIONS:undefined),{name,ack});
 if(typeof router.on==='function')return configure(router.on(event,handler,ack?ACK_OPTIONS:undefined),{name,ack});
 throw new TypeError('RawNode WebSocket router does not expose event(), route(), or on().');
}
function addConnection(router,handler){if(typeof router.connection==='function')return router.connection(handler);if(typeof router.connected==='function')return router.connected(handler);return null;}
function addDisconnect(router,handler){if(typeof router.disconnect==='function')return router.disconnect(handler);return addEvent(router,'disconnect',handler,{name:'editor.disconnect',ack:false});}

/** Registers compiler-owned `/editor` routes; never attaches listeners to a server. */
export function registerEditorRealtimeRoutes(router,gateway,{namespace='/editor',namePrefix='editor.'}={}){
 if(!router)throw new TypeError('A RawNode WebSocket route registrar is required.');if(!gateway)throw new TypeError('An EditorRealtimeGateway is required.');
 const register=(scoped=router)=>{
  addConnection(scoped,(context)=>({ok:true,protocol:'rawnode.editor',version:3,connectionId:context?.connection?.id??context?.socket?.id??null}));
  addEvent(scoped,'editor:join',(payload,context)=>gateway.join(payload,context),{name:`${namePrefix}join`});
  addEvent(scoped,'editor:leave',(payload,context)=>gateway.leave(payload,context),{name:`${namePrefix}leave`});
  addEvent(scoped,'editor:sync',(payload,context)=>gateway.sync(payload,context),{name:`${namePrefix}sync`});
  addEvent(scoped,'editor:transact',(payload,context)=>gateway.transact(payload,context),{name:`${namePrefix}transact`});
  addEvent(scoped,'editor:presence',(payload,context)=>gateway.updatePresence(payload,context),{name:`${namePrefix}presence`});
  if(gateway.comments)addEvent(scoped,'editor:comment',(payload,context)=>gateway.comment(payload,context),{name:`${namePrefix}comment`});
  addDisconnect(scoped,(context)=>gateway.disconnected(context));return scoped;
 };
 if(typeof router.namespace==='function'){
  let callbackResult;const result=router.namespace(namespace,(scoped)=>{callbackResult=register(scoped??router);});return result??callbackResult??router;
 }
 if(typeof router.group==='function'){
  let callbackResult;const result=router.group({namespace,prefix:namespace,name:namePrefix},(scoped)=>{callbackResult=register(scoped??router);});return result??callbackResult??router;
 }
 return register(router);
}
