'use strict';
export class ViewStyleCompiler {
  constructor(options={}){this.css=options.css;this.ownerPrefix=options.ownerPrefix||'view';}
  compile(source,context={}){const id=String(context.id||context.view||context.name||`view-style-${Date.now()}`);return this.css.style(id,source,{scoped:context.scoped!==false,scopeId:context.scopeId,owner:context.owner||`${this.ownerPrefix}:${context.view||id}`,critical:context.critical!==false,dependencies:context.dependencies||[],collect:context.collect!==false});}
  async compileAsync(source,context={}){const id=String(context.id||context.view||context.name||`view-style-${Date.now()}`);return this.css.styleAsync(id,source,{scoped:context.scoped!==false,scopeId:context.scopeId,owner:context.owner||`${this.ownerPrefix}:${context.view||id}`,critical:context.critical!==false,dependencies:context.dependencies||[],collect:context.collect!==false});}
  scope(source,scopeId,options={}){return this.css.compiler.compile(source,{id:options.id||scopeId,scopeId,scoped:true,...options});}
}
export default ViewStyleCompiler;
