'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpViewBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpViewBridge',bindings:Object.freeze(["view", "view.studio"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpViewBridge;
