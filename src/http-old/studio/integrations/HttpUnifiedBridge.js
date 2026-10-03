'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpUnifiedBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpUnifiedBridge',bindings:Object.freeze(["unified", "unified.server"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpUnifiedBridge;
