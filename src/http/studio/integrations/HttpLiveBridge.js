'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpLiveBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpLiveBridge',bindings:Object.freeze(["live.runtime", "live.studio"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpLiveBridge;
