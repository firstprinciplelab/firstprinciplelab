'use strict';
import { projectDiagnostic, sha256, stableStringify } from '../support/index.js';
export class WebSocketContractCompiler {
 constructor(options={}){this.registry=options.registry;this.maxBytes=Math.max(1,Number(options.maxBytes)||16*1024*1024);}
 compile(context={}){const definitions=this.registry.all().map(({implementation,...entry})=>projectDiagnostic(entry));const canonical={schemaVersion:1,protocol:'ws',studioVersion:'1.0.0',profile:String(context.profile||'enterprise'),definitions};const fingerprint=sha256(stableStringify(canonical));const output=Object.freeze({...canonical,fingerprint});const bytes=Buffer.byteLength(stableStringify(output));if(bytes>this.maxBytes)throw new RangeError(`WebSocket contract manifest exceeds ${this.maxBytes} bytes.`);return Object.freeze({...output,bytes});}
}
export default WebSocketContractCompiler;
