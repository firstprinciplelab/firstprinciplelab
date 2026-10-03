'use strict';
import { deepFreeze, sha256, stableStringify } from '../support/index.js';
export class HttpManifestCompiler { compile(context={}){const unsigned={schemaVersion:1,package:'rawnode-http-studio',version:'1.0.0',protocol:'http',profile:context.profile||'enterprise',contracts:context.contracts||{definitions:[]},serverGraph:context.serverGraph||{routes:[]},clientGraph:context.clientGraph||{routes:[]},parity:context.parity||null,sources:context.sources||{sources:[],issues:[]},analysis:context.analysis||null};return deepFreeze({...unsigned,buildId:sha256(stableStringify(unsigned))});} }
export default HttpManifestCompiler;
