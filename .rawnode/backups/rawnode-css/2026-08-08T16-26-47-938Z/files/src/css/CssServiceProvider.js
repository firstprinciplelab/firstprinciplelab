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
export class CssServiceProvider{
 static dependencies=['app'];static priority=6;static providerId='rawnode.css';
 constructor(app){this.app=app;this.manager=null;this.commands=[];this.viewIntegration=null;}
 register(){const app=this.app;bindSingleton(app,'css.config',()=>new CssConfiguration(configValue(app),{environment:app?.environment}));bindSingleton(app,'css',()=>{this.manager=new CssManager({app,configuration:app.resolve('css.config')});return this.manager;});const aliases={
 'css.manager':(css)=>css,'css.compiler':(css)=>css.compiler,'css.tokens':(css)=>css.tokens,'css.themes':(css)=>css.themes,'css.atomic':(css)=>css.atomic,'css.recipes':(css)=>css.recipes,'css.graph':(css)=>css.graph,'css.ssr':(css)=>css.ssr,'css.critical':(css)=>css.critical,'css.stream':(css)=>css.stream,'css.manifest':(css)=>css.manifests,'css.persistence':(css)=>css.persistence,'css.distribution':(css)=>css.distribution,'css.hot':(css)=>css.hot,'css.coverage':(css)=>css.coverage,'css.profiling':(css)=>css.profiles,'css.design':(css)=>css.designSystem,'css.optimizer':(css)=>css.optimizer,'css.builder':(css)=>css.builder,'css.prewarm':(css)=>css.prewarm,'css.metrics':(css)=>css.metrics,'css.studio':(css)=>css.studio};for(const [key,pick]of Object.entries(aliases))bindSingleton(app,key,()=>pick(app.resolve('css')));
 if(typeof app.css!=='function')Object.defineProperty(app,'css',{configurable:true,value:()=>app.resolve('css')});if(typeof app.cssTokens!=='function')Object.defineProperty(app,'cssTokens',{configurable:true,value:()=>app.resolve('css.tokens')});if(typeof app.cssThemes!=='function')Object.defineProperty(app,'cssThemes',{configurable:true,value:()=>app.resolve('css.themes')});if(typeof app.cssRecipes!=='function')Object.defineProperty(app,'cssRecipes',{configurable:true,value:()=>app.resolve('css.recipes')});if(typeof app.cssBuild!=='function')Object.defineProperty(app,'cssBuild',{configurable:true,value:(options={})=>app.resolve('css').build(options)});if(typeof app.cssPrewarm!=='function')Object.defineProperty(app,'cssPrewarm',{configurable:true,value:(options={})=>app.resolve('css').prewarmBuild(options)});
 this.commands=createCssCommands(app,()=>app.resolve('css'));for(const [index,command]of this.commands.entries()){const name=command.signature.split(/\s+/)[0];const key=`command.css.${index}.${name.replace(/:/g,'.')}`;bindSingleton(app,key,()=>command);tag(app,key,'console.command');}try{app.consoleNamespace?.('css',{label:'CSS Fabric',description:'Visual Studio, cascade tracing, coverage, profiling, design-system authoring, View scopes, transitions, production builds, and diagnostics.',order:72,owner:'rawnode.css'});}catch{}
 }
 async boot(){const css=resolve(this.app,'css');await css?.start?.();const view=resolve(this.app,'view');if(view)this.viewIntegration=installViewCssIntegration(view,css);try{await resolve(this.app,'events')?.dispatch?.('css:ready',css?.doctor?.());}catch{}}
 async teardown(){try{this.viewIntegration?.dispose?.();}catch{}await(this.manager||resolve(this.app,'css'))?.close?.();}
}
export default CssServiceProvider;
