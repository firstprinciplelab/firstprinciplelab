'use strict';

import defaultConfig from '../../config/css.js';
import { CssConfiguration } from './configuration/CssConfiguration.js';
import { CssManager } from './CssManager.js';
import { createCssCommands } from './console/commands.js';
import { installViewCssIntegration } from './integrations/ViewCssIntegration.js';

function resolve(app,key,fallback=null){try{return app?.resolve?.(key)??app?.container?.resolve?.(key)??fallback;}catch{return fallback;}}
function bindSingleton(app,key,factory){if(typeof app?.singleton==='function')return app.singleton(key,factory);if(typeof app?.container?.singleton==='function')return app.container.singleton(key,factory);throw new TypeError(`Application cannot bind [${key}].`);}
function tag(app,key,name){try{return app?.tag?.(key,name)??app?.container?.tag?.(key,name);}catch{return false;}}
function configValue(app){const config=resolve(app,'config');try{return config?.get?.('css')||defaultConfig;}catch{return defaultConfig;}}

export class CssServiceProvider {
  static dependencies=['app']; static priority=6; static providerId='rawnode.css';
  constructor(app){this.app=app;this.manager=null;this.commands=[];}
  register(){
    const app=this.app;
    bindSingleton(app,'css.config',()=>new CssConfiguration(configValue(app),{environment:app?.environment}));
    bindSingleton(app,'css',()=>{this.manager=new CssManager({app,configuration:app.resolve('css.config')});return this.manager;});
    bindSingleton(app,'css.manager',()=>app.resolve('css'));
    bindSingleton(app,'css.compiler',()=>app.resolve('css').compiler);
    bindSingleton(app,'css.tokens',()=>app.resolve('css').tokens);
    bindSingleton(app,'css.themes',()=>app.resolve('css').themes);
    bindSingleton(app,'css.ssr',()=>app.resolve('css').ssr);
    bindSingleton(app,'css.metrics',()=>app.resolve('css').metrics);
    bindSingleton(app,'css.studio',()=>app.resolve('css').studio);
    if(typeof app.css!=='function')Object.defineProperty(app,'css',{configurable:true,value:()=>app.resolve('css')});
    if(typeof app.cssTokens!=='function')Object.defineProperty(app,'cssTokens',{configurable:true,value:()=>app.resolve('css.tokens')});
    if(typeof app.cssThemes!=='function')Object.defineProperty(app,'cssThemes',{configurable:true,value:()=>app.resolve('css.themes')});
    this.commands=createCssCommands(app,()=>app.resolve('css'));
    for(const [index,command] of this.commands.entries()){const name=command.signature.split(/\s+/)[0];const key=`command.css.${index}.${name.replace(/:/g,'.')}`;bindSingleton(app,key,()=>command);tag(app,key,'console.command');}
    try{app.consoleNamespace?.('css',{label:'CSS Fabric',description:'Reactive CSS, design tokens, themes, SSR, compiler, Studio, and diagnostics.',order:72,owner:'rawnode.css'});}catch{}
  }
  async boot(){const css=resolve(this.app,'css');css?.start?.();const view=resolve(this.app,'view');if(view)installViewCssIntegration(view,css);try{await resolve(this.app,'events')?.dispatch?.('css:ready',css?.doctor?.());}catch{}}
  async teardown(){await (this.manager||resolve(this.app,'css'))?.close?.();}
}
export default CssServiceProvider;
