export interface EditorMark { type: string; attrs?: Record<string, unknown> }
export interface EditorBlock { id: string; type: string; text?: string; attrs?: Record<string, unknown>; marks?: Array<EditorMark|string>; children?: EditorBlock[] }
export interface EditorDocument { version: number; id: string|null; title: string; blocks: EditorBlock[]; meta: Record<string, unknown> }
export type EditorOperation =
 | { type:'block.insert'; parentId?:string|null; index?:number; block:EditorBlock; opId?:string }
 | { type:'block.remove'; blockId:string; index?:number; parentId?:string|null; opId?:string }
 | { type:'block.move'; blockId:string; parentId?:string|null; index?:number; opId?:string }
 | { type:'block.update'; blockId:string; patch:Partial<EditorBlock>; opId?:string }
 | { type:'text.replace'; blockId:string; from:number; to:number; text:string; opId?:string }
 | { type:'document.meta'; patch:Record<string,unknown>; opId?:string };
export interface EditorTransactionValue { id:string; baseVersion?:number; clientId?:string|null; userId?:string|null; timestamp?:number; operations:EditorOperation[]; meta?:Record<string,unknown> }
export class EditorTransaction { constructor(value:EditorTransactionValue); readonly id:string; readonly baseVersion:number; readonly operations:readonly EditorOperation[]; apply(document:EditorDocument):EditorDocument; append(operation:EditorOperation):EditorTransaction; toJSON():EditorTransactionValue; static from(value:EditorTransaction|EditorTransactionValue):EditorTransaction }
export function createDocument(value?:Partial<EditorDocument>):Readonly<EditorDocument>;
export function assertDocument(document:unknown,limits?:{maxDepth?:number;maxBlocks?:number}):EditorDocument;
export function findBlock(document:EditorDocument,id:string):{block:EditorBlock;parentId:string|null;index:number;depth:number}|null;
export function insertBlock(document:EditorDocument,input:{parentId?:string|null;index?:number;block:EditorBlock}):EditorDocument;
export function removeBlock(document:EditorDocument,id:string):EditorDocument;
export function moveBlock(document:EditorDocument,id:string,target:{parentId?:string|null;index?:number}):EditorDocument;
export interface EditorExtension { name:string; version?:string; priority?:number; dependencies?:string[]; optionalDependencies?:string[]; nodes?:Array<{name:string;[key:string]:unknown}>; marks?:Array<{name:string;[key:string]:unknown}>; commands?:Array<{name:string;execute(...args:unknown[]):unknown}>; keymaps?:unknown[]; inputRules?:unknown[]; serializers?:Array<{name:string;[key:string]:unknown}>; renderers?:Array<{name:string;[key:string]:unknown}>; hooks?:Record<string,(value:unknown,context:unknown)=>unknown|Promise<unknown>>; capabilities?:string[]; setup?(context:unknown):unknown|Promise<unknown>; teardown?(context:unknown):unknown|Promise<unknown> }
export class ExtensionRegistry { register(extension:EditorExtension):this; registerMany(extensions:EditorExtension[]):this; has(name:string):boolean; compile(context?:unknown):CompiledExtensions; ready():Promise<CompiledExtensions>; teardown(context?:unknown):Promise<void> }
export interface CompiledExtensions { extensions:ReadonlyMap<string,EditorExtension>; nodes:ReadonlyMap<string,unknown>; marks:ReadonlyMap<string,unknown>; commands:ReadonlyMap<string,unknown>; invokeHook(name:string,payload:unknown,context?:unknown):Promise<unknown> }
export class EditorKernel { constructor(options?:{extensions?:EditorExtension[];context?:unknown;includeCore?:boolean}); boot():Promise<this>; createDocument(value?:Partial<EditorDocument>):EditorDocument; prepareDocument(value?:Partial<EditorDocument>):Promise<EditorDocument>; apply(document:EditorDocument,transaction:EditorTransaction|EditorTransactionValue):Promise<EditorDocument>; shutdown():Promise<void> }
export class RebaseEngine { rebase(transaction:EditorTransactionValue,remoteTransactions:Array<EditorTransactionValue & {version?:number}>):EditorTransactionValue }
export class MarkdownExporter { constructor(options?:{unknownBlock?:'comment'|'text'}); export(document:EditorDocument):string }
export interface EditorEnterpriseRuntime { kernel:EditorKernel; gateway:EditorRealtimeGateway; controller:EditorStudioController; telemetry:EditorTelemetry; registerRealtime(router:unknown,options?:unknown):unknown; shutdown():Promise<void> }
export function createEditorEnterprise(options:Record<string,unknown>):Promise<EditorEnterpriseRuntime>;
export class EditorRealtimeGateway { constructor(options:Record<string,unknown>); join(payload:unknown,context?:unknown):Promise<unknown>; leave(payload:unknown,context?:unknown):Promise<unknown>; transact(payload:unknown,context?:unknown):Promise<unknown>; sync(payload:unknown,context?:unknown):Promise<unknown>; updatePresence(payload:unknown,context?:unknown):Promise<unknown> }
export function registerEditorRealtimeRoutes(router:unknown,gateway:EditorRealtimeGateway,options?:{namespace?:string;namePrefix?:string}):unknown;
export class EditorStudioServiceProvider { constructor(app:unknown); register():Promise<void>; boot():Promise<this>; shutdown():Promise<void>; tearDown():Promise<void> }
export class EditorTelemetry { increment(name:string,value?:number,labels?:Record<string,string>):void; observe(name:string,value:number,labels?:Record<string,string>):void; measure<T>(name:string,operation:()=>Promise<T>,labels?:Record<string,string>):Promise<T>; snapshot():unknown; prometheus():string }
