import { randomUUID } from 'node:crypto';

export class CommentError extends Error{constructor(message,code='ERR_EDITOR_COMMENT',details={}){super(message);this.name='CommentError';this.code=code;this.details=details;}}
const now=()=>new Date().toISOString();
const copy=(v)=>typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));

/** Development/test adapter. Production should inject a RawMongo repository with the same async contract. */
export class MemoryCommentRepository{
 #threads=new Map();
 async get(id){return copy(this.#threads.get(id)??null);}
 async list(documentId){return [...this.#threads.values()].filter((x)=>x.documentId===documentId).map(copy);}
 async put(thread){this.#threads.set(thread.id,copy(thread));return copy(thread);}
 async delete(id){return this.#threads.delete(id);}
}

export class CommentService{
 constructor({repository,authorize=async()=>true,clock=now,idFactory=randomUUID,events=null}={}){
  if(!repository)throw new TypeError('CommentService requires a repository.');
  this.repository=repository;this.authorize=authorize;this.clock=clock;this.idFactory=idFactory;this.events=events;
 }
 async #allow(action,actor,resource){if(!await this.authorize(action,actor,resource))throw new CommentError('Comment action is forbidden.','ERR_EDITOR_COMMENT_FORBIDDEN');}
 async createThread({documentId,anchor,body,actor,metadata={}}){
  await this.#allow('comment.create',actor,{documentId,anchor});
  if(typeof body!=='string'||!body.trim())throw new CommentError('Comment body is required.');
  const stamp=this.clock();const authorId=actor?.id??actor?.userId??null;
  const comment={id:this.idFactory(),body:body.trim(),authorId,createdAt:stamp,updatedAt:stamp};
  const thread={id:this.idFactory(),documentId,anchor:copy(anchor),status:'open',comments:[comment],metadata:copy(metadata),createdBy:authorId,createdAt:stamp,updatedAt:stamp,version:1};
  const saved=await this.repository.put(thread);await this.events?.emit?.('editor.comment.created',saved);return saved;
 }
 async reply(threadId,{body,actor}){
  const thread=await this.repository.get(threadId);if(!thread)throw new CommentError('Comment thread not found.','ERR_EDITOR_COMMENT_NOT_FOUND',{threadId});
  await this.#allow('comment.reply',actor,thread);if(thread.status==='archived')throw new CommentError('Archived threads cannot receive replies.');
  const stamp=this.clock();thread.comments.push({id:this.idFactory(),body:String(body??'').trim(),authorId:actor?.id??actor?.userId??null,createdAt:stamp,updatedAt:stamp});thread.updatedAt=stamp;thread.version+=1;
  const saved=await this.repository.put(thread);await this.events?.emit?.('editor.comment.replied',saved);return saved;
 }
 async resolve(threadId,{actor,resolved=true}={}){
  const thread=await this.repository.get(threadId);if(!thread)throw new CommentError('Comment thread not found.','ERR_EDITOR_COMMENT_NOT_FOUND',{threadId});
  await this.#allow('comment.resolve',actor,thread);thread.status=resolved?'resolved':'open';thread.resolvedBy=resolved?(actor?.id??actor?.userId??null):null;thread.resolvedAt=resolved?this.clock():null;thread.updatedAt=this.clock();thread.version+=1;
  const saved=await this.repository.put(thread);await this.events?.emit?.('editor.comment.status',saved);return saved;
 }
 async list(documentId,{includeArchived=false}={}){const rows=await this.repository.list(documentId);return rows.filter((x)=>includeArchived||x.status!=='archived');}
}
