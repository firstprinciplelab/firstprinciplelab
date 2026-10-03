'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpEventsBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpEventsBridge',bindings:Object.freeze(["events", "events.dispatcher"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpEventsBridge;
