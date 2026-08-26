import { createProtocolEnvelope, assertProtocolEnvelope } from '../protocol/EditorProtocol.js';

export class EditorRealtimeError extends Error{
 constructor(message,code='ERR_EDITOR_REALTIME',details={}){super(message);this.name='EditorRealtimeError';this.code=code;this.details=details;}
}

const actorFrom=(context)=>context?.actor??context?.user??context?.auth?.user??null;
const connectionId=(context)=>context?.connection?.id??context?.socket?.id??context?.clientId??null;

/**
 * Domain gateway only. It never opens or owns a socket and is therefore safe
 * to mount on RawNode's canonical WebSocket route compiler.
 */
export class EditorRealtimeGateway{
 constructor({documents,transactions,presence,comments=null,workflow=null,authorize=async()=>true,events=null,telemetry=null}={}){
  if(!documents)throw new TypeError('EditorRealtimeGateway requires a documents service.');
  if(!transactions)throw new TypeError('EditorRealtimeGateway requires a transactions service.');
  this.documents=documents;this.transactions=transactions;this.presence=presence;this.comments=comments;this.workflow=workflow;this.authorize=authorize;this.events=events;this.telemetry=telemetry;
 }
 async #allowed(action,context,resource){if(!await this.authorize(action,actorFrom(context),resource))throw new EditorRealtimeError('Editor action is forbidden.','ERR_EDITOR_FORBIDDEN');}
 async #measure(name,fn){return this.telemetry?.measure?this.telemetry.measure(name,fn):fn();}
 async join(payload,context={}){return this.#measure('realtime_join',async()=>{
  const envelope=assertProtocolEnvelope(payload);const documentId=envelope.documentId??envelope.payload?.documentId;if(!documentId)throw new EditorRealtimeError('documentId is required.');
  await this.#allowed('editor.read',context,{documentId});const document=await this.documents.get(documentId);if(!document)throw new EditorRealtimeError('Document not found.','ERR_EDITOR_DOCUMENT_NOT_FOUND',{documentId});
  const member=await this.presence?.join?.({documentId,connectionId:connectionId(context),actor:actorFrom(context),state:envelope.payload?.presence??{}});
  await context.join?.(`editor:${documentId}`);await this.events?.emit?.('editor.realtime.joined',{documentId,member});
  return createProtocolEnvelope('editor:sync',{document,member,serverVersion:document.version??0},{requestId:envelope.requestId,documentId});
 });}
 async leave(payload,context={}){
  const documentId=payload?.documentId??payload?.payload?.documentId;if(!documentId)return{ok:true};
  await this.presence?.leave?.({documentId,connectionId:connectionId(context)});await context.leave?.(`editor:${documentId}`);return{ok:true,documentId};
 }
 async transact(payload,context={}){return this.#measure('realtime_transact',async()=>{
  const envelope=assertProtocolEnvelope(payload);const documentId=envelope.documentId;const transaction=envelope.payload?.transaction;if(!documentId||!transaction)throw new EditorRealtimeError('documentId and transaction are required.');
  await this.#allowed('editor.update',context,{documentId,transaction});
  const result=await this.transactions.commit(documentId,transaction,{actor:actorFrom(context),connectionId:connectionId(context)});
  const message=createProtocolEnvelope('editor:transaction',{transaction:result.transaction??transaction,documentVersion:result.version,rebased:result.rebased??false},{requestId:envelope.requestId,documentId});
  await context.broadcast?.(`editor:${documentId}`,'editor:transaction',message,{except:connectionId(context)});await this.events?.emit?.('editor.transaction.committed',{documentId,...result});return message;
 });}
 async sync(payload,context={}){
  const envelope=assertProtocolEnvelope(payload);const documentId=envelope.documentId;await this.#allowed('editor.read',context,{documentId});
  const result=await this.transactions.since(documentId,envelope.payload?.version??0);return createProtocolEnvelope('editor:sync:delta',result,{requestId:envelope.requestId,documentId});
 }
 async updatePresence(payload,context={}){
  const envelope=assertProtocolEnvelope(payload);const documentId=envelope.documentId;await this.#allowed('editor.read',context,{documentId});
  const member=await this.presence?.update?.({documentId,connectionId:connectionId(context),actor:actorFrom(context),state:envelope.payload?.state??{}});
  const message=createProtocolEnvelope('editor:presence',{member},{requestId:envelope.requestId,documentId});await context.broadcast?.(`editor:${documentId}`,'editor:presence',message,{except:connectionId(context)});return message;
 }
 async comment(payload,context={}){
  if(!this.comments)throw new EditorRealtimeError('Comments are disabled.','ERR_EDITOR_FEATURE_DISABLED');const envelope=assertProtocolEnvelope(payload);const documentId=envelope.documentId;const action=envelope.payload?.action;
  let result;if(action==='create')result=await this.comments.createThread({...envelope.payload.input,documentId,actor:actorFrom(context)});else if(action==='reply')result=await this.comments.reply(envelope.payload.threadId,{...envelope.payload.input,actor:actorFrom(context)});else if(action==='resolve')result=await this.comments.resolve(envelope.payload.threadId,{...envelope.payload.input,actor:actorFrom(context)});else throw new EditorRealtimeError('Unknown comment action.');
  const message=createProtocolEnvelope('editor:comment',{action,thread:result},{requestId:envelope.requestId,documentId});await context.broadcast?.(`editor:${documentId}`,'editor:comment',message);return message;
 }
 async disconnected(context={}){await this.presence?.disconnect?.({connectionId:connectionId(context)});}
}
