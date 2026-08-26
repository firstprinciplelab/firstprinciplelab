'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
export class HttpClientManifestCompiler { compile(clientGraph={}){const routes=Object.freeze([...(clientGraph.routes||[])]);const unsigned={schemaVersion:1,protocol:'http',routes};return deepFreeze({...unsigned,fingerprint:sha256(stableStringify(unsigned))});} esm(manifest){return `'use strict';\nexport default Object.freeze(${JSON.stringify(manifest,null,2)});\n`;}}
export default HttpClientManifestCompiler;
