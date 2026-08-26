'use strict';
import { deepFreeze } from '../support/index.js';
export class WebSocketApplicationCompiler {
 constructor(options={}){this.registry=options.registry;}
 compile(id){const app=this.registry.require(id,'application');const definitions=[];const issues=[];for(const ref of app.definitions||[]){const entry=this.registry.get(ref);if(entry)definitions.push(entry);else issues.push({code:'WS_APPLICATION_DEFINITION_MISSING',severity:'error',application:id,definition:ref,message:`Application [${id}] references missing definition [${ref}].`});}return deepFreeze({application:strip(app),definitions:definitions.map(strip),issues,ok:issues.length===0});}
}
function strip({implementation,...value}){return value;}
export default WebSocketApplicationCompiler;
