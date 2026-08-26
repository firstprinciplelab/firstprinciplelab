'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpAxiosBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpAxiosBridge',bindings:Object.freeze(["axios.manager", "axios.client"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpAxiosBridge;
