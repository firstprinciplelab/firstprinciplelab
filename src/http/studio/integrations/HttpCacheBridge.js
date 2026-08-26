'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpCacheBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpCacheBridge',bindings:Object.freeze(["cache", "cache.repository"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpCacheBridge;
