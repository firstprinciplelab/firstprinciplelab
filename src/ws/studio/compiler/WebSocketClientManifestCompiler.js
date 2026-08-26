'use strict';
import { sha256, stableStringify } from '../support/index.js';
export class WebSocketClientManifestCompiler {
 constructor(options={}){this.registry=options.registry;this.maxBytes=Math.max(1,Number(options.maxBytes)||16*1024*1024);}
 compile(){const routes=[];for(const entry of this.registry.all()){if(!['event','command','broadcast'].includes(entry.kind))continue;routes.push({name:entry.id,direction:entry.direction,namespace:entry.namespace,event:entry.event,ack:{...entry.acknowledgement},maxPayloadBytes:entry.maxPayloadBytes,timeoutMs:entry.timeoutMs,parameters:[],metadata:publicMetadata(entry)});}routes.sort(compare);const canonical={schemaVersion:1,protocol:'ws',routes};const fingerprint=sha256(stableStringify(canonical));const manifest=Object.freeze({...canonical,fingerprint});const bytes=Buffer.byteLength(stableStringify(manifest));if(bytes>this.maxBytes)throw new RangeError(`WebSocket client manifest exceeds ${this.maxBytes} bytes.`);return Object.freeze({...manifest,bytes});}
 render(manifest,options={}){const text=JSON.stringify(manifest,null,options.pretty===false?0:2);return ['esm','module','js'].includes(String(options.format||'json').toLowerCase())?`'use strict';\n\nexport default Object.freeze(${text});\n`:`${text}\n`;}
}
function publicMetadata(entry){const value={contractVersion:entry.version,mutates:entry.mutates===true,durable:entry.durability?.enabled===true,recovery:entry.recovery?.enabled===true};return value;}
function compare(a,b){return a.name.localeCompare(b.name)||a.direction.localeCompare(b.direction)||a.namespace.localeCompare(b.namespace)||a.event.localeCompare(b.event);}
export default WebSocketClientManifestCompiler;
