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
