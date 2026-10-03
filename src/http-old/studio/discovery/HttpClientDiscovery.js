'use strict';
import path from 'node:path';
import { readJson, rootOf } from '../support/index.js';
export class HttpClientDiscovery { constructor(options={}){this.root=path.resolve(options.root||rootOf(options.app));this.path=path.resolve(this.root,options.path||'storage/framework/http-studio/manifests/http-client.json');} async discover(){return await readJson(this.path,{protocol:'http',routes:[]});} }
export default HttpClientDiscovery;
