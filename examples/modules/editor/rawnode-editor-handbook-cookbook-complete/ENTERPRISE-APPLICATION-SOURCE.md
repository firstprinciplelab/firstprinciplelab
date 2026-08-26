# RawNode Editor Enterprise and Studio Source Snapshot

This appendix is generated directly from the source snapshot bundled with the cookbook. The active framework package map in the audited project does not yet expose every Enterprise/Studio entrypoint, so the cookbook also includes an additive export proposal and the application-local bridge pattern.

## Server Enterprise source

```text
├── EditorKernel.js
├── collaboration
│   ├── CommentService.js
│   ├── RebaseEngine.js
│   └── index.js
├── console
│   ├── EditorDoctorCommand.js
│   ├── EditorInstallCommand.js
│   ├── MakeEditorExtensionCommand.js
│   └── index.js
├── createEditorEnterprise.js
├── export
│   └── MarkdownExporter.js
├── extensions
│   ├── ExtensionRegistry.js
│   ├── core.js
│   └── index.js
├── http
│   └── EditorStudioController.js
├── importmap.js
├── index.js
├── model
│   ├── DocumentTree.js
│   ├── EditorTransaction.js
│   └── index.js
├── observability
│   └── EditorTelemetry.js
├── protocol
│   └── EditorProtocol.js
├── providers
│   └── EditorStudioServiceProvider.js
├── realtime
│   ├── EditorRealtimeGateway.js
│   ├── PresenceService.js
│   ├── index.js
│   └── registerEditorRealtimeRoutes.js
├── security
│   └── SafeRendering.js
├── testing
│   ├── FakeRawSocketClient.js
│   ├── MemoryEditorServices.js
│   └── index.js
└── workflow
    └── EditorialWorkflow.js
```

**File**: `src/editor/enterprise/EditorKernel.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { ExtensionRegistry } from './extensions/ExtensionRegistry.js';
import { coreEditorExtension } from './extensions/core.js';
import { assertDocument, createDocument } from './model/DocumentTree.js';
import { EditorTransaction } from './model/EditorTransaction.js';

export class EditorKernel {
  #registry; #snapshot; #started=false; #context;
  constructor({extensions=[],context={},includeCore=true}={}) {
    this.#registry=new ExtensionRegistry(); this.#context=context;
    if (includeCore) this.#registry.register(coreEditorExtension);
    this.#registry.registerMany(extensions);
  }
  get extensions(){return this.#snapshot;}
  async boot(){
    if(this.#started)return this;
    this.#snapshot=this.#registry.compile(this.#context);
    await this.#registry.ready(); await this.#snapshot.invokeHook('boot',this,this.#context);
    this.#started=true; return this;
  }
  createDocument(value={}){return createDocument(value);}
  async prepareDocument(value={}){const doc=createDocument(value);return this.#snapshot?this.#snapshot.invokeHook('document:create',doc,this.#context):doc;}
  async apply(document,transaction){
    assertDocument(document); const tx=EditorTransaction.from(transaction);
    const prepared=this.#snapshot?await this.#snapshot.invokeHook('transaction:before',tx,this.#context):tx;
    const next=prepared.apply(document); assertDocument(next);
    return this.#snapshot?this.#snapshot.invokeHook('transaction:after',next,{...this.#context,transaction:prepared}):next;
  }
  async shutdown(){if(!this.#started)return;await this.#snapshot.invokeHook('shutdown',this,this.#context);await this.#registry.teardown(this.#context);this.#started=false;}
}
``````

**File**: `src/editor/enterprise/collaboration/CommentService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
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
``````

**File**: `src/editor/enterprise/collaboration/RebaseEngine.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
/** Deterministic operational rebase for protocol-v3 block operations. */
export class RebaseConflictError extends Error {
  constructor(message, details={}) { super(message); this.name='RebaseConflictError'; this.code='ERR_EDITOR_REBASE'; this.details=details; }
}

const identity=(op)=>String(op.opId??op.transactionId??`${op.clientId??''}:${op.sequence??0}`);
const sameParent=(a,b)=>(a.parentId??null)===(b.parentId??null);

function isTargeting(op,id){return op.blockId===id||op.targetId===id;}
function clone(op){return {...op};}

/**
 * Transforms `local` so it can be applied after `remote`.
 * Null means the local operation is causally obsolete, not an error.
 */
export function transformOperation(local,remote){
  if(!local||!remote)return local;
  const next=clone(local);

  if(remote.type==='block.remove'){
    if(isTargeting(next,remote.blockId)||next.parentId===remote.blockId)return null;
  }

  if(next.type==='block.insert'&&remote.type==='block.insert'&&sameParent(next,remote)){
    const li=Number.isSafeInteger(next.index)?next.index:Number.MAX_SAFE_INTEGER;
    const ri=Number.isSafeInteger(remote.index)?remote.index:Number.MAX_SAFE_INTEGER;
    if(ri<li||(ri===li&&identity(remote).localeCompare(identity(next))<0))next.index=li+1;
  }

  if(next.type==='block.insert'&&remote.type==='block.remove'&&sameParent(next,remote)){
    const ri=remote.index;
    if(Number.isSafeInteger(ri)&&Number.isSafeInteger(next.index)&&ri<next.index)next.index-=1;
  }

  if(next.type==='block.move'&&remote.type==='block.move'&&next.blockId===remote.blockId){
    // Last-writer ordering is deterministic, independent of arrival order.
    if(identity(remote).localeCompare(identity(next))>=0)return null;
  }

  if(next.type==='text.replace'&&remote.type==='text.replace'&&next.blockId===remote.blockId){
    const localFrom=next.from??0; const localTo=next.to??localFrom;
    const remoteFrom=remote.from??0; const remoteTo=remote.to??remoteFrom;
    const remoteDelta=String(remote.text??'').length-(remoteTo-remoteFrom);
    if(remoteTo<=localFrom){next.from=localFrom+remoteDelta;next.to=localTo+remoteDelta;}
    else if(remoteFrom>=localTo){/* no-op */}
    else {
      // Overlap: preserve both edits using stable transaction ordering.
      if(identity(remote).localeCompare(identity(next))<0){
        const anchor=Math.min(remoteFrom,localFrom)+String(remote.text??'').length;
        next.from=anchor;next.to=Math.max(anchor,localTo+remoteDelta);
      } else {
        next.from=Math.min(localFrom,remoteFrom);next.to=Math.max(next.from,remoteFrom);
      }
    }
  }

  return next;
}

export function rebaseOperations(localOperations,remoteOperations){
  let rebased=localOperations.map(clone);
  const dropped=[];
  for(const remote of remoteOperations){
    const next=[];
    for(const local of rebased){
      const transformed=transformOperation(local,remote);
      if(transformed)next.push(transformed);else dropped.push({local,remote,reason:'causally-obsolete'});
    }
    rebased=next;
  }
  return {operations:rebased,dropped};
}

export class RebaseEngine {
  rebase(transaction,remoteTransactions){
    const remotes=remoteTransactions.flatMap((tx)=>tx.operations??[]);
    const result=rebaseOperations(transaction.operations??[],remotes);
    return { ...transaction, baseVersion:Math.max(transaction.baseVersion??0,...remoteTransactions.map((x)=>x.version??x.baseVersion??0)), operations:result.operations, rebase:{dropped:result.dropped} };
  }
}
``````

**File**: `src/editor/enterprise/collaboration/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './RebaseEngine.js';
export * from './CommentService.js';
``````

