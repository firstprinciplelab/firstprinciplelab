import { createEditorEnterprise } from '../createEditorEnterprise.js';
import { editorEnterpriseImportMap } from '../importmap.js';

const TOKENS=Object.freeze({
 enterprise:'rawnode.editor.enterprise',documents:'rawnode.editor.documents',transactions:'rawnode.editor.transactions',comments:'rawnode.editor.comments',workflow:'rawnode.editor.workflow',authorize:'rawnode.editor.authorize',events:'rawnode.events',metrics:'rawnode.metrics',view:'rawnode.view',httpRouter:'rawnode.routes.http',wsRouter:'rawnode.routes.ws',config:'config.editor',extensions:'rawnode.editor.extensions',importmap:'rawnode.view.importmap',
});
function target(app){return app?.container??app;}
async function resolve(app,token,fallback=undefined){const c=target(app);for(const method of['make','resolve','get'])if(typeof c?.[method]==='function'){try{const value=await c[method](token);if(value!==undefined)return value;}catch{}}return fallback;}
function singleton(app,token,factory){const c=target(app);if(typeof c?.singleton==='function')return c.singleton(token,factory);if(typeof c?.bind==='function')return c.bind(token,factory,{scope:'singleton'});if(typeof c?.set==='function')return c.set(token,factory);return undefined;}

/** Additive provider; the existing EditorServiceProvider remains authoritative. */
export class EditorStudioServiceProvider{
 constructor(app){this.app=app;this.runtime=null;this.config=null;}
 async register(){
  singleton(this.app,TOKENS.enterprise,async()=>this.#create());
  for(const alias of['editor.enterprise','editor.studio']){const c=target(this.app);c?.alias?.(TOKENS.enterprise,alias);}
 }
 async boot(){
  this.runtime=await resolve(this.app,TOKENS.enterprise)??await this.#create();this.config=await resolve(this.app,TOKENS.config,{});
  const importmap=await resolve(this.app,TOKENS.importmap,null);
  if(importmap){const entries=editorEnterpriseImportMap({base:this.config?.studio?.assetBase??'/assets/js/editor'});if(typeof importmap.addMany==='function')await importmap.addMany(entries);else if(typeof importmap.merge==='function')await importmap.merge({imports:entries});else if(typeof importmap.add==='function')for(const[alias,target]of Object.entries(entries))await importmap.add(alias,target);else if(importmap.imports&&typeof importmap.imports==='object')Object.assign(importmap.imports,entries);}
  const http=await resolve(this.app,TOKENS.httpRouter);if(http&&this.config?.studio?.enabled!==false){const path=this.config?.studio?.path??'/editor/:documentId';const route=http.get?.(path,(request,response)=>this.runtime.controller.show(request,response));route?.name?.('editor.studio.show');const middleware=this.config?.studio?.middleware??[];if(middleware.length)route?.middleware?.(...middleware);}
  const ws=await resolve(this.app,TOKENS.wsRouter);if(ws&&this.config?.realtime?.enabled!==false)this.runtime.registerRealtime(ws,{namespace:this.config?.realtime?.namespace??'/editor'});
  return this;
 }
 async shutdown(){await this.runtime?.shutdown?.();this.runtime=null;}
 async tearDown(){return this.shutdown();}
 async #create(){
  if(this.runtime)return this.runtime;const [documents,transactions,comments,workflow,authorize,events,metrics,view,extensions,config]=await Promise.all([resolve(this.app,TOKENS.documents),resolve(this.app,TOKENS.transactions),resolve(this.app,TOKENS.comments,null),resolve(this.app,TOKENS.workflow,null),resolve(this.app,TOKENS.authorize,async()=>true),resolve(this.app,TOKENS.events,null),resolve(this.app,TOKENS.metrics,null),resolve(this.app,TOKENS.view,null),resolve(this.app,TOKENS.extensions,[]),resolve(this.app,TOKENS.config,{})]);
  if(!documents||!transactions)throw new Error('Editor Studio requires rawnode.editor.documents and rawnode.editor.transactions bindings from EditorServiceProvider.');
  this.runtime=await createEditorEnterprise({documents,transactions,comments,workflow,authorize,events,metrics,view,extensions,config});return this.runtime;
 }
}
export {TOKENS as EditorEnterpriseTokens};
export default EditorStudioServiceProvider;
