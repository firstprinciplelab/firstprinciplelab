'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
const OPERATION_KINDS=new Set(['rpc','command','event','broadcast']);
export class TcpContractCompiler {
  constructor(options={}){this.registry=options.registry;this.maxBytes=Math.max(1024,Number(options.maxBytes)||16*1024*1024);}
  compile(){
    const definitions=this.registry.all().map(({implementation,sourceFile,...entry})=>({...entry,sourceFile:sourceFile||null}));
    const operations=definitions.filter((entry)=>OPERATION_KINDS.has(entry.kind));
    const document={schemaVersion:1,protocol:'tcp',definitions,operations,applications:definitions.filter((entry)=>entry.kind==='application'),clients:definitions.filter((entry)=>entry.kind==='client-application')};
    const fingerprint=sha256(stableStringify(document));
    const bytes=Buffer.byteLength(stableStringify(document));
    if(bytes>this.maxBytes)throw new RangeError(`TCP contract document exceeds ${this.maxBytes} bytes.`);
    return deepFreeze({...document,fingerprint,bytes});
  }
}
export default TcpContractCompiler;
