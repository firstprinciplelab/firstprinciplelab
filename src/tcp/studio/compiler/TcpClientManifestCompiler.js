'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
import TcpClientRouteGraphCompiler from './TcpClientRouteGraphCompiler.js';
export class TcpClientManifestCompiler {
  constructor(options={}){this.registry=options.registry;this.maxBytes=Math.max(1024,Number(options.maxBytes)||8*1024*1024);this.graphCompiler=options.graphCompiler||new TcpClientRouteGraphCompiler(options);}
  compile(options={}){
    const graph=this.graphCompiler.compile();
    const stable={schemaVersion:1,protocol:'tcp',version:String(options.version||'1.0.0'),routes:graph.routes};
    const fingerprint=sha256(stableStringify(stable));
    const manifest={...stable,fingerprint};
    const bytes=Buffer.byteLength(stableStringify(manifest));
    if(bytes>this.maxBytes)throw new RangeError(`TCP client manifest exceeds ${this.maxBytes} bytes.`);
    return deepFreeze({...manifest,bytes});
  }
  render(manifest,format='json'){
    if(format==='esm')return `export default ${stableStringify(manifest,2)};\n`;
    return `${stableStringify(manifest,2)}\n`;
  }
}
export default TcpClientManifestCompiler;
