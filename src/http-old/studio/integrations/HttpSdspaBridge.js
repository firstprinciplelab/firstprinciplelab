'use strict';
import { inspectBinding } from '../support/index.js';
export class HttpSdspaBridge { constructor(options={}){this.app=options.app||null;} inspect(){return Object.freeze({name:'HttpSdspaBridge',bindings:Object.freeze(["sdspa.manager", "sdspa.studio"].map((name)=>inspectBinding(this.app,name)))});} }
export default HttpSdspaBridge;
