'use strict';

import { CssConfiguration } from './configuration/CssConfiguration.js';
import { CssMetrics } from './observability/CssMetrics.js';
import { CssCompiler } from './core/CssCompiler.js';
import { CssCompileWorkerPool } from './core/CssCompileWorkerPool.js';
import { TokenRegistry } from './design/TokenRegistry.js';
import { ThemeRegistry } from './design/ThemeRegistry.js';
import { CssCollector } from './ssr/CssCollector.js';
import { CssStudioManager } from './studio/CssStudioManager.js';

export class CssManager {
  constructor(options={}){
    this.app=options.app||null;
    this.configuration=options.configuration instanceof CssConfiguration?options.configuration:new CssConfiguration(options.config||options.configuration||{},options);
    const cfg=this.configuration.value;
    this.metrics=options.metrics||new CssMetrics(cfg.observability);
    this.compiler=options.compiler||new CssCompiler({scopeAttribute:cfg.scopeAttribute,minify:cfg.compiler.minify,security:cfg.security,maxSourceBytes:cfg.limits.maxSourceBytes,maxSelectorBytes:cfg.limits.maxSelectorBytes,metrics:this.metrics});
    this.workerPool=options.workerPool||new CssCompileWorkerPool({...(cfg.compiler.workers||{}),compilerOptions:{scopeAttribute:cfg.scopeAttribute,minify:cfg.compiler.minify,security:cfg.security,maxSourceBytes:cfg.limits.maxSourceBytes,maxSelectorBytes:cfg.limits.maxSelectorBytes}});
    this.tokens=options.tokens||new TokenRegistry({prefix:cfg.tokens.prefix,maxTokens:cfg.limits.maxTokens,metrics:this.metrics});
    this.themes=options.themes||new ThemeRegistry({tokens:this.tokens,attribute:cfg.themes.attribute,maxThemes:cfg.limits.maxThemes,metrics:this.metrics});
    this.ssr=options.ssr||new CssCollector({maxSheets:cfg.limits.maxSheets,metrics:this.metrics});
    this.studio=options.studio||new CssStudioManager({manager:this});
    this.registry=new Map(); this.started=false; this.closed=false;
    if(cfg.tokens.values)this.tokens.defineMany(cfg.tokens.values);
    for(const [name,theme] of Object.entries(cfg.themes.values||{})) this.themes.define(name,theme.values||theme,theme.options||{});
  }
  style(id,source,options={}){if(this.closed)throw Object.assign(new Error('RawNode CSS manager is closed.'),{code:'CSS_MANAGER_CLOSED'});const result=this.compiler.compile(source,{id,...options,scopeAttribute:this.configuration.get('scopeAttribute')});if(!this.registry.has(result.id)&&this.registry.size>=this.configuration.get('limits.maxSheets'))throw Object.assign(new RangeError('CSS sheet registry limit exceeded.'),{code:'CSS_SHEET_LIMIT'});this.registry.set(result.id,Object.freeze({...result,critical:options.critical===true,layer:options.layer||null,media:options.media||null}));if(options.collect!==false&&this.configuration.get('ssr.collect'))this.ssr.add(this.registry.get(result.id),options);this.metrics.gauge('sheets',this.registry.size);return this.registry.get(result.id);}
  async styleAsync(id,source,options={}){const compileOptions={id,...options,scopeAttribute:this.configuration.get('scopeAttribute')};const result=await this.workerPool.compile(source,compileOptions,()=>this.compiler.compile(source,compileOptions));if(!this.registry.has(result.id)&&this.registry.size>=this.configuration.get('limits.maxSheets'))throw Object.assign(new RangeError('CSS sheet registry limit exceeded.'),{code:'CSS_SHEET_LIMIT'});this.registry.set(result.id,Object.freeze({...result,critical:options.critical===true,layer:options.layer||null,media:options.media||null}));if(options.collect!==false&&this.configuration.get('ssr.collect'))this.ssr.add(this.registry.get(result.id),options);this.metrics.gauge('sheets',this.registry.size);return this.registry.get(result.id);}
  global(id,source,options={}){return this.style(id,source,{...options,scoped:false});}
  sheet(id){return this.registry.get(String(id))||null;}
  sheets(){return [...this.registry.values()];}
  token(name,value,options={}){if(arguments.length===1)return this.tokens.get(name);this.tokens.define(name,value,options);return this;}
  theme(name,values=null,options={}){if(values==null)return this.themes.get(name);this.themes.define(name,values,options);return this;}
  tokenCss(selector=this.configuration.get('rootSelector')){return this.tokens.toCss(selector);}
  themeCss(name=null){return name?this.themes.toCss(name):this.themes.allCss();}
  manifest(){return Object.freeze({schemaVersion:1,profile:this.configuration.get('profile'),scopeAttribute:this.configuration.get('scopeAttribute'),sheets:this.sheets().map(({cssText,...entry})=>entry),tokens:this.tokens.snapshot(),themes:this.themes.snapshot()});}
  start(){if(this.started)return this;if(this.configuration.profile.freezeRegistries){this.tokens.freeze();this.themes.freeze();}this.started=true;this.closed=false;return this;}
  doctor(){const issues=[];const cfg=this.configuration.value;if(!cfg.enabled)issues.push({level:'warning',code:'CSS_DISABLED'});if(this.tokens.values.size>cfg.limits.maxTokens)issues.push({level:'error',code:'CSS_TOKEN_LIMIT_EXCEEDED'});if(this.themes.themes.size>cfg.limits.maxThemes)issues.push({level:'error',code:'CSS_THEME_LIMIT_EXCEEDED'});if(this.registry.size>cfg.limits.maxSheets)issues.push({level:'error',code:'CSS_SHEET_LIMIT_EXCEEDED'});return Object.freeze({ok:!issues.some((i)=>i.level==='error'),profile:cfg.profile,started:this.started,closed:this.closed,sheets:this.registry.size,tokens:this.tokens.values.size,themes:this.themes.themes.size,issues:Object.freeze(issues)});}
  async close(){this.closed=true;this.started=false;this.registry.clear();this.ssr.clear();await this.workerPool?.close?.();}
}
export default CssManager;
