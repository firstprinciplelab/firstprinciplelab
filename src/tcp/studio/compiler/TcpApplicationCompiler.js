'use strict';
import { deepFreeze } from '../support/index.js';
export class TcpApplicationCompiler {
  constructor(options={}){this.registry=options.registry;}
  compile(id=null){
    const applications=id?[this.registry.require(id,'application')]:this.registry.all('application');
    return deepFreeze({applications:applications.map((app)=>({id:app.id,version:app.version,connection:app.connection,definitions:(app.definitions||[]).map((definition)=>this.registry.get(definition)).filter(Boolean).map(({implementation,...entry})=>entry),clients:app.clients||[]}))});
  }
}
export default TcpApplicationCompiler;
