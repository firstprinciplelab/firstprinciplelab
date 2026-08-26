'use strict';
import { deepFreeze } from '../support/index.js';
export class WebSocketRouteGraphCompiler {
 constructor(options={}){this.registry=options.registry;this.maxNodes=Math.max(1,Number(options.maxNodes)||100000);this.maxEdges=Math.max(1,Number(options.maxEdges)||500000);}
 compile(){const nodes=[];const edges=[];for(const entry of this.registry.all()){nodes.push({id:`${entry.kind}:${entry.id}`,kind:entry.kind,label:entry.id});for(const dependency of entry.dependencies||[])edges.push({from:`${entry.kind}:${entry.id}`,to:resolveDependency(this.registry,dependency),type:'dependency'});if(entry.kind==='application')for(const definition of entry.definitions||[])edges.push({from:`application:${entry.id}`,to:resolveDependency(this.registry,definition),type:'contains'});if(['event','command','broadcast'].includes(entry.kind)){edges.push({from:`${entry.kind}:${entry.id}`,to:`wire:${entry.direction}:${entry.namespace}:${entry.event}`,type:'wire'});nodes.push({id:`wire:${entry.direction}:${entry.namespace}:${entry.event}`,kind:'wire',label:`${entry.namespace} ${entry.event}`});}}
 const uniqueNodes=[...new Map(nodes.map((node)=>[node.id,node])).values()].sort((a,b)=>a.id.localeCompare(b.id));const uniqueEdges=[...new Map(edges.map((edge)=>[`${edge.from}|${edge.to}|${edge.type}`,edge])).values()].sort((a,b)=>`${a.from}:${a.to}`.localeCompare(`${b.from}:${b.to}`));if(uniqueNodes.length>this.maxNodes||uniqueEdges.length>this.maxEdges)throw new RangeError('WebSocket graph exceeds configured limits.');return deepFreeze({nodes:uniqueNodes,edges:uniqueEdges});}
}
function resolveDependency(registry,id){const entry=registry.get(id);return entry?`${entry.kind}:${entry.id}`:`missing:${id}`;}
export default WebSocketRouteGraphCompiler;