**File**: `src/editor/enterprise/console/EditorDoctorCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
async function checkFile(path){try{await access(path);return{ok:true,path};}catch(error){return{ok:false,path,message:error.message};}}
export class EditorDoctorCommand{
 static command='editor:doctor';static description='Audit Editor Enterprise bindings, assets, exports, and transport ownership.';
 async handle({app=null,cwd=process.cwd(),io=console}={}){
  const checks=[];for(const file of['package.json','src/editor/index.js','resources/assets/js/editor/enterprise/EditorRealtimeClient.js','resources/assets/js/editor/studio/index.js','resources/assets/css/editor/studio.css','resources/views/editor/studio.rnv'])checks.push({name:`file:${file}`,...await checkFile(resolve(cwd,file))});
  const container=app?.container??app;for(const token of['rawnode.editor.documents','rawnode.editor.transactions','rawnode.routes.http','rawnode.routes.ws','rawnode.view']){let ok=false;for(const method of['has','bound'])if(typeof container?.[method]==='function'){try{ok=Boolean(await container[method](token));if(ok)break;}catch{}}checks.push({name:`binding:${token}`,ok,optional:token==='rawnode.routes.ws'});}
  try{const source=await readFile(resolve(cwd,'resources/assets/js/editor/enterprise/EditorRealtimeClient.js'),'utf8');checks.push({name:'transport:no-native-websocket',ok:!/(?:new\s+WebSocket|globalThis\.WebSocket)/.test(source)});}catch{}
  const failed=checks.filter((x)=>!x.ok&&!x.optional);for(const check of checks)(check.ok?io.info:check.optional?io.warn:io.error)?.(`${check.ok?'PASS':check.optional?'WARN':'FAIL'} ${check.name}`);return{ok:failed.length===0,checks,failed};
 }
}
``````

**File**: `src/editor/enterprise/console/EditorInstallCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { mkdir, copyFile, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ownRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../../../..');
async function exists(path){try{await access(path);return true;}catch{return false;}}
async function copy(source,target,{force=false,dryRun=false}={}){if(!force&&await exists(target))return{status:'skipped',target};if(!dryRun){await mkdir(dirname(target),{recursive:true});await copyFile(source,target);}return{status:dryRun?'planned':'created',target};}
export class EditorInstallCommand{
 static command='editor:install';static description='Publish RawNode Editor Studio assets, view, and configuration.';
 async handle({cwd=process.cwd(),options={},io=console}={}){
  const root=resolve(cwd);const files=[
   ['resources/views/editor/studio.rnv','resources/views/editor/studio.rnv'],
   ['resources/assets/css/editor/studio.css','resources/assets/css/editor/studio.css'],
   ['config/editor.enterprise.js','config/editor.enterprise.js'],
  ];const results=[];for(const[source,target]of files)results.push(await copy(join(ownRoot,source),join(root,target),{force:Boolean(options.force),dryRun:Boolean(options.dryRun)}));
  for(const result of results)io.info?.(`${result.status}: ${result.target}`)??io.log?.(`${result.status}: ${result.target}`);return{ok:true,results};
 }
}
``````

**File**: `src/editor/enterprise/console/MakeEditorExtensionCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { mkdir, writeFile, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const safe=(value)=>String(value??'').trim().replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'');
const pascal=(value)=>safe(value).split(/[-_]/).filter(Boolean).map((x)=>x[0].toUpperCase()+x.slice(1)).join('');
async function exists(path){try{await access(path);return true;}catch{return false;}}
export class MakeEditorExtensionCommand{
 static command='make:editor-extension';static description='Scaffold a compiled RawNode Editor extension.';
 async handle({args=[],options={},cwd=process.cwd(),io=console}={}){
  const name=safe(args[0]??options.name);if(!name)throw new Error('Extension name is required.');const className=`${pascal(name)}EditorExtension`;const target=resolve(cwd,options.path??`app/Editor/Extensions/${className}.js`);if(await exists(target)&&!options.force)throw new Error(`${target} already exists.`);
  const source=`export const ${className} = Object.freeze({\n  name: 'app.${name.toLowerCase()}',\n  version: '1.0.0',\n  dependencies: ['rawnode.core'],\n  nodes: [],\n  marks: [],\n  commands: [],\n  hooks: {\n    async 'transaction:before'(transaction, context) {\n      return transaction;\n    },\n  },\n});\n\nexport default ${className};\n`;
  if(!options.dryRun){await mkdir(dirname(target),{recursive:true});await writeFile(target,source,{flag:options.force?'w':'wx'});}io.info?.(`${options.dryRun?'would create':'created'}: ${target}`)??io.log?.(target);return{ok:true,target,source};
 }
}
``````

**File**: `src/editor/enterprise/console/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './EditorInstallCommand.js';
export * from './EditorDoctorCommand.js';
export * from './MakeEditorExtensionCommand.js';
import {EditorInstallCommand} from './EditorInstallCommand.js';
import {EditorDoctorCommand} from './EditorDoctorCommand.js';
import {MakeEditorExtensionCommand} from './MakeEditorExtensionCommand.js';
export const editorEnterpriseCommands=Object.freeze([EditorInstallCommand,EditorDoctorCommand,MakeEditorExtensionCommand]);
export function registerEditorEnterpriseCommands(registrar){for(const Command of editorEnterpriseCommands){if(typeof registrar?.command==='function')registrar.command(Command.command,Command);else if(typeof registrar?.register==='function')registrar.register(Command);else if(typeof registrar?.add==='function')registrar.add(Command);else throw new TypeError('Console registrar does not support command(), register(), or add().');}return registrar;}
``````

**File**: `src/editor/enterprise/createEditorEnterprise.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { EditorKernel } from './EditorKernel.js';
import { EditorRealtimeGateway } from './realtime/EditorRealtimeGateway.js';
import { PresenceService } from './realtime/PresenceService.js';
import { registerEditorRealtimeRoutes } from './realtime/registerEditorRealtimeRoutes.js';
import { EditorStudioController } from './http/EditorStudioController.js';
import { EditorTelemetry } from './observability/EditorTelemetry.js';

export async function createEditorEnterprise({documents,transactions,comments=null,workflow=null,authorize=async()=>true,events=null,metrics=null,extensions=[],presence=null,view=null,config={}}={}){
 if(!documents||!transactions)throw new TypeError('Editor Enterprise requires documents and transactions services.');
 const telemetry=new EditorTelemetry({sink:metrics});const kernel=new EditorKernel({extensions,context:{documents,transactions,events,telemetry,config}});await kernel.boot();
 const presenceService=presence??new PresenceService({events});const gateway=new EditorRealtimeGateway({documents,transactions,presence:presenceService,comments,workflow,authorize,events,telemetry});
 const controller=new EditorStudioController({documents,view,authorize,config});
 return Object.freeze({kernel,gateway,controller,presence:presenceService,telemetry,registerRealtime:(router,options)=>registerEditorRealtimeRoutes(router,gateway,options),async shutdown(){await kernel.shutdown();}});
}
``````

**File**: `src/editor/enterprise/export/MarkdownExporter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const ESCAPE = /([\\`*_[\]<>#+.!|~-])/g;
const escapeText = (value) => String(value ?? '').replace(ESCAPE, '\\$1');
const safeUrl = (url) => {
  try {
    const value = new URL(String(url), 'https://rawnode.invalid');
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(value.protocol) ? String(url) : '#';
  } catch {
    return '#';
  }
};

function applyMarks(text, marks = []) {
  let output = escapeText(text);
  for (const mark of marks) {
    const type = typeof mark === 'string' ? mark : mark.type;
    if (type === 'bold') output = `**${output}**`;
    else if (type === 'italic') output = `*${output}*`;
    else if (type === 'strike') output = `~~${output}~~`;
    else if (type === 'code') output = '`' + String(text ?? '').replace(/`/g, '\\`') + '`';
    else if (type === 'link') output = `[${output}](${safeUrl(mark.attrs?.href)})`;
  }
  return output;
}

export class MarkdownExporter {
  constructor({ unknownBlock = 'comment' } = {}) {
    this.unknownBlock = unknownBlock;
  }

  export(document) {
    return (document.blocks ?? []).map((block) => this.block(block, 0)).filter(Boolean).join('\n\n').trim() + '\n';
  }

  block(block, depth = 0) {
    const text = applyMarks(block.text ?? '', block.marks ?? []);
    const children = () => (block.children ?? []).map((child) => this.block(child, depth + 1)).filter(Boolean).join('\n\n');
    switch (block.type) {
      case 'paragraph': return text;
      case 'heading': return `${'#'.repeat(Math.max(1, Math.min(6, block.attrs?.level ?? 2)))} ${text}`;
      case 'blockquote': return (text || children()).split('\n').map((line) => `> ${line}`).join('\n');
      case 'codeBlock': return '```' + String(block.attrs?.language ?? '') + '\n' + String(block.text ?? '') + '\n```';
      case 'bulletList': return (block.children ?? []).map((child) => `- ${this.block(child, depth + 1)}`).join('\n');
      case 'orderedList': return (block.children ?? []).map((child, index) => `${(block.attrs?.start ?? 1) + index}. ${this.block(child, depth + 1)}`).join('\n');
      case 'listItem': return text || children();
      case 'taskItem': return `[${block.attrs?.checked ? 'x' : ' '}] ${text || children()}`;
      case 'image': {
        const title = block.attrs?.title ? ` "${String(block.attrs.title).replace(/"/g, '\\"')}"` : '';
        return `![${escapeText(block.attrs?.alt ?? '')}](${safeUrl(block.attrs?.src)}${title})`;
      }
      case 'horizontalRule': return '---';
      case 'hardBreak': return '  \n';
      case 'callout': return `> **${escapeText(block.attrs?.title ?? block.attrs?.tone ?? 'Note')}**\n> ${(children() || text).replace(/\n/g, '\n> ')}`;
      case 'details': return `<details>\n<summary>${escapeText(block.attrs?.summary ?? 'Details')}</summary>\n\n${children()}\n\n</details>`;
      case 'table': return this.table(block);
      case 'tableRow':
      case 'tableCell': return children() || text;
      default:
        return this.unknownBlock === 'text'
          ? (text || children())
          : `<!-- Unsupported RawNode Editor block: ${String(block.type).replace(/--/g, '')} -->`;
    }
  }

  table(block) {
    const rows = block.children ?? [];
    if (!rows.length) return '';
    const values = rows.map((row) => (row.children ?? []).map((cell) => String(cell.text ?? '').replace(/\|/g, '\\|')));
    const width = Math.max(...values.map((row) => row.length));
    const head = values[0].slice();
    while (head.length < width) head.push('');
    const separator = Array(width).fill('---');
    const line = (row) => `| ${row.concat(Array(Math.max(0, width - row.length)).fill('')).join(' | ')} |`;
    return [line(head), line(separator), ...values.slice(1).map(line)].join('\n');
  }
}
``````

**File**: `src/editor/enterprise/extensions/ExtensionRegistry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const NAME=/^[a-z][a-z0-9]*(?:[._/-][a-z0-9]+)*$/i;

export class EditorExtensionError extends Error {
  constructor(message, details = undefined) {
    super(message); this.name='EditorExtensionError'; this.code='ERR_EDITOR_EXTENSION'; this.details=details;
  }
}

function normalizeList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new EditorExtensionError('Extension collection must be an array.');
  return value;
}

function normalizeExtension(extension) {
  if (!extension || typeof extension!=='object') throw new EditorExtensionError('Extension must be an object.');
  const name=String(extension.name??'').trim();
  if (!NAME.test(name)) throw new EditorExtensionError(`Invalid extension name "${name}".`);
  return Object.freeze({
    name,
    version:String(extension.version??'0.0.0'),
    priority:Number.isFinite(extension.priority)?extension.priority:100,
    dependencies:Object.freeze(normalizeList(extension.dependencies).map(String)),
    optionalDependencies:Object.freeze(normalizeList(extension.optionalDependencies).map(String)),
    nodes:Object.freeze(normalizeList(extension.nodes)),
    marks:Object.freeze(normalizeList(extension.marks)),
    commands:Object.freeze(normalizeList(extension.commands)),
    keymaps:Object.freeze(normalizeList(extension.keymaps)),
    inputRules:Object.freeze(normalizeList(extension.inputRules)),
    serializers:Object.freeze(normalizeList(extension.serializers)),
    renderers:Object.freeze(normalizeList(extension.renderers)),
    hooks:Object.freeze({ ...(extension.hooks??{}) }),
    capabilities:Object.freeze(normalizeList(extension.capabilities).map(String)),
    setup:typeof extension.setup==='function'?extension.setup:null,
    teardown:typeof extension.teardown==='function'?extension.teardown:null,
    source:extension,
  });
}

function topoSort(extensions) {
  const byName=new Map(extensions.map((x)=>[x.name,x]));
  const temporary=new Set(); const permanent=new Set(); const result=[];
  const visit=(extension,path=[])=>{
    if (permanent.has(extension.name)) return;
    if (temporary.has(extension.name)) throw new EditorExtensionError('Extension dependency cycle.',{cycle:[...path,extension.name]});
    temporary.add(extension.name);
    for (const depName of extension.dependencies) {
      const dep=byName.get(depName);
      if (!dep) throw new EditorExtensionError(`Extension "${extension.name}" requires missing extension "${depName}".`);
      visit(dep,[...path,extension.name]);
    }
    temporary.delete(extension.name); permanent.add(extension.name); result.push(extension);
  };
  [...extensions].sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name)).forEach((x)=>visit(x));
  return result;
}

function compileNamed(items, kind, owners) {
  const map=new Map();
  for (const [owner,list] of items) {
    for (const value of list) {
      if (!value || typeof value!=='object' || typeof value.name!=='string') {
        throw new EditorExtensionError(`${kind} contributions require a name.`,{owner});
      }
      if (map.has(value.name)) throw new EditorExtensionError(`Duplicate ${kind} "${value.name}".`,{owners:[owners.get(`${kind}:${value.name}`),owner]});
      map.set(value.name,Object.freeze({ ...value, extension:owner })); owners.set(`${kind}:${value.name}`,owner);
    }
  }
  return map;
}

export class ExtensionRegistry {
  #extensions=new Map(); #snapshot=null; #setups=[];

  register(extension) {
    if (this.#snapshot) throw new EditorExtensionError('Extension registry is compiled and immutable.');
    const normalized=normalizeExtension(extension);
    if (this.#extensions.has(normalized.name)) throw new EditorExtensionError(`Extension "${normalized.name}" is already registered.`);
    this.#extensions.set(normalized.name,normalized); return this;
  }

  registerMany(extensions) { for (const extension of extensions) this.register(extension); return this; }

  has(name) { return this.#extensions.has(name); }

  compile(context = {}) {
    if (this.#snapshot) return this.#snapshot;
    const ordered=topoSort([...this.#extensions.values()]);
    const owners=new Map();
    const collect=(field)=>ordered.map((x)=>[x.name,x[field]]);
    const hooks=new Map();
    for (const extension of ordered) for (const [name,hook] of Object.entries(extension.hooks)) {
      if (typeof hook!=='function') throw new EditorExtensionError(`Hook "${name}" from "${extension.name}" must be a function.`);
      const list=[...(hooks.get(name)??[])]; list.push({extension:extension.name,handler:hook}); hooks.set(name,Object.freeze(list));
    }
    const capabilities=new Map();
    for (const extension of ordered) for (const capability of extension.capabilities) {
      const list=[...(capabilities.get(capability)??[])]; list.push(extension.name); capabilities.set(capability,Object.freeze(list));
    }
    const snapshot={
      extensions:new Map(ordered.map((x)=>[x.name,x])),
      nodes:compileNamed(collect('nodes'),'node',owners),
      marks:compileNamed(collect('marks'),'mark',owners),
      commands:compileNamed(collect('commands'),'command',owners),
      serializers:compileNamed(collect('serializers'),'serializer',owners),
      renderers:compileNamed(collect('renderers'),'renderer',owners),
      keymaps:Object.freeze(ordered.flatMap((x)=>x.keymaps.map((item)=>Object.freeze({...item,extension:x.name})))),
      inputRules:Object.freeze(ordered.flatMap((x)=>x.inputRules.map((item)=>Object.freeze({...item,extension:x.name})))),
      hooks,
      capabilities,
      async invokeHook(name,payload,hookContext=context) {
        let value=payload;
        for (const entry of hooks.get(name)??[]) {
          const next=await entry.handler(value,hookContext);
          if (next!==undefined) value=next;
        }
        return value;
      },
    };
    this.#snapshot=Object.freeze(snapshot);
    for (const extension of ordered) if (extension.setup) this.#setups.push(Promise.resolve(extension.setup({ ...context, registry:this.#snapshot })));
    return this.#snapshot;
  }

  async ready() { await Promise.all(this.#setups); return this.#snapshot; }

  async teardown(context={}) {
    const ordered=[...this.#extensions.values()].reverse();
    for (const extension of ordered) if (extension.teardown) await extension.teardown(context);
    this.#setups=[];
  }
}
``````

**File**: `src/editor/enterprise/extensions/core.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const node=(name,group,extra={})=>Object.freeze({name,group,...extra});
const mark=(name,extra={})=>Object.freeze({name,...extra});

export const coreEditorExtension=Object.freeze({
  name:'rawnode.core', version:'3.0.0', priority:0,
  capabilities:['document','text','nested-blocks','safe-rendering'],
  nodes:[
    node('paragraph','text',{text:true}), node('heading','text',{text:true,attrs:{level:{default:2,min:1,max:6}}}),
    node('blockquote','container',{children:true}), node('codeBlock','text',{text:true,attrs:{language:{default:null}}}),
    node('bulletList','container',{children:true}), node('orderedList','container',{children:true,attrs:{start:{default:1}}}),
    node('listItem','container',{children:true}), node('taskList','container',{children:true}),
    node('taskItem','container',{children:true,attrs:{checked:{default:false}}}), node('table','container',{children:true}),
    node('tableRow','container',{children:true}), node('tableCell','container',{children:true,attrs:{header:{default:false},colspan:{default:1},rowspan:{default:1}}}),
    node('image','atom',{attrs:{src:{required:true},alt:{default:''},title:{default:''},width:{default:null},height:{default:null}}}),
    node('embed','atom',{attrs:{provider:{required:true},url:{required:true},data:{default:{}}}}),
    node('horizontalRule','atom'), node('hardBreak','atom'), node('callout','container',{children:true,attrs:{tone:{default:'info'},title:{default:''}}}),
    node('columns','container',{children:true}), node('column','container',{children:true,attrs:{width:{default:null}}}),
    node('details','container',{children:true,attrs:{summary:{default:'Details'},open:{default:false}}}),
  ],
  marks:[
    mark('bold'),mark('italic'),mark('underline'),mark('strike'),mark('code'),mark('highlight',{attrs:{color:{default:null}}}),
    mark('link',{attrs:{href:{required:true},title:{default:null},target:{default:null},rel:{default:'noopener noreferrer'}}}),
    mark('subscript'),mark('superscript'),
  ],
  commands:[
    {name:'undo',execute:({history})=>history?.undo?.()}, {name:'redo',execute:({history})=>history?.redo?.()},
    {name:'save',async execute({editor}){return editor?.save?.();}},
    {name:'toggleBold',execute:({editor})=>editor?.commands?.toggleMark?.('bold')},
    {name:'toggleItalic',execute:({editor})=>editor?.commands?.toggleMark?.('italic')},
  ],
});
``````

**File**: `src/editor/enterprise/extensions/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './ExtensionRegistry.js';
export * from './core.js';
``````

**File**: `src/editor/enterprise/http/EditorStudioController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class EditorStudioController{
 constructor({documents,view=null,authorize=async()=>true,config={}}={}){if(!documents)throw new TypeError('EditorStudioController requires a documents service.');this.documents=documents;this.view=view;this.authorize=authorize;this.config=config;}
 async show(request,response){
  const documentId=request?.params?.documentId??request?.param?.('documentId');const actor=request?.user??request?.auth?.user??null;
  if(!documentId)return this.#error(response,400,'Document id is required.');if(!await this.authorize('editor.read',actor,{documentId}))return this.#error(response,403,'Forbidden');
  const document=await this.documents.get(documentId);if(!document)return this.#error(response,404,'Document not found.');
  const data={documentId,title:document.title??'Untitled',document,editorConfig:this.#publicConfig()};
  this.#headers(response);
  if(typeof response?.view==='function')return response.view(this.config.view??'editor.studio',data);
  if(typeof this.view?.render==='function'){const html=await this.view.render(this.config.view??'editor.studio',data);return response?.html?.(html)??html;}
  throw new Error('RawNode View is required to render Editor Studio.');
 }
 async create(request,response){
  const actor=request?.user??request?.auth?.user??null;if(!await this.authorize('editor.create',actor,request?.body??{}))return this.#error(response,403,'Forbidden');
  const document=await this.documents.create({...request.body,createdBy:actor?.id??actor?.userId??null});return response?.status?.(201)?.json?.({data:document})??{data:document};
 }
 #publicConfig(){const {realtime=true,comments=true,workflow=true,autosave=1500,maxDocumentBytes=5_000_000}=this.config;return{protocol:3,realtime,comments,workflow,autosave,maxDocumentBytes};}
 #headers(response){response?.setHeader?.('X-Content-Type-Options','nosniff');response?.setHeader?.('Referrer-Policy','strict-origin-when-cross-origin');response?.setHeader?.('Permissions-Policy','camera=(), microphone=(), geolocation=()');}
 #error(response,status,message){if(typeof response?.status==='function'){const result=response.status(status);return result?.json?.({error:{status,message}})??result?.send?.(message);}return{status,error:message};}
}
``````

**File**: `src/editor/enterprise/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export function editorEnterpriseImportMap({base='/assets/js/editor'}={}){
 const root=base.replace(/\/$/,'');return Object.freeze({
  '#editor/enterprise':`${root}/enterprise/index.js`,
  '#editor/studio':`${root}/studio/index.js`,
  '#editor/app':`${root}/studio/app.js`,
 });
}
export function mergeEditorImportMap(importMap={},options={}){return{...importMap,imports:{...(importMap.imports??{}),...editorEnterpriseImportMap(options)}};}
``````

**File**: `src/editor/enterprise/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './EditorKernel.js';
export * from './createEditorEnterprise.js';
export * from './model/index.js';
export * from './extensions/index.js';
export * from './collaboration/index.js';
export * from './workflow/EditorialWorkflow.js';
export * from './protocol/EditorProtocol.js';
export * from './export/MarkdownExporter.js';
export * from './security/SafeRendering.js';
export * from './observability/EditorTelemetry.js';
export * from './realtime/index.js';
export * from './http/EditorStudioController.js';
export * from './providers/EditorStudioServiceProvider.js';
export * from './importmap.js';
export * from './console/index.js';
export * from './testing/index.js';
``````

**File**: `src/editor/enterprise/model/DocumentTree.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
/**
 * Immutable utilities for RawNode Editor protocol-v3 documents.
 *
 * A document owns a top-level `blocks` array. Any block may own nested
 * `children`. Identity is ID based; numeric indexes are never persisted as
 * collaboration identities.
 */
const BLOCK_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;

export class EditorDocumentError extends Error {
  constructor(message, details = undefined) {
    super(message);
    this.name = 'EditorDocumentError';
    this.code = 'ERR_EDITOR_DOCUMENT';
    this.details = details;
  }
}

export function cloneValue(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === 'object') {
    const out = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
    for (const [key, item] of Object.entries(value)) out[key] = cloneValue(item);
    return out;
  }
  return value;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function createDocument(input = {}) {
  const doc = {
    version: Number.isSafeInteger(input.version) ? input.version : 3,
    id: input.id ?? null,
    title: typeof input.title === 'string' ? input.title : '',
    blocks: Array.isArray(input.blocks) ? cloneValue(input.blocks) : [],
    meta: input.meta && typeof input.meta === 'object' ? cloneValue(input.meta) : {},
  };
  assertDocument(doc);
  return deepFreeze(doc);
}

export function assertDocument(document, { maxDepth = 64, maxBlocks = 100_000 } = {}) {
  if (!document || typeof document !== 'object') {
    throw new EditorDocumentError('Document must be an object.');
  }
  if (!Array.isArray(document.blocks)) {
    throw new EditorDocumentError('Document.blocks must be an array.');
  }

  const ids = new Set();
  let count = 0;
  const stack = document.blocks.map((block) => ({ block, depth: 0 })).reverse();
  while (stack.length) {
    const { block, depth } = stack.pop();
    count += 1;
    if (count > maxBlocks) throw new EditorDocumentError('Document exceeds block limit.', { maxBlocks });
    if (depth > maxDepth) throw new EditorDocumentError('Document exceeds nesting limit.', { maxDepth });
    assertBlock(block);
    if (ids.has(block.id)) throw new EditorDocumentError(`Duplicate block id "${block.id}".`, { id: block.id });
    ids.add(block.id);
    if (block.children !== undefined) {
      if (!Array.isArray(block.children)) {
        throw new EditorDocumentError(`Block "${block.id}" children must be an array.`);
      }
      for (let index = block.children.length - 1; index >= 0; index -= 1) {
        stack.push({ block: block.children[index], depth: depth + 1 });
      }
    }
  }
  return document;
}

export function assertBlock(block) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    throw new EditorDocumentError('Each block must be an object.');
  }
  if (typeof block.id !== 'string' || !BLOCK_ID.test(block.id)) {
    throw new EditorDocumentError('Block.id must be a stable, URL-safe identifier.', { id: block.id });
  }
  if (typeof block.type !== 'string' || !block.type.trim()) {
    throw new EditorDocumentError(`Block "${block.id}" must have a type.`);
  }
  if (block.attrs !== undefined && (!block.attrs || typeof block.attrs !== 'object' || Array.isArray(block.attrs))) {
    throw new EditorDocumentError(`Block "${block.id}" attrs must be an object.`);
  }
  if (block.text !== undefined && typeof block.text !== 'string') {
    throw new EditorDocumentError(`Block "${block.id}" text must be a string.`);
  }
  if (block.marks !== undefined && !Array.isArray(block.marks)) {
    throw new EditorDocumentError(`Block "${block.id}" marks must be an array.`);
  }
  return block;
}

export function *walkBlocks(documentOrBlocks) {
  const roots = Array.isArray(documentOrBlocks) ? documentOrBlocks : documentOrBlocks?.blocks;
  if (!Array.isArray(roots)) return;
  const stack = roots.map((block, index) => ({ block, parentId: null, index, depth: 0 })).reverse();
  while (stack.length) {
    const entry = stack.pop();
    yield entry;
    const children = entry.block.children;
    if (!Array.isArray(children)) continue;
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ block: children[index], parentId: entry.block.id, index, depth: entry.depth + 1 });
    }
  }
}

export function findBlock(document, blockId) {
  for (const entry of walkBlocks(document)) if (entry.block.id === blockId) return entry;
  return null;
}

function rewriteChildren(blocks, targetId, transform) {
  let changed = false;
  const next = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === targetId) {
      const replacement = transform(block, index);
      if (replacement === null) changed = true;
      else if (Array.isArray(replacement)) { next.push(...replacement); changed = true; }
      else { next.push(replacement); changed ||= replacement !== block; }
      continue;
    }
    if (Array.isArray(block.children)) {
      const nested = rewriteChildren(block.children, targetId, transform);
      if (nested.changed) {
        next.push({ ...block, children: nested.blocks });
        changed = true;
        continue;
      }
    }
    next.push(block);
  }
  return { blocks: changed ? next : blocks, changed };
}

export function updateBlock(document, blockId, updater) {
  if (typeof updater !== 'function') throw new TypeError('updater must be a function.');
  const result = rewriteChildren(document.blocks, blockId, (block) => {
    const updated = updater(cloneValue(block));
    if (!updated || updated.id !== block.id) throw new EditorDocumentError('Block updates must preserve identity.');
    assertBlock(updated);
    return updated;
  });
  if (!result.changed) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

export function removeBlock(document, blockId) {
  const result = rewriteChildren(document.blocks, blockId, () => null);
  if (!result.changed) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

function insertInto(blocks, parentId, index, block) {
  const bounded = Math.max(0, Math.min(Number.isSafeInteger(index) ? index : blocks.length, blocks.length));
  if (parentId === null || parentId === undefined) {
    const next=blocks.slice(); next.splice(bounded,0,block); return { blocks: next, changed: true };
  }
  return rewriteChildren(blocks, parentId, (parent) => {
    const children=Array.isArray(parent.children)?parent.children:[];
    const at=Math.max(0,Math.min(Number.isSafeInteger(index)?index:children.length,children.length));
    const next=children.slice(); next.splice(at,0,block);
    return { ...parent, children: next };
  });
}

export function insertBlock(document, { parentId = null, index, block }) {
  assertBlock(block);
  if (findBlock(document, block.id)) throw new EditorDocumentError(`Block "${block.id}" already exists.`);
  const copy=cloneValue(block);
  const result=insertInto(document.blocks,parentId,index,copy);
  if (!result.changed) throw new EditorDocumentError(`Unknown parent block "${parentId}".`, { parentId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

export function moveBlock(document, blockId, { parentId = null, index } = {}) {
  const entry=findBlock(document,blockId);
  if (!entry) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  if (parentId === blockId) throw new EditorDocumentError('A block cannot be its own parent.');
  const descendants=new Set();
  for (const nested of walkBlocks(entry.block.children ?? [])) descendants.add(nested.block.id);
  if (parentId && descendants.has(parentId)) throw new EditorDocumentError('A block cannot be moved into its descendant.');
  const without=removeBlock(document,blockId);
  return insertBlock(without,{parentId,index,block:entry.block});
}

export function mapBlocks(document, mapper) {
  if (typeof mapper !== 'function') throw new TypeError('mapper must be a function.');
  const visit=(blocks,parentId=null,depth=0)=>blocks.map((block,index)=>{
    const withChildren=Array.isArray(block.children)
      ? { ...block, children: visit(block.children,block.id,depth+1) }
      : block;
    const next=mapper(withChildren,{parentId,index,depth});
    if (!next) throw new EditorDocumentError('mapBlocks() may not return an empty block.');
    assertBlock(next); return next;
  });
  const next={...document,blocks:visit(document.blocks)};
  assertDocument(next); return deepFreeze(next);
}

export function flattenDocument(document) {
  return Array.from(walkBlocks(document), ({ block, parentId, index, depth }) => ({ block, parentId, index, depth }));
}
``````

**File**: `src/editor/enterprise/model/EditorTransaction.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { deepFreeze, insertBlock, moveBlock, removeBlock, updateBlock } from './DocumentTree.js';

export class EditorTransactionError extends Error {
  constructor(message, details = undefined) {
    super(message);
    this.name = 'EditorTransactionError';
    this.code = 'ERR_EDITOR_TRANSACTION';
    this.details = details;
  }
}

const OPERATIONS = new Set(['block.insert', 'block.remove', 'block.move', 'block.update', 'text.replace', 'document.meta']);

function freezeOperation(operation) {
  if (!operation || typeof operation !== 'object') throw new EditorTransactionError('Operation must be an object.');
  if (!OPERATIONS.has(operation.type)) throw new EditorTransactionError(`Unsupported operation "${operation.type}".`);
  return deepFreeze({ ...operation });
}

export class EditorTransaction {
  #operations;
  #meta;

  constructor({ id, baseVersion = 0, clientId = null, userId = null, timestamp = Date.now(), operations = [], meta = {} } = {}) {
    if (typeof id !== 'string' || !id) throw new EditorTransactionError('Transaction id is required.');
    if (!Number.isSafeInteger(baseVersion) || baseVersion < 0) throw new EditorTransactionError('baseVersion must be a non-negative integer.');
    this.id = id;
    this.baseVersion = baseVersion;
    this.clientId = clientId;
    this.userId = userId;
    this.timestamp = timestamp;
    this.#operations = Object.freeze(operations.map(freezeOperation));
    this.#meta = deepFreeze({ ...meta });
    Object.freeze(this);
  }

  get operations() { return this.#operations; }
  get meta() { return this.#meta; }

  append(operation) {
    return new EditorTransaction({ ...this.toJSON(), operations: [...this.#operations, operation] });
  }

  withMeta(key, value) {
    return new EditorTransaction({ ...this.toJSON(), meta: { ...this.#meta, [key]: value } });
  }

  apply(document) {
    let next=document;
    for (const operation of this.#operations) next=applyEditorOperation(next,operation);
    return next;
  }

  toJSON() {
    return {
      id: this.id, baseVersion: this.baseVersion, clientId: this.clientId, userId: this.userId,
      timestamp: this.timestamp, operations: this.#operations, meta: this.#meta,
    };
  }

  static from(value) { return value instanceof EditorTransaction ? value : new EditorTransaction(value); }
}

export function applyEditorOperation(document, operation) {
  switch (operation.type) {
    case 'block.insert':
      return insertBlock(document,{parentId:operation.parentId??null,index:operation.index,block:operation.block});
    case 'block.remove':
      return removeBlock(document,operation.blockId);
    case 'block.move':
      return moveBlock(document,operation.blockId,{parentId:operation.parentId??null,index:operation.index});
    case 'block.update':
      return updateBlock(document,operation.blockId,(block)=>({ ...block, ...operation.patch, id:block.id }));
    case 'text.replace':
      return updateBlock(document,operation.blockId,(block)=>{
        const text=typeof block.text==='string'?block.text:'';
        const from=Math.max(0,Math.min(operation.from??0,text.length));
        const to=Math.max(from,Math.min(operation.to??from,text.length));
        return { ...block, text:text.slice(0,from)+String(operation.text??'')+text.slice(to) };
      });
    case 'document.meta':
      return deepFreeze({ ...document, meta:{ ...(document.meta??{}), ...(operation.patch??{}) } });
    default:
      throw new EditorTransactionError(`Unsupported operation "${operation.type}".`);
  }
}
``````

**File**: `src/editor/enterprise/model/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './DocumentTree.js';
export * from './EditorTransaction.js';
``````

**File**: `src/editor/enterprise/observability/EditorTelemetry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { performance } from 'node:perf_hooks';
export class EditorTelemetry{
 #counters=new Map();#histograms=new Map();
 constructor({sink=null,prefix='rawnode_editor'}={}){this.sink=sink;this.prefix=prefix;}
 increment(name,value=1,labels={}){const key=this.#key(name,labels);this.#counters.set(key,(this.#counters.get(key)??0)+value);this.sink?.counter?.(`${this.prefix}_${name}`,value,labels);}
 observe(name,value,labels={}){const key=this.#key(name,labels);const row=this.#histograms.get(key)??{count:0,sum:0,min:Infinity,max:-Infinity};row.count++;row.sum+=value;row.min=Math.min(row.min,value);row.max=Math.max(row.max,value);this.#histograms.set(key,row);this.sink?.observe?.(`${this.prefix}_${name}`,value,labels);}
 async measure(name,operation,labels={}){const start=performance.now();try{const result=await operation();this.observe(`${name}_milliseconds`,performance.now()-start,{...labels,status:'ok'});return result;}catch(error){this.increment(`${name}_errors_total`,1,{...labels,code:error?.code??'unknown'});this.observe(`${name}_milliseconds`,performance.now()-start,{...labels,status:'error'});throw error;}}
 snapshot(){return{counters:Object.fromEntries(this.#counters),histograms:Object.fromEntries(this.#histograms),timestamp:Date.now()};}
 prometheus(){const lines=[];for(const[key,value]of this.#counters)lines.push(`${this.prefix}_${key} ${value}`);for(const[key,row]of this.#histograms){lines.push(`${this.prefix}_${key}_count ${row.count}`,`${this.prefix}_${key}_sum ${row.sum}`,`${this.prefix}_${key}_min ${Number.isFinite(row.min)?row.min:0}`,`${this.prefix}_${key}_max ${Number.isFinite(row.max)?row.max:0}`);}return lines.join('\n')+'\n';}
 #key(name,labels){const suffix=Object.entries(labels).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}_${String(v).replace(/\W+/g,'_')}`).join('__');return suffix?`${name}__${suffix}`:name;}
}
``````

**File**: `src/editor/enterprise/protocol/EditorProtocol.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { createDocument } from '../model/DocumentTree.js';
export const EDITOR_PROTOCOL_VERSION=3;
export const EDITOR_PROTOCOL_MIN_READABLE_VERSION=1;

export class EditorProtocolError extends Error{
 constructor(message,details={}){super(message);this.name='EditorProtocolError';this.code='ERR_EDITOR_PROTOCOL';this.details=details;}
}

function v1toV2(value){
 const blocks=Array.isArray(value.blocks)?value.blocks:(Array.isArray(value.content)?value.content:[]);
 return {...value,version:2,blocks:blocks.map((block,index)=>({id:block.id??`legacy-${index}`,type:block.type??'paragraph',text:block.text??block.content??'',attrs:block.attrs??{}}))};
}
function v2toV3(value){
 const normalize=(blocks,parent='root')=>(blocks??[]).map((block,index)=>({
  ...block,id:block.id??`${parent}-${index}`,type:block.type??'paragraph',
  ...(Array.isArray(block.children)?{children:normalize(block.children,block.id??`${parent}-${index}`)}:{}),
 }));
 return {...value,version:3,blocks:normalize(value.blocks),meta:{...(value.meta??{}),migratedFrom:value.version??2}};
}
export function migrateEditorDocument(input,target=EDITOR_PROTOCOL_VERSION){
 if(!input||typeof input!=='object')throw new EditorProtocolError('Protocol payload must be an object.');
 let value={...input};let version=Number.isSafeInteger(value.version)?value.version:1;
 if(version<EDITOR_PROTOCOL_MIN_READABLE_VERSION||version>target)throw new EditorProtocolError(`Unsupported editor protocol version ${version}.`,{version,target});
 if(version===1){value=v1toV2(value);version=2;}
 if(version===2&&target>=3){value=v2toV3(value);version=3;}
 return createDocument(value);
}
export function createProtocolEnvelope(type,payload,{requestId=null,documentId=null,version=EDITOR_PROTOCOL_VERSION}={}){
 if(typeof type!=='string'||!type)throw new EditorProtocolError('Envelope type is required.');
 return Object.freeze({protocol:'rawnode.editor',version,type,requestId,documentId,payload,timestamp:Date.now()});
}
export function assertProtocolEnvelope(value){
 if(value?.protocol!=='rawnode.editor')throw new EditorProtocolError('Invalid editor protocol identifier.');
 if(!Number.isSafeInteger(value.version)||value.version<1||value.version>EDITOR_PROTOCOL_VERSION)throw new EditorProtocolError('Unsupported protocol envelope version.');
 if(typeof value.type!=='string'||!value.type)throw new EditorProtocolError('Protocol envelope type is required.');
 return value;
}
``````

**File**: `src/editor/enterprise/providers/EditorStudioServiceProvider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { createEditorEnterprise } from '../createEditorEnterprise.js';
import { editorEnterpriseImportMap } from '../importmap.js';

const TOKENS=Object.freeze({
 enterprise:'rawnode.editor.enterprise',documents:'rawnode.editor.documents',transactions:'rawnode.editor.transactions',comments:'rawnode.editor.comments',workflow:'rawnode.editor.workflow',authorize:'rawnode.editor.authorize',events:'rawnode.events',metrics:'rawnode.metrics',view:'rawnode.view',httpRouter:'rawnode.routes.http',wsRouter:'rawnode.routes.ws',config:'config.editor',extensions:'rawnode.editor.extensions',importmap:'rawnode.view.importmap',
});
function target(app){return app?.container??app;}
async function resolve(app,token,fallback=undefined){const c=target(app);for(const method of['make','resolve','get'])if(typeof c?.[method]==='function'){try{const value=await c[method](token);if(value!==undefined)return value;}catch{}}return fallback;}
function singleton(app,token,factory){const c=target(app);if(typeof c?.singleton==='function')return c.singleton(token,factory);if(typeof c?.bind==='function')return c.bind(token,factory,{scope:'singleton'});if(typeof c?.set==='function')return c.set(token,factory);return undefined;}

/** Additive provider; the existing EditorServiceProvider remains authoritative. */
export class EditorStudioServiceProvider{
 constructor(app){this.app=app;this.runtime=null;this.config=null;}
 async register(){
  singleton(this.app,TOKENS.enterprise,async()=>this.#create());
  for(const alias of['editor.enterprise','editor.studio']){const c=target(this.app);c?.alias?.(TOKENS.enterprise,alias);}
 }
 async boot(){
  this.runtime=await resolve(this.app,TOKENS.enterprise)??await this.#create();this.config=await resolve(this.app,TOKENS.config,{});
  const importmap=await resolve(this.app,TOKENS.importmap,null);
  if(importmap){const entries=editorEnterpriseImportMap({base:this.config?.studio?.assetBase??'/assets/js/editor'});if(typeof importmap.addMany==='function')await importmap.addMany(entries);else if(typeof importmap.merge==='function')await importmap.merge({imports:entries});else if(typeof importmap.add==='function')for(const[alias,target]of Object.entries(entries))await importmap.add(alias,target);else if(importmap.imports&&typeof importmap.imports==='object')Object.assign(importmap.imports,entries);}
  const http=await resolve(this.app,TOKENS.httpRouter);if(http&&this.config?.studio?.enabled!==false){const path=this.config?.studio?.path??'/editor/:documentId';const route=http.get?.(path,(request,response)=>this.runtime.controller.show(request,response));route?.name?.('editor.studio.show');const middleware=this.config?.studio?.middleware??[];if(middleware.length)route?.middleware?.(...middleware);}
  const ws=await resolve(this.app,TOKENS.wsRouter);if(ws&&this.config?.realtime?.enabled!==false)this.runtime.registerRealtime(ws,{namespace:this.config?.realtime?.namespace??'/editor'});
  return this;
 }
 async shutdown(){await this.runtime?.shutdown?.();this.runtime=null;}
 async tearDown(){return this.shutdown();}
 async #create(){
  if(this.runtime)return this.runtime;const [documents,transactions,comments,workflow,authorize,events,metrics,view,extensions,config]=await Promise.all([resolve(this.app,TOKENS.documents),resolve(this.app,TOKENS.transactions),resolve(this.app,TOKENS.comments,null),resolve(this.app,TOKENS.workflow,null),resolve(this.app,TOKENS.authorize,async()=>true),resolve(this.app,TOKENS.events,null),resolve(this.app,TOKENS.metrics,null),resolve(this.app,TOKENS.view,null),resolve(this.app,TOKENS.extensions,[]),resolve(this.app,TOKENS.config,{})]);
  if(!documents||!transactions)throw new Error('Editor Studio requires rawnode.editor.documents and rawnode.editor.transactions bindings from EditorServiceProvider.');
  this.runtime=await createEditorEnterprise({documents,transactions,comments,workflow,authorize,events,metrics,view,extensions,config});return this.runtime;
 }
}
export {TOKENS as EditorEnterpriseTokens};
export default EditorStudioServiceProvider;
``````

**File**: `src/editor/enterprise/realtime/EditorRealtimeGateway.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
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
``````

**File**: `src/editor/enterprise/realtime/PresenceService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class PresenceService{
 #documents=new Map();#connections=new Map();
 constructor({events=null,clock=()=>Date.now(),ttl=45_000}={}){this.events=events;this.clock=clock;this.ttl=ttl;}
 async join({documentId,connectionId,actor,state={}}){const member={connectionId,userId:actor?.id??actor?.userId??null,name:actor?.name??null,state:{...state},joinedAt:this.clock(),updatedAt:this.clock()};const members=this.#documents.get(documentId)??new Map();members.set(connectionId,member);this.#documents.set(documentId,members);this.#connections.set(connectionId,documentId);await this.events?.emit?.('editor.presence.joined',{documentId,member});return member;}
 async update({documentId,connectionId,actor,state={}}){const members=this.#documents.get(documentId)??new Map();const current=members.get(connectionId)??await this.join({documentId,connectionId,actor,state});const member={...current,state:{...current.state,...state},updatedAt:this.clock()};members.set(connectionId,member);this.#documents.set(documentId,members);return member;}
 async leave({documentId,connectionId}){const members=this.#documents.get(documentId);const member=members?.get(connectionId)??null;members?.delete(connectionId);if(members?.size===0)this.#documents.delete(documentId);this.#connections.delete(connectionId);if(member)await this.events?.emit?.('editor.presence.left',{documentId,member});return member;}
 async disconnect({connectionId}){const documentId=this.#connections.get(connectionId);return documentId?this.leave({documentId,connectionId}):null;}
 list(documentId){const cutoff=this.clock()-this.ttl;const members=this.#documents.get(documentId);if(!members)return[];for(const[id,member]of members)if(member.updatedAt<cutoff){members.delete(id);this.#connections.delete(id);}return[...members.values()].map((x)=>({...x,state:{...x.state}}));}
}
``````

**File**: `src/editor/enterprise/realtime/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './EditorRealtimeGateway.js';
export * from './registerEditorRealtimeRoutes.js';
export * from './PresenceService.js';
``````

**File**: `src/editor/enterprise/realtime/registerEditorRealtimeRoutes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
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
``````

**File**: `src/editor/enterprise/security/SafeRendering.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const SAFE_PROTOCOLS=new Set(['http:','https:','mailto:','tel:']);
const DROP_KEYS=/^(?:on|srcdoc$)/i;
const SAFE_ATTR=/^(?:id|class|title|role|tabindex|aria-[\w-]+|data-[\w-]+|href|src|alt|width|height|target|rel|colspan|rowspan|open|checked|type|value|name)$/i;
export function sanitizeEditorUrl(value,{allowDataImages=false,base='https://rawnode.invalid'}={}){
 const input=String(value??'').trim();if(!input)return'';
 if(input.startsWith('#')||input.startsWith('/')||input.startsWith('./')||input.startsWith('../'))return input;
 if(allowDataImages&&/^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(input))return input;
 try{const url=new URL(input,base);return SAFE_PROTOCOLS.has(url.protocol)?input:'';}catch{return'';}
}
export function sanitizeAttributes(attributes={}){
 const result={};for(const[key,value]of Object.entries(attributes)){if(DROP_KEYS.test(key)||!SAFE_ATTR.test(key)||value==null)continue;if((key==='href'||key==='src')&&!sanitizeEditorUrl(value,{allowDataImages:key==='src'}))continue;result[key]=String(value);}
 if(result.target==='_blank')result.rel='noopener noreferrer';return result;
}
export function createSafeElement(document,tag,attributes={},children=[]){
 const SAFE_TAGS=new Set(['p','h1','h2','h3','h4','h5','h6','strong','em','u','s','code','pre','a','ul','ol','li','blockquote','img','hr','br','table','thead','tbody','tr','th','td','aside','div','span','details','summary']);
 const name=SAFE_TAGS.has(String(tag).toLowerCase())?String(tag).toLowerCase():'div';const element=document.createElement(name);
 for(const[key,value]of Object.entries(sanitizeAttributes(attributes)))element.setAttribute(key,value);
 for(const child of Array.isArray(children)?children:[children])element.append(child?.nodeType?child:document.createTextNode(String(child??'')));
 return element;
}
``````

**File**: `src/editor/enterprise/testing/FakeRawSocketClient.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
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
``````

**File**: `src/editor/enterprise/testing/MemoryEditorServices.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { createDocument } from '../model/DocumentTree.js';
import { EditorTransaction } from '../model/EditorTransaction.js';
export class MemoryDocumentService{
 #documents=new Map();
 constructor(documents=[]){for(const value of documents){const doc=createDocument(value);this.#documents.set(doc.id,doc);}}
 async get(id){return this.#documents.get(id)??null;}
 async create(value){const doc=createDocument(value);this.#documents.set(doc.id,doc);return doc;}
 async put(value){const doc=createDocument(value);this.#documents.set(doc.id,doc);return doc;}
}
export class MemoryTransactionService{
 #documents;#history=new Map();
 constructor(documents){this.#documents=documents;}
 async commit(documentId,value){const document=await this.#documents.get(documentId);if(!document)throw new Error('Document not found.');const tx=EditorTransaction.from(value);const next=tx.apply(document);const version=(document.version??0)+1;await this.#documents.put({...next,version});const rows=this.#history.get(documentId)??[];rows.push({...tx.toJSON(),version});this.#history.set(documentId,rows);return{transaction:tx.toJSON(),version};}
 async since(documentId,version){return{transactions:(this.#history.get(documentId)??[]).filter((x)=>x.version>version),version:Math.max(version,...(this.#history.get(documentId)??[]).map((x)=>x.version))};}
}
``````

**File**: `src/editor/enterprise/testing/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './FakeRawSocketClient.js';
export * from './MemoryEditorServices.js';
``````

**File**: `src/editor/enterprise/workflow/EditorialWorkflow.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class WorkflowError extends Error{constructor(message,code='ERR_EDITOR_WORKFLOW',details={}){super(message);this.name='WorkflowError';this.code=code;this.details=details;}}
export const DEFAULT_EDITORIAL_TRANSITIONS=Object.freeze({
 draft:['in_review','archived'],in_review:['draft','approved','changes_requested','archived'],changes_requested:['draft','in_review','archived'],approved:['published','draft','archived'],published:['archived','draft'],archived:['draft'],
});
export class EditorialWorkflow{
 constructor({transitions=DEFAULT_EDITORIAL_TRANSITIONS,authorize=async()=>true,repository=null,events=null,clock=()=>new Date().toISOString()}={}){this.transitions=transitions;this.authorize=authorize;this.repository=repository;this.events=events;this.clock=clock;}
 canTransition(from,to){return (this.transitions[from]??[]).includes(to);}
 async transition(document,{to,actor,reason=null,expectedVersion=null}={}){
  const from=document.workflow?.state??'draft';if(!this.canTransition(from,to))throw new WorkflowError(`Cannot transition from "${from}" to "${to}".`,'ERR_EDITOR_WORKFLOW_TRANSITION',{from,to});
  if(!await this.authorize(`workflow.${to}`,actor,document))throw new WorkflowError('Workflow transition is forbidden.','ERR_EDITOR_WORKFLOW_FORBIDDEN');
  if(expectedVersion!==null&&document.version!==expectedVersion)throw new WorkflowError('Document version changed.','ERR_EDITOR_WORKFLOW_CONFLICT',{expectedVersion,actualVersion:document.version});
  const stamp=this.clock();const entry={from,to,actorId:actor?.id??actor?.userId??null,reason,timestamp:stamp};
  const next={...document,workflow:{state:to,updatedAt:stamp,history:[...(document.workflow?.history??[]),entry]}};
  const saved=this.repository?await this.repository.put(next,{expectedVersion}):next;await this.events?.emit?.('editor.workflow.transitioned',{document:saved,entry});return saved;
 }
}
``````

## Browser Enterprise transport source

```text
├── ClipboardPipeline.js
├── EditorRealtimeClient.js
├── EventHub.js
├── InputController.js
├── NativeWebSocketCompatibilityAdapter.js
├── RawSocketTransport.js
├── SelectionController.js
└── index.js
```

**File**: `src/editor/resources/assets/js/editor/enterprise/ClipboardPipeline.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const TEXT_TYPES=new Set(['text/plain','text/markdown']);
export class ClipboardPipeline{
 constructor({parseHTML=null,parseText=null,serializeHTML=null,serializeText=null,maxBytes=2_000_000}={}){this.parseHTML=parseHTML;this.parseText=parseText;this.serializeHTML=serializeHTML;this.serializeText=serializeText;this.maxBytes=maxBytes;}
 async read(event,context={}){const data=event.clipboardData;if(!data)return null;const html=data.getData('text/html');const text=data.getData('text/plain');if(new Blob([html||text]).size>this.maxBytes)throw new RangeError('Clipboard payload exceeds editor limit.');if(html&&this.parseHTML)return this.parseHTML(html,context);if(this.parseText)return this.parseText(text,context);return{text};}
 async write(event,selection,context={}){const data=event.clipboardData;if(!data)return false;const text=await this.serializeText?.(selection,context)??String(selection?.text??'');const html=await this.serializeHTML?.(selection,context);data.setData('text/plain',text);if(html)data.setData('text/html',html);event.preventDefault();return true;}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/EditorRealtimeClient.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { EventHub } from './EventHub.js';

const protocolEnvelope=(type,payload,{requestId,documentId}={})=>({protocol:'rawnode.editor',version:3,type,payload,requestId:requestId??crypto.randomUUID(),documentId:documentId??null,timestamp:Date.now()});
export class EditorRealtimeClientError extends Error{constructor(message,code='ERR_EDITOR_CLIENT',details={}){super(message);this.name='EditorRealtimeClientError';this.code=code;this.details=details;}}

export class EditorRealtimeClient{
 #transport;#events=new EventHub();#off=[];#queue=[];#draining=false;#destroyed=false;#rejoin=false;
 constructor({transport,documentId,clientId=crypto.randomUUID(),user=null,initialVersion=0,maxPending=256,applyRemote=null,applySnapshot=null,rebase=null,offlineQueue=null}={}){
  if(!transport)throw new TypeError('EditorRealtimeClient requires a transport.');if(!documentId)throw new TypeError('documentId is required.');
  this.#transport=transport;this.documentId=documentId;this.clientId=clientId;this.user=user;this.serverVersion=initialVersion;this.maxPending=maxPending;this.applyRemote=applyRemote;this.applySnapshot=applySnapshot;this.rebase=rebase;this.offlineQueue=offlineQueue;this.status='idle';this.#bind();
 }
 get connected(){return this.#transport.connected;}get pending(){return this.#queue.length+(this.#draining?1:0);}
 on(event,listener){return this.#events.on(event,listener);}
 #bind(){
  const bind=(event,handler)=>this.#off.push(this.#transport.on(event,handler));
  bind('editor:transaction',(value)=>this.#remoteTransaction(value));bind('editor:presence',(value)=>this.#events.emit('presence',value));bind('editor:comment',(value)=>this.#events.emit('comment',value));
  bind('disconnected',(reason)=>{this.status='offline';this.#rejoin=true;this.#events.emit('status',{status:this.status,reason});});
  bind('connected',()=>{if(this.#rejoin)this.join().catch((error)=>this.#events.emit('error',error));});bind('error',(error)=>this.#events.emit('error',error));bind('backpressure',(value)=>this.#events.emit('backpressure',value));
 }
 async connect({presence={}}={}){if(this.#destroyed)throw new EditorRealtimeClientError('Client is destroyed.');this.status='connecting';this.#events.emit('status',{status:this.status});await this.#transport.connect();return this.join({presence});}
 async join({presence={}}={}){
  const reply=await this.#transport.request('editor:join',protocolEnvelope('editor:join',{documentId:this.documentId,presence,version:this.serverVersion},{documentId:this.documentId}));const envelope=reply?.payload?.protocol?reply.payload:reply;
  const data=envelope?.payload??envelope;if(data?.document){this.serverVersion=data.serverVersion??data.document.version??this.serverVersion;await this.applySnapshot?.(data.document);}
  this.status='online';this.#rejoin=false;this.#events.emit('status',{status:this.status});this.#events.emit('joined',data);await this.#restoreOffline();this.#drain();return data;
 }
 submit(transaction){
  if(this.#destroyed)return Promise.reject(new EditorRealtimeClientError('Client is destroyed.'));if(this.pending>=this.maxPending)return Promise.reject(new EditorRealtimeClientError('Editor transaction queue is full.','ERR_EDITOR_BACKPRESSURE',{maxPending:this.maxPending}));
  return new Promise((resolve,reject)=>{this.#queue.push({transaction:{...transaction,clientId:this.clientId,baseVersion:transaction.baseVersion??this.serverVersion},resolve,reject});if(!this.connected||this.status!=='online')this.offlineQueue?.put?.(transaction).catch?.((error)=>this.#events.emit('error',error));this.#events.emit('pending',{count:this.pending});this.#drain();});
 }
 async #drain(){if(this.#draining||this.status!=='online'||!this.connected)return;this.#draining=true;try{while(this.#queue.length&&this.status==='online'&&this.connected){const item=this.#queue.shift();try{const reply=await this.#transport.request('editor:transact',protocolEnvelope('editor:transact',{transaction:item.transaction},{documentId:this.documentId}));const data=reply?.payload??reply;this.serverVersion=data?.documentVersion??data?.version??this.serverVersion+1;await this.offlineQueue?.delete?.(item.transaction.id);item.resolve(data);this.#events.emit('ack',data);}catch(error){if(!this.connected||error?.code==='ERR_EDITOR_ACK_TIMEOUT'){this.#queue.unshift(item);this.status='offline';break;}item.reject(error);this.#events.emit('rejected',{transaction:item.transaction,error});}}}finally{this.#draining=false;this.#events.emit('pending',{count:this.pending});}}
 async #remoteTransaction(envelope){const data=envelope?.payload??envelope;const transaction=data?.transaction;if(!transaction)return;if(transaction.clientId===this.clientId){this.serverVersion=data.documentVersion??this.serverVersion;return;}let remote=transaction;if(this.#queue.length&&this.rebase)remote=await this.rebase(remote,this.#queue.map((x)=>x.transaction));await this.applyRemote?.(remote);this.serverVersion=data.documentVersion??this.serverVersion+1;this.#events.emit('transaction',remote);}
 async sync(){const reply=await this.#transport.request('editor:sync',protocolEnvelope('editor:sync',{version:this.serverVersion},{documentId:this.documentId}));const data=reply?.payload??reply;for(const tx of data?.transactions??[])await this.#remoteTransaction({payload:{transaction:tx,documentVersion:tx.version}});return data;}
 updatePresence(state){if(this.status!=='online')return;return this.#transport.send('editor:presence',protocolEnvelope('editor:presence',{state},{documentId:this.documentId}));}
 async comment(action,input={}){return this.#transport.request('editor:comment',protocolEnvelope('editor:comment',{action,...input},{documentId:this.documentId}));}
 async #restoreOffline(){const rows=await this.offlineQueue?.list?.(this.documentId);if(!Array.isArray(rows))return;for(const transaction of rows)if(!this.#queue.some((x)=>x.transaction.id===transaction.id))this.#queue.push({transaction,resolve:()=>{},reject:(e)=>this.#events.emit('error',e)});}
 async disconnect(){if(this.status==='online')await this.#transport.request('editor:leave',protocolEnvelope('editor:leave',{documentId:this.documentId},{documentId:this.documentId})).catch(()=>{});await this.#transport.disconnect();this.status='closed';}
 async destroy(){if(this.#destroyed)return;this.#destroyed=true;await this.disconnect().catch(()=>{});for(const off of this.#off.splice(0))off?.();this.#transport.destroy?.();for(const item of this.#queue.splice(0))item.reject(new EditorRealtimeClientError('Client was destroyed.'));this.#events.clear();}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/EventHub.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class EventHub{
 #listeners=new Map();
 on(event,listener){if(typeof listener!=='function')throw new TypeError('listener must be a function.');const set=this.#listeners.get(event)??new Set();set.add(listener);this.#listeners.set(event,set);return()=>this.off(event,listener);}
 once(event,listener){const off=this.on(event,(...args)=>{off();listener(...args);});return off;}
 off(event,listener){const set=this.#listeners.get(event);set?.delete(listener);if(set?.size===0)this.#listeners.delete(event);}
 emit(event,...args){for(const listener of [...(this.#listeners.get(event)??[])]){try{listener(...args);}catch(error){queueMicrotask(()=>{throw error;});}}}
 clear(){this.#listeners.clear();}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/InputController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class EditorInputController{
 constructor(root,{dispatch,clipboard=null,selection=null,keymap=new Map(),readOnly=false}={}){if(!root)throw new TypeError('EditorInputController requires a root.');if(typeof dispatch!=='function')throw new TypeError('dispatch must be a function.');this.root=root;this.dispatch=dispatch;this.clipboard=clipboard;this.selection=selection;this.keymap=keymap;this.readOnly=readOnly;this.composing=false;this.abort=new AbortController();this.#bind();}
 setReadOnly(value){this.readOnly=Boolean(value);this.root.setAttribute('aria-readonly',String(this.readOnly));}
 destroy(){this.abort.abort();}
 #bind(){const signal=this.abort.signal;this.root.addEventListener('compositionstart',()=>{this.composing=true;},{signal});this.root.addEventListener('compositionend',(event)=>{this.composing=false;this.dispatch({type:'input.composition',data:event.data,selection:this.selection?.get()});},{signal});this.root.addEventListener('beforeinput',(event)=>this.#beforeInput(event),{signal});this.root.addEventListener('keydown',(event)=>this.#keyDown(event),{signal});this.root.addEventListener('paste',(event)=>this.#paste(event),{signal});this.root.addEventListener('copy',(event)=>this.clipboard?.write(event,this.selection?.get()),{signal});this.root.addEventListener('cut',(event)=>{if(this.readOnly)return;this.clipboard?.write(event,this.selection?.get()).then(()=>this.dispatch({type:'selection.delete',selection:this.selection?.get()}));},{signal});}
 #beforeInput(event){if(this.readOnly){event.preventDefault();return;}if(this.composing||event.isComposing)return;const map={insertText:'text.insert',insertParagraph:'block.split',insertLineBreak:'text.break',deleteContentBackward:'text.deleteBackward',deleteContentForward:'text.deleteForward',deleteByCut:'selection.delete',historyUndo:'history.undo',historyRedo:'history.redo',formatBold:'mark.toggleBold',formatItalic:'mark.toggleItalic'};const type=map[event.inputType];if(!type)return;event.preventDefault();this.dispatch({type,text:event.data??null,selection:this.selection?.get(),nativeInputType:event.inputType});}
 #keyDown(event){if(this.composing)return;const key=[event.metaKey||event.ctrlKey?'Mod':null,event.altKey?'Alt':null,event.shiftKey?'Shift':null,event.key.length===1?event.key.toLowerCase():event.key].filter(Boolean).join('-');const command=this.keymap.get?.(key)??this.keymap[key];if(!command)return;event.preventDefault();this.dispatch({type:'command',command,key,selection:this.selection?.get()});}
 async #paste(event){if(this.readOnly)return;event.preventDefault();const content=await this.clipboard?.read(event,{selection:this.selection?.get()});if(content)this.dispatch({type:'clipboard.insert',content,selection:this.selection?.get()});}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/NativeWebSocketCompatibilityAdapter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { EventHub } from './EventHub.js';
import { EditorTransportError } from './RawSocketTransport.js';

/**
 * Explicit legacy adapter. This is the only enterprise Editor file permitted
 * to construct a native WebSocket. New applications must inject RawSocketTransport.
 */
export class NativeWebSocketCompatibilityAdapter{
 #url;#protocols;#socket=null;#events=new EventHub();#pending=new Map();#counter=0;
 constructor(url,{protocols,ackTimeout=10_000,WebSocketImpl=globalThis.WebSocket}={}){if(!WebSocketImpl)throw new EditorTransportError('WebSocket is unavailable.');this.#url=url;this.#protocols=protocols;this.WebSocketImpl=WebSocketImpl;this.ackTimeout=ackTimeout;}
 get connected(){return this.#socket?.readyState===this.WebSocketImpl.OPEN;}
 on(event,listener){return this.#events.on(event,listener);}
 async connect(){if(this.connected)return this;if(this.#socket)await this.disconnect();return new Promise((resolve,reject)=>{const socket=new this.WebSocketImpl(this.#url,this.#protocols);this.#socket=socket;socket.addEventListener('open',()=>{this.#events.emit('connected');resolve(this);},{once:true});socket.addEventListener('error',(event)=>{this.#events.emit('error',event);reject(new EditorTransportError('Legacy WebSocket connection failed.'));},{once:true});socket.addEventListener('close',(event)=>{this.#events.emit('disconnected',event);for(const pending of this.#pending.values())pending.reject(new EditorTransportError('Legacy WebSocket closed.'));this.#pending.clear();});socket.addEventListener('message',(event)=>this.#message(event.data));});}
 async disconnect(reason='editor-client-disconnect'){this.#socket?.close(1000,reason);this.#socket=null;}
 request(event,payload,{timeout=this.ackTimeout}={}){if(!this.connected)throw new EditorTransportError('Legacy WebSocket is not connected.');const requestId=`legacy-${Date.now()}-${++this.#counter}`;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.#pending.delete(requestId);reject(new EditorTransportError(`ACK timed out for "${event}".`,'ERR_EDITOR_ACK_TIMEOUT'));},timeout);this.#pending.set(requestId,{resolve:(v)=>{clearTimeout(timer);resolve(v);},reject:(e)=>{clearTimeout(timer);reject(e);}});this.#socket.send(JSON.stringify({event,payload,requestId,ack:true}));});}
 send(event,payload){if(!this.connected)throw new EditorTransportError('Legacy WebSocket is not connected.');this.#socket.send(JSON.stringify({event,payload}));}
 destroy(){this.disconnect();this.#events.clear();}
 #message(raw){let message;try{message=JSON.parse(raw);}catch{return;}if(message.requestId&&this.#pending.has(message.requestId)){const pending=this.#pending.get(message.requestId);this.#pending.delete(message.requestId);if(message.ok===false)pending.reject(new EditorTransportError(message.error?.message??'Legacy request failed.',message.error?.code));else pending.resolve(message.payload??message);return;}this.#events.emit(message.event??message.type,message.payload??message);}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/RawSocketTransport.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { EventHub } from './EventHub.js';

export class EditorTransportError extends Error{constructor(message,code='ERR_EDITOR_TRANSPORT',details={}){super(message);this.name='EditorTransportError';this.code=code;this.details=details;}}

/**
 * Thin adapter over the existing RawSocketClient. It owns no WebSocket and
 * delegates reconnects, ACKs, framing, authentication and backpressure to the
 * canonical client.
 */
export class RawSocketTransport{
 #socket;#events=new EventHub();#unsubscribers=[];#connected=false;
 constructor(socket,{ackTimeout=10_000}={}){if(!socket)throw new TypeError('RawSocketTransport requires a RawSocketClient instance.');this.#socket=socket;this.ackTimeout=ackTimeout;this.#bridge();}
 get socket(){return this.#socket;}get connected(){return this.#connected||Boolean(this.#socket.connected??this.#socket.isConnected?.());}
 #bridge(){
  const bind=(source,target=source)=>{if(typeof this.#socket.on!=='function')return;const handler=(payload)=>{if(target==='connected')this.#connected=true;if(target==='disconnected')this.#connected=false;this.#events.emit(target,payload);};const result=this.#socket.on(source,handler);this.#unsubscribers.push(typeof result==='function'?result:()=>this.#socket.off?.(source,handler));};
  for(const [source,target]of[['connect','connected'],['connected','connected'],['open','connected'],['disconnect','disconnected'],['disconnected','disconnected'],['close','disconnected'],['error','error'],['reconnecting','reconnecting'],['backpressure','backpressure'],['editor:transaction','editor:transaction'],['editor:presence','editor:presence'],['editor:comment','editor:comment'],['editor:sync:delta','editor:sync:delta']])bind(source,target);
 }
 on(event,listener){return this.#events.on(event,listener);}
 async connect(){if(this.connected)return this;if(typeof this.#socket.connect==='function')await this.#socket.connect();else if(typeof this.#socket.open==='function')await this.#socket.open();this.#connected=true;return this;}
 async disconnect(reason='editor-client-disconnect'){if(typeof this.#socket.disconnect==='function')await this.#socket.disconnect(reason);else if(typeof this.#socket.close==='function')await this.#socket.close(1000,reason);this.#connected=false;}
 async request(event,payload,{timeout=this.ackTimeout,signal}={}){
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
  if(typeof this.#socket.request==='function')return this.#withTimeout(this.#socket.request(event,payload,{timeout,signal}),timeout,event,signal);
  if(typeof this.#socket.emitWithAck==='function')return this.#withTimeout(this.#socket.emitWithAck(event,payload,{timeout,signal}),timeout,event,signal);
  if(typeof this.#socket.sendWithAck==='function')return this.#withTimeout(this.#socket.sendWithAck(event,payload,{timeout,signal}),timeout,event,signal);
  if(typeof this.#socket.emit!=='function'&&typeof this.#socket.send!=='function')throw new EditorTransportError('RawSocketClient has no ACK-capable request method.','ERR_EDITOR_TRANSPORT_API');
  return this.#withTimeout(new Promise((resolve,reject)=>{
   let settled=false;const ack=(value,error)=>{if(settled)return;settled=true;if(error)reject(error);else if(value?.ok===false)reject(new EditorTransportError(value.error?.message??value.message??'Editor request rejected.',value.error?.code??'ERR_EDITOR_ACK',value));else resolve(value);};
   try{const method=typeof this.#socket.emit==='function'?'emit':'send';const result=this.#socket[method](event,payload,ack,{ack:true,timeout});if(result&&typeof result.then==='function')result.then((value)=>{if(!settled){settled=true;resolve(value);}},reject);}catch(error){reject(error);}
  }),timeout,event,signal);
 }
 send(event,payload){if(typeof this.#socket.emit==='function')return this.#socket.emit(event,payload);if(typeof this.#socket.send==='function')return this.#socket.send(event,payload);throw new EditorTransportError('RawSocketClient cannot send events.');}
 destroy(){for(const off of this.#unsubscribers.splice(0))off?.();this.#events.clear();}
 #withTimeout(promise,timeout,event,signal){return new Promise((resolve,reject)=>{let done=false;const finish=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener?.('abort',onAbort);fn(value);};const onAbort=()=>finish(reject,signal.reason??new DOMException('Aborted','AbortError'));const timer=setTimeout(()=>finish(reject,new EditorTransportError(`ACK timed out for "${event}".`,'ERR_EDITOR_ACK_TIMEOUT',{event,timeout})),timeout);timer.unref?.();signal?.addEventListener?.('abort',onAbort,{once:true});Promise.resolve(promise).then((v)=>finish(resolve,v),(e)=>finish(reject,e));});}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/SelectionController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class SelectionController{
 constructor(root,{onChange=()=>{}}={}){if(!root)throw new TypeError('SelectionController requires a root element.');this.root=root;this.onChange=onChange;this.abort=new AbortController();this.document=root.ownerDocument;this.document.addEventListener('selectionchange',()=>this.#changed(),{signal:this.abort.signal});}
 get(){const selection=this.document.getSelection?.();if(!selection||selection.rangeCount===0)return null;const range=selection.getRangeAt(0);if(!this.root.contains(range.commonAncestorContainer))return null;const anchor=this.#point(range.startContainer,range.startOffset);const focus=this.#point(range.endContainer,range.endOffset);return anchor&&focus?{anchor,focus,collapsed:range.collapsed}:null;}
 restore(saved){if(!saved)return false;const start=this.#resolve(saved.anchor);const end=this.#resolve(saved.focus);if(!start||!end)return false;const range=this.document.createRange();range.setStart(start.node,start.offset);range.setEnd(end.node,end.offset);const selection=this.document.getSelection();selection.removeAllRanges();selection.addRange(range);return true;}
 destroy(){this.abort.abort();}
 #changed(){const value=this.get();if(value)this.onChange(value);}
 #point(node,offset){const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;const block=element?.closest?.('[data-block-id]');if(!block||!this.root.contains(block))return null;const walker=this.document.createTreeWalker(block,NodeFilter.SHOW_TEXT);let absolute=0,current;while((current=walker.nextNode())){if(current===node)return{blockId:block.dataset.blockId,offset:absolute+offset};absolute+=current.data.length;}return{blockId:block.dataset.blockId,offset:absolute};}
 #resolve(point){const block=this.root.querySelector(`[data-block-id="${CSS.escape(point.blockId)}"]`);if(!block)return null;const walker=this.document.createTreeWalker(block,NodeFilter.SHOW_TEXT);let left=point.offset,current;while((current=walker.nextNode())){if(left<=current.data.length)return{node:current,offset:left};left-=current.data.length;}return{node:block,offset:block.childNodes.length};}
}
``````

**File**: `src/editor/resources/assets/js/editor/enterprise/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './EventHub.js';
export * from './RawSocketTransport.js';
export * from './NativeWebSocketCompatibilityAdapter.js';
export * from './EditorRealtimeClient.js';
export * from './SelectionController.js';
export * from './ClipboardPipeline.js';
export * from './InputController.js';
``````

## Browser Studio source

```text
├── AutosaveCoordinator.js
├── BlockInserter.js
├── CommandPalette.js
├── CommandRegistry.js
├── CommentsPanel.js
├── DocumentOutline.js
├── EditorPluginHost.js
├── EditorStudioApplication.js
├── InspectorPanel.js
├── RawEditorStudioElement.js
├── SlashCommandController.js
├── StudioPanelRegistry.js
├── app.js
└── index.js
```

**File**: `src/editor/resources/assets/js/editor/studio/AutosaveCoordinator.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class AutosaveCoordinator{
 #timer=null;#generation=0;#inflight=null;
 constructor({save,delay=1500,onStatus=()=>{},retry={attempts:3,baseDelay:500}}={}){if(typeof save!=='function')throw new TypeError('AutosaveCoordinator requires save().');this.save=save;this.delay=delay;this.onStatus=onStatus;this.retry=retry;}
 schedule(value){clearTimeout(this.#timer);const generation=++this.#generation;this.onStatus('dirty');this.#timer=setTimeout(()=>this.flush(value,generation),this.delay);}
 async flush(value,generation=this.#generation){clearTimeout(this.#timer);if(generation!==this.#generation)return null;if(this.#inflight)await this.#inflight.catch(()=>{});this.#inflight=this.#attempt(value,generation);try{return await this.#inflight;}finally{this.#inflight=null;}}
 async #attempt(value,generation){let error;for(let attempt=0;attempt<this.retry.attempts;attempt++){if(generation!==this.#generation)return null;try{this.onStatus('saving');const result=await this.save(value);this.onStatus('saved');return result;}catch(cause){error=cause;this.onStatus('retrying');if(attempt+1<this.retry.attempts)await new Promise((resolve)=>setTimeout(resolve,this.retry.baseDelay*2**attempt));}}this.onStatus('error');throw error;}
 destroy(){clearTimeout(this.#timer);this.#generation++;}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/BlockInserter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
const FALLBACK=[['Text','paragraph'],['Heading','heading'],['Quote','blockquote'],['Code','codeBlock'],['Bulleted list','bulletList'],['Numbered list','orderedList'],['Task list','taskList'],['Image','image'],['Table','table'],['Callout','callout'],['Columns','columns'],['Divider','horizontalRule'],['Details','details']];
export class BlockInserter{
 constructor({nodes=[],onInsert=()=>{}}={}){this.nodes=(nodes.length?nodes:FALLBACK.map(([label,name])=>({name,label,group:'Core'}))).map((x)=>({...x,label:x.label??x.title??x.name}));this.onInsert=onInsert;this.abort=new AbortController();}
 mount(root){const search=element('input','rn-editor-panel-search');search.type='search';search.placeholder='Search blocks';search.setAttribute('aria-label','Search blocks');const list=element('div','rn-editor-block-list');list.setAttribute('role','list');root.replaceChildren(search,list);const render=()=>{const query=search.value.trim().toLowerCase();list.replaceChildren();for(const node of this.nodes.filter((x)=>!query||`${x.label} ${x.name} ${x.group??''}`.toLowerCase().includes(query))){const button=element('button','rn-editor-block-item');button.type='button';button.dataset.blockType=node.name;button.setAttribute('role','listitem');const label=element('strong',null,node.label);const detail=element('small',null,node.description??node.group??'Block');button.append(label,detail);button.addEventListener('click',()=>this.onInsert(node),{signal:this.abort.signal});list.append(button);}if(!list.childElementCount)list.append(element('p','rn-editor-panel-empty','No matching blocks'));};search.addEventListener('input',render,{signal:this.abort.signal});render();return()=>this.destroy();}
 destroy(){this.abort.abort();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/CommandPalette.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class CommandPalette{
 constructor({registry,context=()=>({})}={}){this.registry=registry;this.context=context;this.abort=new AbortController();this.element=this.#build();}
 mount(parent=document.body){parent.append(this.element);return this;}
 open(query=''){this.element.hidden=false;this.input.value=query;this.#render();this.input.focus();this.element.dispatchEvent(new CustomEvent('editor-studio:palette-open'));}
 close(){this.element.hidden=true;this.input.value='';this.list.replaceChildren();this.element.dispatchEvent(new CustomEvent('editor-studio:palette-close'));}
 destroy(){this.abort.abort();this.element.remove();}
 #build(){const root=document.createElement('div');root.className='rn-editor-palette';root.hidden=true;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Command palette');const panel=document.createElement('div');panel.className='rn-editor-palette__panel';this.input=document.createElement('input');this.input.type='search';this.input.placeholder='Type a command…';this.input.className='rn-editor-palette__input';this.input.setAttribute('aria-label','Search commands');this.list=document.createElement('div');this.list.className='rn-editor-palette__list';this.list.setAttribute('role','listbox');panel.append(this.input,this.list);root.append(panel);const signal=this.abort.signal;this.input.addEventListener('input',()=>this.#render(),{signal});root.addEventListener('click',(event)=>{if(event.target===root)this.close();},{signal});root.addEventListener('keydown',(event)=>this.#key(event),{signal});return root;}
 #render(){const commands=this.registry.list({query:this.input.value,context:this.context()});this.list.replaceChildren();for(const command of commands){const button=document.createElement('button');button.type='button';button.className='rn-editor-palette__item';button.setAttribute('role','option');button.dataset.command=command.id;const label=document.createElement('span');label.textContent=command.label??command.id;const detail=document.createElement('small');detail.textContent=command.description??command.shortcut??'';button.append(label,detail);button.addEventListener('click',()=>this.#execute(command.id),{signal:this.abort.signal});this.list.append(button);}if(!commands.length){const empty=document.createElement('p');empty.className='rn-editor-palette__empty';empty.textContent='No matching commands';this.list.append(empty);}}
 async #execute(id){this.close();try{await this.registry.execute(id,this.context());}catch(error){this.element.dispatchEvent(new CustomEvent('editor-studio:error',{detail:error,bubbles:true}));}}
 #key(event){const items=[...this.list.querySelectorAll('button')];const index=items.indexOf(document.activeElement);if(event.key==='Escape'){event.preventDefault();this.close();}else if(event.key==='ArrowDown'){event.preventDefault();(items[index+1]??items[0])?.focus();}else if(event.key==='ArrowUp'){event.preventDefault();(items[index-1]??items.at(-1))?.focus();}else if(event.key==='Enter'&&document.activeElement===this.input){event.preventDefault();items[0]?.click();}}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/CommandRegistry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class StudioCommandError extends Error{constructor(message,code='ERR_EDITOR_STUDIO_COMMAND'){super(message);this.name='StudioCommandError';this.code=code;}}
export class StudioCommandRegistry{
 #commands=new Map();
 register(command){if(!command||typeof command.id!=='string'||!command.id)throw new StudioCommandError('Command id is required.');if(typeof command.execute!=='function')throw new StudioCommandError(`Command "${command.id}" requires execute().`);if(this.#commands.has(command.id))throw new StudioCommandError(`Command "${command.id}" is already registered.`);this.#commands.set(command.id,Object.freeze({...command}));return()=>this.#commands.delete(command.id);}
 registerMany(commands){return commands.map((x)=>this.register(x));}
 get(id){return this.#commands.get(id)??null;}
 list({query='',context={}}={}){const needle=query.trim().toLowerCase();return[...this.#commands.values()].filter((x)=>!x.when||x.when(context)).filter((x)=>!needle||`${x.label??x.id} ${x.description??''} ${(x.keywords??[]).join(' ')}`.toLowerCase().includes(needle)).sort((a,b)=>(a.group??'').localeCompare(b.group??'')||(a.order??100)-(b.order??100)||(a.label??a.id).localeCompare(b.label??b.id));}
 async execute(id,context={},...args){const command=this.get(id);if(!command)throw new StudioCommandError(`Unknown command "${id}".`,'ERR_EDITOR_STUDIO_COMMAND_NOT_FOUND');if(command.when&&!command.when(context))throw new StudioCommandError(`Command "${id}" is unavailable.`,'ERR_EDITOR_STUDIO_COMMAND_UNAVAILABLE');return command.execute(context,...args);}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/CommentsPanel.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class CommentsPanel{
 constructor({client,documentId,actor=null}={}){this.client=client;this.documentId=documentId;this.actor=actor;this.threads=[];this.abort=new AbortController();}
 mount(root){this.root=root;this.#shell();this.off=this.client?.on?.('comment',(value)=>{const thread=value?.payload?.thread??value?.thread;if(thread)this.upsert(thread);});return()=>this.destroy();}
 setThreads(threads){this.threads=[...threads];this.render();}
 upsert(thread){const index=this.threads.findIndex((x)=>x.id===thread.id);if(index<0)this.threads.push(thread);else this.threads[index]=thread;this.render();}
 #shell(){const form=document.createElement('form');form.className='rn-editor-comment-form';const input=document.createElement('textarea');input.rows=2;input.placeholder='Add a comment';input.setAttribute('aria-label','Comment');const submit=document.createElement('button');submit.type='submit';submit.textContent='Comment';form.append(input,submit);this.list=document.createElement('div');this.list.className='rn-editor-comment-list';this.root.replaceChildren(form,this.list);form.addEventListener('submit',async(event)=>{event.preventDefault();const body=input.value.trim();if(!body)return;submit.disabled=true;try{const anchor=this.root.closest('raw-editor-studio')?.editorElement?.getSelection?.()??null;const result=await this.client?.comment?.('create',{input:{body,anchor}});const thread=result?.payload?.thread??result?.thread;if(thread)this.upsert(thread);input.value='';}finally{submit.disabled=false;}},{signal:this.abort.signal});this.render();}
 render(){if(!this.list)return;this.list.replaceChildren();for(const thread of this.threads.filter((x)=>x.status!=='archived')){const article=document.createElement('article');article.className='rn-editor-comment';const meta=document.createElement('small');meta.textContent=thread.status;article.append(meta);for(const comment of thread.comments??[]){const body=document.createElement('p');body.textContent=comment.body;article.append(body);}const resolve=document.createElement('button');resolve.type='button';resolve.textContent=thread.status==='resolved'?'Reopen':'Resolve';resolve.addEventListener('click',()=>this.client?.comment?.('resolve',{threadId:thread.id,input:{resolved:thread.status!=='resolved'}}),{signal:this.abort.signal});article.append(resolve);this.list.append(article);}if(!this.list.childElementCount){const empty=document.createElement('p');empty.className='rn-editor-panel-empty';empty.textContent='No comments yet.';this.list.append(empty);}}
 destroy(){this.abort.abort();this.off?.();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/DocumentOutline.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const heading=(block)=>block.type==='heading';
function collect(blocks,out=[]){for(const block of blocks??[]){if(heading(block))out.push({id:block.id,level:block.attrs?.level??2,text:block.text?.trim()||'Untitled heading'});if(block.children)collect(block.children,out);}return out;}
export class DocumentOutline{
 constructor({editor,onSelect=null}={}){this.editor=editor;this.onSelect=onSelect;this.abort=new AbortController();}
 mount(root){this.root=root;this.render();this.editor?.addEventListener?.('change',()=>this.render(),{signal:this.abort.signal});return()=>this.destroy();}
 render(){const documentValue=this.editor?.getDocument?.()??this.editor?.value??{};const rows=collect(documentValue.blocks);this.root.replaceChildren();if(!rows.length){const empty=document.createElement('p');empty.className='rn-editor-panel-empty';empty.textContent='Add headings to build an outline.';this.root.append(empty);return;}const nav=document.createElement('nav');nav.setAttribute('aria-label','Document outline');for(const row of rows){const button=document.createElement('button');button.type='button';button.className='rn-editor-outline-item';button.style.setProperty('--outline-depth',String(Math.max(0,row.level-1)));button.textContent=row.text;button.addEventListener('click',()=>{this.editor?.focusBlock?.(row.id);this.onSelect?.(row);});nav.append(button);}this.root.append(nav);}
 destroy(){this.abort.abort();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/EditorPluginHost.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class EditorPluginHost{
 #plugins=[];#cleanups=[];
 constructor({capabilities=new Set(),policy=async()=>true}={}){this.capabilities=capabilities;this.policy=policy;}
 async install(plugin,context={}){if(!plugin||typeof plugin.name!=='string')throw new TypeError('Studio plugin requires a name.');for(const capability of plugin.requires??[])if(!this.capabilities.has(capability))throw new Error(`Studio plugin "${plugin.name}" requires capability "${capability}".`);if(!await this.policy('plugin.install',plugin,context))throw new Error(`Studio plugin "${plugin.name}" is not permitted.`);const cleanup=await plugin.mount?.(Object.freeze({...context,capabilities:this.capabilities}));this.#plugins.push(plugin);if(typeof cleanup==='function')this.#cleanups.push(cleanup);return plugin;}
 async destroy(){for(const cleanup of this.#cleanups.splice(0).reverse())await cleanup();for(const plugin of this.#plugins.splice(0).reverse())await plugin.teardown?.();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/EditorStudioApplication.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { StudioCommandRegistry } from './CommandRegistry.js';
import { CommandPalette } from './CommandPalette.js';
import { defineRawEditorStudio } from './RawEditorStudioElement.js';
import { StudioPanelRegistry } from './StudioPanelRegistry.js';
import { BlockInserter } from './BlockInserter.js';
import { DocumentOutline } from './DocumentOutline.js';
import { InspectorPanel } from './InspectorPanel.js';
import { CommentsPanel } from './CommentsPanel.js';
import { SlashCommandController } from './SlashCommandController.js';
import { AutosaveCoordinator } from './AutosaveCoordinator.js';
import { EditorPluginHost } from './EditorPluginHost.js';

export class EditorStudioApplication {
  #off = [];
  #destroyed = false;
  #shortcut;

  constructor({
    root,
    editor,
    realtime = null,
    commands = [],
    extensions = null,
    panels = [],
    plugins = [],
    capabilities = ['editor', 'commands', 'panels'],
    autosave = 1_500,
    onSave = null,
    onPublish = null,
    onPreview = null,
  } = {}) {
    if (!root) throw new TypeError('EditorStudioApplication requires a root element.');
    this.root = root;
    this.editor = editor ?? root.editorElement ?? root.querySelector('raw-editor');
    if (!this.editor) throw new TypeError('Studio requires a <raw-editor> instance.');
    this.realtime = realtime;
    this.extensions = extensions;
    this.plugins = plugins;
    this.onSave = onSave;
    this.onPublish = onPublish;
    this.onPreview = onPreview;
    this.registry = new StudioCommandRegistry();
    this.panels = new StudioPanelRegistry();
    this.pluginHost = new EditorPluginHost({ capabilities: new Set(capabilities) });
    this.#registerCommands();
    this.registry.registerMany(commands);
    this.#registerPanels();
    for (const panel of panels) this.panels.register(panel);
    this.palette = new CommandPalette({ registry: this.registry, context: () => this.context() });
    this.slash = new SlashCommandController({ editor: this.editor, registry: this.registry, palette: this.palette });
    this.autosave = new AutosaveCoordinator({
      delay: autosave,
      save: (document) => this.#performSave(document),
      onStatus: (status) => this.#autosaveStatus(status),
    });
    this.#shortcut = (event) => this.#handleShortcut(event);
  }

  async boot() {
    if (this.#destroyed) throw new Error('Studio application is destroyed.');
    this.palette.mount(this.root);
    this.panels.mount(this.root, this.context());
    this.#off.push(this.slash.mount());

    const command = (event) => this.execute(event.detail.id).catch((error) => this.#error(error));
    this.root.addEventListener('editor-studio:command', command);
    this.#off.push(() => this.root.removeEventListener('editor-studio:command', command));

    const title = (event) => {
      this.editor.setTitle?.(event.detail.title);
      this.#changed();
    };
    this.root.addEventListener('editor-studio:title', title);
    this.#off.push(() => this.root.removeEventListener('editor-studio:title', title));

    const change = () => this.#changed();
    this.editor.addEventListener?.('change', change);
    this.#off.push(() => this.editor.removeEventListener?.('change', change));

    document.addEventListener('keydown', this.#shortcut);
    this.#off.push(() => document.removeEventListener('keydown', this.#shortcut));

    if (this.realtime) {
      this.#off.push(this.realtime.on('status', ({ status }) => this.root.setStatus?.(status, status === 'online' ? 'All changes synced' : status)));
      this.#off.push(this.realtime.on('presence', (value) => this.#presence(value)));
      this.#off.push(this.realtime.on('transaction', () => this.#refreshPanels()));
      await this.realtime.connect();
    }

    for (const plugin of this.plugins) await this.pluginHost.install(plugin, this.context());
    this.root.setStatus?.('ready', 'Ready');
    this.root.dispatchEvent(new CustomEvent('editor-studio:ready', { detail: { studio: this }, bubbles: true }));
    return this;
  }

  context() {
    return {
      studio: this,
      root: this.root,
      editor: this.editor,
      realtime: this.realtime,
      extensions: this.extensions,
      selection: this.editor.getSelection?.(),
      document: this.editor.getDocument?.() ?? this.editor.value,
      commands: this.registry,
      panels: this.panels,
    };
  }

  async execute(id, ...args) {
    this.root.dispatchEvent(new CustomEvent('editor-studio:command-before', { detail: { id } }));
    const result = await this.registry.execute(id, this.context(), ...args);
    this.root.dispatchEvent(new CustomEvent('editor-studio:command-after', { detail: { id, result } }));
    return result;
  }

  async save() {
    return this.autosave.flush(this.editor.getDocument?.() ?? this.editor.value);
  }

  async destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.autosave.destroy();
    for (const off of this.#off.splice(0)) off?.();
    this.panels.destroy();
    await this.pluginHost.destroy();
    this.palette.destroy();
    await this.realtime?.destroy?.();
  }

  #registerPanels() {
    this.panels.register({
      id: 'inserter', slot: 'studio-inserter', side: 'left', order: 10,
      mount: (root) => new BlockInserter({
        nodes: this.#extensionNodes(),
        onInsert: (node) => this.#insertBlock(node),
      }).mount(root),
    });
    this.panels.register({
      id: 'outline', slot: 'studio-outline', side: 'left', order: 20,
      mount: (root) => new DocumentOutline({ editor: this.editor }).mount(root),
    });
    this.panels.register({
      id: 'block', slot: 'studio-block-inspector', side: 'right', order: 10,
      mount: (root) => new InspectorPanel({
        editor: this.editor,
        schema: this.extensions,
        onPatch: (blockId, patch) => this.#patchBlock(blockId, patch),
      }).mount(root),
    });
    this.panels.register({
      id: 'comments', slot: 'studio-comments', side: 'right', order: 30,
      mount: (root) => new CommentsPanel({
        client: this.realtime,
        documentId: this.realtime?.documentId ?? this.root.dataset.documentId,
      }).mount(root),
    });
  }

  #extensionNodes() {
    const nodes = this.extensions?.nodes;
    if (nodes instanceof Map) return [...nodes.values()];
    if (nodes && typeof nodes === 'object') return Object.values(nodes);
    return [];
  }

  #insertBlock(node) {
    const block = { id: crypto.randomUUID(), type: node.name, attrs: {}, text: node.text ? '' : undefined };
    if (typeof this.editor.insertBlock === 'function') this.editor.insertBlock(block);
    else this.editor.dispatchEvent(new CustomEvent('editor:insert-block', { detail: { block }, bubbles: true }));
    this.editor.focus?.();
  }

  #patchBlock(blockId, patch) {
    if (typeof this.editor.updateBlock === 'function') this.editor.updateBlock(blockId, patch);
    else this.editor.dispatchEvent(new CustomEvent('editor:update-block', { detail: { blockId, patch }, bubbles: true }));
  }

  #refreshPanels() {
    this.editor.dispatchEvent?.(new CustomEvent('change', { detail: { remote: true } }));
  }

  #changed() {
    this.autosave.schedule(this.editor.getDocument?.() ?? this.editor.value);
  }

  async #performSave(document) {
    const result = await (this.onSave?.(document, this.context()) ?? this.editor.save?.(document));
    return result ?? document;
  }

  #autosaveStatus(status) {
    const labels = {
      dirty: 'Unsaved changes', saving: 'Saving…', saved: 'All changes saved',
      retrying: 'Save interrupted; retrying…', error: 'Save failed',
    };
    this.root.setStatus?.(status, labels[status] ?? status);
  }

  #error(error) {
    this.root.dispatchEvent(new CustomEvent('editor-studio:error', { detail: error, bubbles: true }));
    console.error('[RawNode Editor Studio]', error);
  }

  #presence(value) {
    const target = this.root.querySelector('[data-studio-presence]');
    const members = value?.members ?? (value?.member ? [value.member] : []);
    if (target) target.textContent = members.length ? `${members.length} collaborator${members.length === 1 ? '' : 's'}` : '';
  }

  #handleShortcut(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault(); this.palette.open();
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault(); this.save().catch((error) => this.#error(error));
    }
  }

  #registerCommands() {
    this.registry.registerMany([
      { id: 'studio.palette', label: 'Open command palette', group: 'Studio', shortcut: 'Mod-K', execute: () => this.palette.open() },
      { id: 'studio.toggleInspector', label: 'Toggle inspector', group: 'Studio', execute: () => this.root.togglePanel?.('inspector') },
      { id: 'studio.insert', label: 'Open block inserter', group: 'Studio', execute: () => this.root.togglePanel?.('left', true) },
      { id: 'document.save', label: 'Save document', group: 'Document', shortcut: 'Mod-S', execute: () => this.save() },
      { id: 'document.publish', label: 'Publish document', group: 'Document', execute: (context) => this.onPublish?.(context.document, context) },
      { id: 'document.preview', label: 'Preview document', group: 'Document', execute: (context) => this.onPreview?.(context.document, context) },
      { id: 'history.undo', label: 'Undo', group: 'History', execute: ({ editor }) => editor.undo?.() ?? editor.commands?.execute?.('undo') },
      { id: 'history.redo', label: 'Redo', group: 'History', execute: ({ editor }) => editor.redo?.() ?? editor.commands?.execute?.('redo') },
      { id: 'mark.bold', label: 'Bold', group: 'Format', execute: ({ editor }) => editor.commands?.execute?.('toggleBold') ?? editor.toggleMark?.('bold') },
      { id: 'mark.italic', label: 'Italic', group: 'Format', execute: ({ editor }) => editor.commands?.execute?.('toggleItalic') ?? editor.toggleMark?.('italic') },
      { id: 'block.link', label: 'Insert link', group: 'Insert', execute: ({ editor }) => editor.commands?.execute?.('link') },
    ]);
  }
}

export async function bootEditorStudio(options = {}) {
  defineRawEditorStudio();
  const root = typeof options.root === 'string' ? document.querySelector(options.root) : options.root;
  if (!root) throw new Error('RawNode Editor Studio root not found.');
  const application = new EditorStudioApplication({ ...options, root });
  await application.boot();
  return application;
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/InspectorPanel.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
function field(label,name,value,type='text'){const wrap=document.createElement('label');wrap.className='rn-editor-inspector-field';const title=document.createElement('span');title.textContent=label;const input=document.createElement('input');input.name=name;input.type=type;if(type==='checkbox')input.checked=Boolean(value);else input.value=value??'';wrap.append(title,input);return{wrap,input};}
export class InspectorPanel{
 constructor({editor,schema=null,onPatch=null}={}){this.editor=editor;this.schema=schema;this.onPatch=onPatch;this.abort=new AbortController();this.selection=null;}
 mount(root){this.root=root;this.editor?.addEventListener?.('selectionchange',(event)=>{this.selection=event.detail;this.render();},{signal:this.abort.signal});this.editor?.addEventListener?.('change',()=>this.render(),{signal:this.abort.signal});this.render();return()=>this.destroy();}
 render(){this.root.replaceChildren();const block=this.#selectedBlock();if(!block){const empty=document.createElement('p');empty.className='rn-editor-panel-empty';empty.textContent='Select a block to inspect it.';this.root.append(empty);return;}const type=document.createElement('p');type.className='rn-editor-inspector-type';type.textContent=block.type;this.root.append(type);const definition=this.schema?.nodes?.get?.(block.type)??this.schema?.nodes?.[block.type];const attrs=definition?.attrs??Object.fromEntries(Object.keys(block.attrs??{}).map((key)=>[key,{}]));for(const[name,descriptor]of Object.entries(attrs)){const value=block.attrs?.[name]??descriptor.default;const inputType=typeof value==='boolean'?'checkbox':typeof value==='number'?'number':'text';const{wrap,input}=field(descriptor.label??name,name,value,inputType);input.addEventListener('change',()=>{const next=inputType==='checkbox'?input.checked:inputType==='number'?Number(input.value):input.value;this.onPatch?.(block.id,{attrs:{...(block.attrs??{}),[name]:next}});},{signal:this.abort.signal});this.root.append(wrap);}}
 #selectedBlock(){const id=this.selection?.blockId??this.editor?.getSelectedBlock?.()?.id;if(!id)return this.editor?.getSelectedBlock?.()??null;const documentValue=this.editor?.getDocument?.()??this.editor?.value;const stack=[...(documentValue?.blocks??[])];while(stack.length){const block=stack.shift();if(block.id===id)return block;stack.unshift(...(block.children??[]));}return null;}
 destroy(){this.abort.abort();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/RawEditorStudioElement.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const el=(tag,{className,text,attrs}={})=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;for(const[k,v]of Object.entries(attrs??{}))node.setAttribute(k,v);return node;};
const iconLabel=(label)=>el('span',{className:'rn-editor-studio__button-label',text:label});

export class RawEditorStudioElement extends HTMLElement{
 #built=false;#abort=new AbortController();
 connectedCallback(){if(this.#built)return;this.#built=true;this.classList.add('rn-editor-studio');this.#render();}
 disconnectedCallback(){this.#abort.abort();}
 get editorElement(){return this.querySelector('raw-editor,[data-editor-canvas]');}
 setStatus(status,message=status){this.dataset.status=status;this.querySelector('[data-studio-status]')?.replaceChildren(document.createTextNode(message));}
 setTitle(title){const input=this.querySelector('[data-document-title]');if(input&&input.value!==title)input.value=title??'';}
 togglePanel(panel,force){const element=this.querySelector(`[data-studio-panel="${CSS.escape(panel)}"]`);if(!element)return false;const visible=force??element.hidden;element.hidden=!visible;this.dispatchEvent(new CustomEvent('editor-studio:panel',{detail:{panel,visible},bubbles:true}));return visible;}
 #button(command,label,{pressed=false,title=label}={}){const button=el('button',{className:'rn-editor-studio__button',attrs:{type:'button','data-command':command,title,'aria-label':title}});if(pressed)button.setAttribute('aria-pressed','false');button.append(iconLabel(label));return button;}
 #render(){
  const skip=el('a',{className:'rn-editor-studio__skip',text:'Skip to editor',attrs:{href:'#rawnode-editor-canvas'}});
  const header=el('header',{className:'rn-editor-studio__header'});const brand=el('div',{className:'rn-editor-studio__brand'});brand.append(el('span',{className:'rn-editor-studio__logo',text:'RN',attrs:{'aria-hidden':'true'}}),el('strong',{text:'RawNode Studio'}));
  const title=el('input',{className:'rn-editor-studio__title',attrs:{type:'text','data-document-title':'','aria-label':'Document title',placeholder:'Untitled'}});
  const actions=el('div',{className:'rn-editor-studio__header-actions'});actions.append(this.#button('document.preview','Preview'),this.#button('document.save','Save'),this.#button('document.publish','Publish'));
  header.append(brand,title,actions);
  const toolbar=el('nav',{className:'rn-editor-studio__toolbar',attrs:{'aria-label':'Editor toolbar'}});toolbar.append(this.#button('history.undo','Undo'),this.#button('history.redo','Redo'),this.#button('mark.bold','Bold',{pressed:true}),this.#button('mark.italic','Italic',{pressed:true}),this.#button('block.link','Link'),this.#button('studio.insert','Add block'),this.#button('studio.palette','Commands'),this.#button('studio.toggleInspector','Inspector',{pressed:true}));
  const workspace=el('div',{className:'rn-editor-studio__workspace'});
  const left=el('aside',{className:'rn-editor-studio__sidebar rn-editor-studio__sidebar--left',attrs:{'data-studio-panel':'left','aria-label':'Document tools'}});left.append(this.#panel('Insert','studio-inserter'),this.#panel('Outline','studio-outline'));
  const main=el('main',{className:'rn-editor-studio__canvas',attrs:{id:'rawnode-editor-canvas'}});const paper=el('section',{className:'rn-editor-studio__paper',attrs:{'aria-label':'Document canvas'}});let editor=this.querySelector(':scope > raw-editor');if(!editor){editor=el('raw-editor',{attrs:{'data-editor-canvas':'','aria-label':'Document editor'}});}paper.append(editor);main.append(paper);
  const right=el('aside',{className:'rn-editor-studio__sidebar rn-editor-studio__sidebar--right',attrs:{'data-studio-panel':'inspector','aria-label':'Inspector'}});right.append(this.#panel('Block','studio-block-inspector'),this.#panel('Document','studio-document-inspector'),this.#panel('Comments','studio-comments'));
  workspace.append(left,main,right);
  const status=el('footer',{className:'rn-editor-studio__statusbar'});status.append(el('span',{text:'Ready',attrs:{'data-studio-status':'','role':'status','aria-live':'polite'}}),el('span',{attrs:{'data-studio-presence':'','aria-label':'Collaborators'}}),el('span',{text:'Protocol v3'}));
  this.replaceChildren(skip,header,toolbar,workspace,status);
  this.addEventListener('click',(event)=>{const button=event.target.closest('[data-command]');if(button)this.dispatchEvent(new CustomEvent('editor-studio:command',{detail:{id:button.dataset.command,source:button},bubbles:true}));},{signal:this.#abort.signal});
  title.addEventListener('change',()=>this.dispatchEvent(new CustomEvent('editor-studio:title',{detail:{title:title.value},bubbles:true})),{signal:this.#abort.signal});
 }
 #panel(title,slotName){const section=el('section',{className:'rn-editor-studio__panel'});section.append(el('h2',{className:'rn-editor-studio__panel-title',text:title}));const slot=el('div',{className:'rn-editor-studio__panel-content',attrs:{'data-studio-slot':slotName}});section.append(slot);return section;}
}
export function defineRawEditorStudio(tagName='raw-editor-studio'){if(!customElements.get(tagName))customElements.define(tagName,RawEditorStudioElement);return customElements.get(tagName);}
``````

**File**: `src/editor/resources/assets/js/editor/studio/SlashCommandController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class SlashCommandController{
 constructor({editor,registry,palette}={}){this.editor=editor;this.registry=registry;this.palette=palette;this.abort=new AbortController();}
 mount(){this.editor?.addEventListener?.('editor:slash-command',(event)=>this.palette.open(event.detail?.query??''),{signal:this.abort.signal});this.editor?.addEventListener?.('beforeinput',(event)=>{if(event.inputType==='insertText'&&event.data==='/'&&this.editor?.isAtBlockStart?.())queueMicrotask(()=>this.palette.open('/'));},{signal:this.abort.signal});return()=>this.destroy();}
 destroy(){this.abort.abort();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/StudioPanelRegistry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export class StudioPanelRegistry{
 #panels=new Map();#cleanups=[];
 register(panel){if(!panel||typeof panel.id!=='string'||!panel.id)throw new TypeError('Panel id is required.');if(typeof panel.mount!=='function')throw new TypeError(`Panel "${panel.id}" requires mount().`);if(this.#panels.has(panel.id))throw new Error(`Studio panel "${panel.id}" is already registered.`);this.#panels.set(panel.id,Object.freeze({side:'right',order:100,...panel}));return()=>this.#panels.delete(panel.id);}
 list(side=null){return[...this.#panels.values()].filter((x)=>!side||x.side===side).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));}
 mount(root,context){for(const panel of this.list()){const slot=root.querySelector(`[data-studio-slot="${CSS.escape(panel.slot??panel.id)}"]`);if(!slot)continue;const cleanup=panel.mount(slot,context);if(typeof cleanup==='function')this.#cleanups.push(cleanup);}}
 destroy(){for(const cleanup of this.#cleanups.splice(0))cleanup();this.#panels.clear();}
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/app.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { EditorRealtimeClient, RawSocketTransport } from '../enterprise/index.js';

function resolveSocketClient(explicit){if(explicit)return explicit;return globalThis.RawNode?.ws?.client??globalThis.rawnode?.ws?.client??globalThis.RawSocketClient?.default??null;}
export async function createEditorStudioRuntime({root,documentId,socketClient=null,editor=null,offlineQueue=null,realtime=true}={}){
 const editorElement=editor??root?.editorElement??root?.querySelector?.('raw-editor');if(!editorElement)throw new Error('RawNode Editor element was not found.');
 let realtimeClient=null;if(realtime){const socket=resolveSocketClient(socketClient);if(socket){const transport=new RawSocketTransport(socket);realtimeClient=new EditorRealtimeClient({transport,documentId,offlineQueue,applySnapshot:(document)=>editorElement.setDocument?.(document),applyRemote:(transaction)=>editorElement.applyTransaction?.(transaction),rebase:(remote,pending)=>editorElement.rebaseRemote?.(remote,pending)});}}
 return{editor:editorElement,realtime:realtimeClient,onSave:async(document)=>{const result=await editorElement.save?.(document);return result??document;}};
}
``````

**File**: `src/editor/resources/assets/js/editor/studio/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
export * from './CommandRegistry.js';
export * from './CommandPalette.js';
export * from './RawEditorStudioElement.js';
export * from './EditorStudioApplication.js';
export * from './StudioPanelRegistry.js';
export * from './BlockInserter.js';
export * from './DocumentOutline.js';
export * from './InspectorPanel.js';
export * from './CommentsPanel.js';
export * from './SlashCommandController.js';
export * from './AutosaveCoordinator.js';
export * from './EditorPluginHost.js';
``````
