'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpSecurityBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpSecurityBridge',bindings:Object.freeze(["security", "auth", "gate"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpSecurityBridge;
