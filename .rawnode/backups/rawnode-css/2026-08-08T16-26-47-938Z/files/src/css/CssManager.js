'use strict';
import path from 'node:path';
import { CssConfiguration } from './configuration/CssConfiguration.js';
import { CssMetrics } from './observability/CssMetrics.js';
import { CssCompiler } from './core/CssCompiler.js';
import { CssCompileWorkerPool } from './core/CssCompileWorkerPool.js';
import { TokenRegistry } from './design/TokenRegistry.js';
import { ThemeRegistry } from './design/ThemeRegistry.js';
import { AtomicCssCompiler } from './design/AtomicCssCompiler.js';
import { RecipeRegistry } from './design/RecipeRegistry.js';
import { ThemePersistenceManager } from './design/ThemePersistenceManager.js';
import { DesignSystemAuthoringManager } from './design/DesignSystemAuthoringManager.js';
import { CssCollector } from './ssr/CssCollector.js';
import { CriticalCssPlanner } from './ssr/CriticalCssPlanner.js';
import { CssStreamManager } from './ssr/CssStreamManager.js';
import { CssDependencyGraph } from './graph/CssDependencyGraph.js';
import { CssRuleIndex } from './analysis/CssRuleIndex.js';
import { SpecificityAnalyzer } from './analysis/SpecificityAnalyzer.js';
import { CascadeInspector } from './analysis/CascadeInspector.js';
import { UnusedStyleAnalyzer } from './analysis/UnusedStyleAnalyzer.js';
import { CssUsageEvidence } from './analysis/CssUsageEvidence.js';
import { CssCoverageReport } from './analysis/CssCoverageReport.js';
import { CssProfileReport } from './analysis/CssProfileReport.js';
import { CssManifestCompiler } from './manifest/CssManifestCompiler.js';
import { CssManifestManager } from './manifest/CssManifestManager.js';
import { ThemeDistributionManager } from './distribution/ThemeDistributionManager.js';
import { CssHotReloadManager } from './hot/CssHotReloadManager.js';
import { CssBuildOptimizer } from './build/CssBuildOptimizer.js';
import { CssProductionBuilder } from './build/CssProductionBuilder.js';
import { CssPrewarmManager } from './build/CssPrewarmManager.js';
import { CssStudioManager } from './studio/CssStudioManager.js';
function resolve(app,key,fallback=null){try{return app?.resolve?.(key)??app?.container?.resolve?.(key)??fallback;}catch{return fallback;}}
export class CssManager {
  constructor(options={}){
    this.app=options.app||null;this.root=path.resolve(options.root||this.app?.rootPath||this.app?.basePath||process.cwd());
    this.configuration=options.configuration instanceof CssConfiguration?options.configuration:new CssConfiguration(options.config||options.configuration||{},options);const cfg=this.configuration.value;
    this.metrics=options.metrics||new CssMetrics(cfg.observability);
    this.compiler=options.compiler||new CssCompiler({scopeAttribute:cfg.scopeAttribute,minify:cfg.compiler.minify,security:cfg.security,maxSourceBytes:cfg.limits.maxSourceBytes,maxSelectorBytes:cfg.limits.maxSelectorBytes,metrics:this.metrics});
    this.workerPool=options.workerPool||new CssCompileWorkerPool({...(cfg.compiler.workers||{}),compilerOptions:{scopeAttribute:cfg.scopeAttribute,minify:cfg.compiler.minify,security:cfg.security,maxSourceBytes:cfg.limits.maxSourceBytes,maxSelectorBytes:cfg.limits.maxSelectorBytes}});
    this.tokens=options.tokens||new TokenRegistry({prefix:cfg.tokens.prefix,maxTokens:cfg.limits.maxTokens,metrics:this.metrics});
    this.themes=options.themes||new ThemeRegistry({tokens:this.tokens,attribute:cfg.themes.attribute,maxThemes:cfg.limits.maxThemes,metrics:this.metrics});
    this.atomic=options.atomic||new AtomicCssCompiler({prefix:cfg.atomic.prefix,layer:cfg.atomic.layer,maxRules:cfg.limits.maxAtomicRules,tokenResolver:(name)=>this.tokens.ref(name),rejectDangerousUrls:cfg.security.rejectDangerousUrls,maxValueBytes:cfg.limits.maxVariableBytes,metrics:this.metrics});
    this.recipes=options.recipes||new RecipeRegistry({atomic:this.atomic,maxRecipes:cfg.limits.maxRecipes,metrics:this.metrics});
    this.graph=options.graph||new CssDependencyGraph({maxNodes:cfg.limits.maxGraphNodes,maxEdges:cfg.limits.maxGraphEdges,metrics:this.metrics});
    this.ssr=options.ssr||new CssCollector({maxSheets:cfg.limits.maxSheets,metrics:this.metrics});
    this.critical=options.critical||new CriticalCssPlanner({graph:this.graph,collector:this.ssr,manager:this});
    this.stream=options.stream||new CssStreamManager({collector:this.ssr,planner:this.critical,metrics:this.metrics});
    this.ruleIndex=options.ruleIndex||new CssRuleIndex({maxRules:cfg.limits.maxRulesPerSheet});
    this.specificity=options.specificity||new SpecificityAnalyzer();this.cascade=options.cascade||new CascadeInspector({specificity:this.specificity});this.unused=options.unused||new UnusedStyleAnalyzer();this.usageEvidence=options.usageEvidence||new CssUsageEvidence();
    this.coverage=options.coverage||new CssCoverageReport({maxSamples:cfg.coverage.maxSamples||cfg.limits.maxCoverageSamples});
    this.profiles=options.profiles||new CssProfileReport({maxSnapshots:cfg.profiling.maxSnapshots||cfg.limits.maxProfileSnapshots});
    const cache=options.cache||resolve(this.app,'cache.repository')||resolve(this.app,'cache');this.persistence=options.persistence||new ThemePersistenceManager({store:cache,prefix:cfg.persistence.prefix,ttl:cfg.persistence.ttl,metrics:this.metrics});
    const events=options.events||resolve(this.app,'events');const redis=options.redis||resolve(this.app,'redis.publisher')||resolve(this.app,'redis');const realtime=options.realtime||resolve(this.app,'ws')||resolve(this.app,'websocket')||resolve(this.app,'live');
    this.distribution=options.distribution||new ThemeDistributionManager({events,redis,realtime,channel:cfg.distribution.channel,namespace:cfg.distribution.namespace,signingKey:cfg.distribution.signingKey,metrics:this.metrics});
    this.manifestCompiler=options.manifestCompiler||new CssManifestCompiler({manager:this,version:'3.0.0',maxBytes:cfg.limits.maxManifestBytes});
    this.manifests=options.manifests||new CssManifestManager({root:this.root,path:cfg.manifest.path,required:cfg.manifest.required,compiler:this.manifestCompiler});
    this.hot=options.hot||new CssHotReloadManager({manager:this,events,root:this.root,paths:cfg.hot.paths,debounceMs:cfg.hot.debounceMs,maxBytes:cfg.limits.maxSourceBytes,metrics:this.metrics});
    this.designSystem=options.designSystem||new DesignSystemAuthoringManager({manager:this,root:this.root,path:cfg.designSystem.path,maxBytes:cfg.limits.maxDesignSystemBytes,allowWrite:cfg.designSystem.allowWrite});
    this.optimizer=options.optimizer||new CssBuildOptimizer({manager:this,maxBytes:cfg.limits.maxBuildBytes});
    this.builder=options.builder||new CssProductionBuilder({manager:this,optimizer:this.optimizer,root:this.root,outDir:cfg.build.outDir});
    this.prewarm=options.prewarm||new CssPrewarmManager({manager:this,root:this.root,paths:cfg.build.prewarmPaths,concurrency:cfg.build.prewarmConcurrency,maxFiles:cfg.build.prewarmMaxFiles,maxSourceBytes:cfg.limits.maxSourceBytes});
    this.registry=new Map();this.studio=options.studio||new CssStudioManager({manager:this});this.started=false;this.closed=false;
    if(cfg.tokens.values)this.tokens.defineMany(cfg.tokens.values);for(const [name,theme]of Object.entries(cfg.themes.values||{}))this.themes.define(name,theme.values||theme,theme.options||{});
  }
  _register(result,options={}){if(!this.registry.has(result.id)&&this.registry.size>=this.configuration.get('limits.maxSheets'))throw Object.assign(new RangeError('CSS sheet registry limit exceeded.'),{code:'CSS_SHEET_LIMIT'});const entry=Object.freeze({...result,critical:options.critical===true,owner:options.owner||null,layer:options.layer||null,media:options.media||null,dependencies:Object.freeze([...(options.dependencies||[])].map(String)),priority:Number(options.priority||0)});this.registry.set(entry.id,entry);const sheetNode=`sheet:${entry.id}`;this.graph.register(sheetNode,'sheet',{id:entry.id,hash:entry.hash,bytes:entry.bytes,critical:entry.critical,owner:entry.owner});if(entry.owner){const ownerNode=`owner:${entry.owner}`;this.graph.register(ownerNode,'owner',{owner:entry.owner});this.graph.link(ownerNode,sheetNode);}for(const dependency of entry.dependencies){this.graph.register(dependency,'dependency');this.graph.link(sheetNode,dependency);}if(options.collect!==false&&this.configuration.get('ssr.collect')){this.ssr.remove(entry.id);this.ssr.add(entry,options);}this.metrics.gauge('sheets',this.registry.size);return entry;}
  style(id,source,options={}){if(this.closed)throw Object.assign(new Error('RawNode CSS manager is closed.'),{code:'CSS_MANAGER_CLOSED'});return this._register(this.compiler.compile(source,{id,...options,scopeAttribute:this.configuration.get('scopeAttribute')}),options);}
  async styleAsync(id,source,options={}){const compileOptions={id,...options,scopeAttribute:this.configuration.get('scopeAttribute')};const result=await this.workerPool.compile(source,compileOptions,()=>this.compiler.compile(source,compileOptions));return this._register(result,options);}
  global(id,source,options={}){return this.style(id,source,{...options,scoped:false});}sheet(id){return this.registry.get(String(id))||null;}sheets(){return [...this.registry.values()];}
  token(name,value,options={}){if(arguments.length===1)return this.tokens.get(name);this.tokens.define(name,value,options);return this;}theme(name,values=null,options={}){if(values==null)return this.themes.get(name);this.themes.define(name,values,options);return this;}tokenCss(selector=this.configuration.get('rootSelector')){return this.tokens.toCss(selector);}themeCss(name=null){return name?this.themes.toCss(name):this.themes.allCss();}
  defineRecipe(name,definition){const before=this.atomic.rules.size;this.recipes.define(name,definition);this.graph.register(`recipe:${name}`,'recipe',{name});if(this.atomic.rules.size>before)this._syncAtomicSheet();return this;}recipe(name,props={},options={}){const result=this.recipes.resolve(name,props,options);for(const entry of result.created||[])this.graph.register(`atomic:${entry.className}`,'atomic',{className:entry.className,property:entry.property,value:entry.value});if(result.cssText)this._syncAtomicSheet();return result;}atomicStyle(styles,options={}){const result=this.atomic.compile(styles,options);if(result.cssText)this._syncAtomicSheet();return result;}_syncAtomicSheet(){const text=this.atomic.cssText();if(text)this.global('rawnode-atomic',text,{owner:'rawnode:atomic',layer:this.configuration.get('atomic.layer'),collect:true});}
  analyzeSheet(id){const sheet=this.sheet(id);if(!sheet)return null;const index=this.ruleIndex.parse(sheet.cssText,{sheetId:sheet.id});return Object.freeze({sheet:{...sheet,cssText:undefined},index,specificity:Object.freeze(index.rules.map((rule)=>({ruleId:rule.id,selectorText:rule.selectorText,analysis:this.specificity.analyze(rule.selectorText)})))});}
  criticalFor(roots,options={}){return this.critical.plan(roots,options);}async flushCritical(writer,roots,options={}){return this.stream.flushCritical(writer,{...options,roots});}
  async persistTheme(scope,id,state){return this.persistence.set(scope,id,state);}async restoreTheme(scope,id){return this.persistence.get(scope,id);}async publishTheme(name,values,options={}){if(this.configuration.get('persistence.enabled')&&options.persist!==false)await this.persistTheme(options.scope||'tenant',options.tenantId||options.id||'default',{theme:name,values,revision:options.revision||Date.now()});return this.distribution.publish(name,values,options);}
  ingestCoverage(sample){return this.coverage.ingest(sample);}ingestProfile(snapshot){return this.profiles.ingest(snapshot);}
  _buildOptions(options={}){const merged={...this.configuration.get('build'),...options};if(merged.useCoverage===true&&!merged.usageBySheet){merged.usageBySheet=Object.fromEntries(this.sheets().map((sheet)=>[sheet.id,this.coverage.usage(sheet.id)]));merged.pruneUnused=true;}return merged;}
  build(options={}){return this.optimizer.build(this._buildOptions(options));}async writeBuild(options={}){return this.builder.write(this._buildOptions(options));}async prewarmBuild(options={}){return this.prewarm.run(options);}
  manifest(){return this.manifestCompiler.compile();}
  async start(){if(this.started)return this;this.started=true;this.closed=false;if(this.configuration.profile.freezeRegistries){this.tokens.freeze();this.themes.freeze();this.recipes.freeze();}if(this.configuration.get('distribution.enabled'))await this.distribution.start();if(this.configuration.get('hot.enabled'))this.hot.start();if(this.configuration.get('manifest.verifyOnBoot')){const report=await this.manifests.verify({required:this.configuration.get('manifest.required'),compareCurrent:true});if(!report.ok)throw Object.assign(new Error('RawNode CSS manifest verification failed.'),{code:'CSS_MANIFEST_BOOT_FAILED',report});}return this;}
  doctor(){const issues=[];const cfg=this.configuration.value;if(!cfg.enabled)issues.push({level:'warning',code:'CSS_DISABLED'});for(const [key,count,max]of [['tokens',this.tokens.values.size,cfg.limits.maxTokens],['themes',this.themes.themes.size,cfg.limits.maxThemes],['recipes',this.recipes.recipes.size,cfg.limits.maxRecipes],['atomic',this.atomic.rules.size,cfg.limits.maxAtomicRules],['sheets',this.registry.size,cfg.limits.maxSheets]])if(count>max)issues.push({level:'error',code:`CSS_${key.toUpperCase()}_LIMIT_EXCEEDED`,count,max});return Object.freeze({ok:!issues.some((i)=>i.level==='error'),profile:cfg.profile,started:this.started,closed:this.closed,sheets:this.registry.size,tokens:this.tokens.values.size,themes:this.themes.themes.size,recipes:this.recipes.recipes.size,atomicRules:this.atomic.rules.size,graph:this.graph.snapshot().counts,coverage:this.coverage.snapshot().summary,profiling:this.profiles.snapshot().metrics,build:{enabled:cfg.build.enabled,outDir:cfg.build.outDir,prewarm:{paths:cfg.build.prewarmPaths,concurrency:cfg.build.prewarmConcurrency,maxFiles:cfg.build.prewarmMaxFiles}},designSystem:{enabled:cfg.designSystem.enabled,path:cfg.designSystem.path},view:{nativeScopedStyles:cfg.view.nativeScopedStyles,directive:cfg.view.directive},transitions:cfg.transitions,manifest:{required:cfg.manifest.required,path:this.manifests.path},hot:this.hot.snapshot(),distribution:this.distribution.snapshot(),issues:Object.freeze(issues)});}
  async close(){this.closed=true;this.started=false;await this.hot?.close?.();await this.distribution?.close?.();this.registry.clear();this.ssr.clear();this.graph.clear();this.coverage.clear();this.profiles.clear();await this.workerPool?.close?.();}
}
export default CssManager;
