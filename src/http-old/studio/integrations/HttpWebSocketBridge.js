'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpWebSocketBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpWebSocketBridge',bindings:Object.freeze(["ws.manager", "ws.studio"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpWebSocketBridge;
