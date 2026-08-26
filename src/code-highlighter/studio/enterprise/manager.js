'use strict';

import path from 'node:path';
import fs from 'node:fs/promises';
import { argument, option, parseBoolean, parseInteger, parseJson, rootOf, resolve, sha256, stableStringify } from './support.js';
import { CodeDefinitionRegistry, CodeComponentRegistry, CodePresetRegistry } from './registry.js';
import { CodeHighlighterGenerator } from './generator.js';
import { CodeRegionResolver, compileFence, parseCodeMetadata, scanMarkdown } from './markdown.js';
import { AccessibilityAnalyzer, PerformanceBudgetAnalyzer, SourceConservationAnalyzer, ThemeSecurityAnalyzer, createIntegrationAdapters } from './analysis.js';
import { CodeHighlighterManifestCompiler, CodeHighlighterManifestManager } from './manifest.js';
import { CodeHighlighterStudioServer } from './preview.js';

function settings(input={}){return Object.freeze({enabled:input.enabled??parseBoolean(process.env.CODE_HIGHLIGHTER_STUDIO_ENABLED,true),profile:String(input.profile||process.env.CODE_HIGHLIGHTER_STUDIO_PROFILE||'enterprise'),strict:input.strict??parseBoolean(process.env.CODE_HIGHLIGHTER_STUDIO_STRICT,true),manifestRequired:input.manifestRequired??parseBoolean(process.env.CODE_HIGHLIGHTER_STUDIO_MANIFEST_REQUIRED,false),manifestPath:String(input.manifestPath||process.env.CODE_HIGHLIGHTER_STUDIO_MANIFEST_PATH||'storage/framework/code-highlighter/manifests/code-highlighter-studio.json'),maxDefinitions:parseInteger(input.maxDefinitions??process.env.CODE_HIGHLIGHTER_STUDIO_MAX_DEFINITIONS,10000,1),maxSourceBytes:parseInteger(input.maxSourceBytes??process.env.CODE_HIGHLIGHTER_STUDIO_MAX_SOURCE_BYTES,4*1024*1024,1),host:String(input.host||process.env.CODE_HIGHLIGHTER_STUDIO_HOST||'127.0.0.1'),port:parseInteger(input.port??process.env.CODE_HIGHLIGHTER_STUDIO_PORT,0,0,65535)});}
export class CodeHighlighterEnterpriseStudioManager {
  constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.base=options.manager||(()=>resolve(this.app,'code-highlighter'));this.settings=settings(options.settings||{});this.registry=new CodeDefinitionRegistry({app:this.app,root:this.root,max:this.settings.maxDefinitions});this.components=new CodeComponentRegistry(this.registry);this.presets=new CodePresetRegistry(this.registry);this.integrations=createIntegrationAdapters(this.app);this.generator=new CodeHighlighterGenerator({app:this.app,root:this.root});this.regions=new CodeRegionResolver({app:this.app,root:this.root,maxBytes:this.settings.maxSourceBytes});this.sourceAnalyzer=new SourceConservationAnalyzer();this.themeAnalyzer=new ThemeSecurityAnalyzer();this.accessibility=new AccessibilityAnalyzer();this.performance=new PerformanceBudgetAnalyzer();this.manifest=new CodeHighlighterManifestManager({root:this.root,path:this.settings.manifestPath,compiler:new CodeHighlighterManifestCompiler({manager:()=>this.manager(),registry:this.registry,integrations:this.integrations})});this.server=null;this.discovered=false;}
  manager(){return typeof this.base==='function'?this.base():this.base;}
  async ensure(){if(!this.discovered){await this.registry.discover();this.discovered=true;}}
  assertSource(source){const value=String(source??'');if(Buffer.byteLength(value)>this.settings.maxSourceBytes)throw new RangeError(`Source exceeds ${this.settings.maxSourceBytes} bytes.`);return value;}
  async snapshot(){await this.ensure();const base=this.manager();const integrations=[];for(const adapter of Object.values(this.integrations))integrations.push(await adapter.probe());return {ok:Boolean(base),enabled:this.settings.enabled,profile:this.settings.profile,root:this.root,runtime:base?.snapshot?.()||null,definitions:{total:this.registry.all().length,components:this.components.all().length,presets:this.presets.all().length,stories:this.registry.all('story').length},integrations};}
  async doctor(){const snapshot=await this.snapshot();const manifest=await this.manifest.verify({required:this.settings.manifestRequired});const issues=[];if(!snapshot.runtime)issues.push({code:'HIGHLIGHTER_RUNTIME_MISSING',severity:'error'});for(const item of snapshot.integrations)if(item.available&&!item.ok)issues.push({code:'HIGHLIGHTER_INTEGRATION_FAILED',severity:'error',integration:item.id});return {ok:this.settings.enabled&&issues.length===0&&manifest.ok,...snapshot,manifest,issues,remediation:manifest.missing?'Run: node raw highlighter:manifest:build --write':null};}
  async execute(name,input={},context={}){
    await this.ensure();const base=this.manager();const args=input.arguments||{};const opts=input.options||{};
    if(name.startsWith('make:highlighter-')){const map={'make:highlighter-component':'component','make:highlighter-preset':'preset','make:highlighter-plugin':'plugin','make:highlighter-renderer':'renderer','make:highlighter-story':'story','make:highlighter-fixture':'fixture','make:highlighter-test':'test','make:highlighter-feature':'feature'};return this.generator.generate(map[name],args.name,{dryRun:parseBoolean(opts['dry-run']),diff:parseBoolean(opts.diff),force:parseBoolean(opts.force)});}
    if(name==='highlighter:studio:doctor')return this.doctor();if(name==='highlighter:studio:snapshot'||name==='highlighter:studio:export')return this.snapshot();
    if(name==='highlighter:studio:routes')return {ok:true,listenerOwners:['highlighter:studio:serve'],autoStartOwners:[]};
    if(name==='highlighter:manifest:build'){const manifest=await this.manifest.build();return parseBoolean(opts.write)?this.manifest.write(manifest):manifest;}
    if(name==='highlighter:manifest:verify')return this.manifest.verify({required:parseBoolean(opts.required),compareCurrent:parseBoolean(opts['compare-current'])});
    if(name==='highlighter:manifest:diff')return this.manifest.diff();if(name==='highlighter:manifest:fingerprint'){const manifest=await this.manifest.build();return {buildId:manifest.buildId,bytes:manifest.bytes};}
    if(name==='highlighter:language:list')return base?.languages?.()||[];if(name==='highlighter:theme:list')return base?.themes?.()||[];
    if(name==='highlighter:language:show'){const id=args.id;return (base?.languages?.()||[]).find((item)=>(item.name||item.id)===id)||null;}
    if(name==='highlighter:theme:show'){return base?.theme?.(args.id)||null;}
    if(name==='highlighter:language:detect'){const source=this.assertSource(opts.source||args.source||'');return base?.detect?.(source,{filename:opts.filename});}
    if(name==='highlighter:language:inspect'){return base?.studio?.inspect?.(this.assertSource(opts.source||''),args.id||opts.language||'js',{});}
    if(name==='highlighter:language:validate'){return base?.studio?.validateGrammar?.(args.id||opts.language||'js',{});}
    if(name==='highlighter:language:fuzz'){return base?.studio?.validateGrammar?.(args.id||opts.language||'js',{cases:parseInteger(opts.cases,1000,1)});}
    if(name==='highlighter:language:coverage'){return {ok:true,count:base?.languages?.()?.length||0,languages:base?.languages?.()||[]};}
    if(name==='highlighter:language:benchmark'||name==='highlighter:worker:benchmark'){return base?.benchmark?.({language:args.id||opts.language||'js',iterations:parseInteger(opts.iterations,1000,1)});}
    if(name==='highlighter:language:aliases'){return (base?.languages?.()||[]).map((item)=>({name:item.name||item.id,aliases:item.aliases||[]}));}
    if(name==='highlighter:theme:export')return base?.theme?.(args.id||'rawnode-auto');
    if(name==='highlighter:theme:matrix')return base?.studio?.themeMatrix?.()||base?.themes?.()||[];
    if(name==='highlighter:theme:diff'){const left=base?.theme?.(args.left||opts.left||'rawnode-auto');const right=base?.theme?.(args.right||opts.right||'rawnode-dark');return {left:args.left||opts.left,right:args.right||opts.right,changed:sha256(stableStringify(left))!==sha256(stableStringify(right))};}
    if(name==='highlighter:theme:coverage')return {ok:true,count:base?.themes?.()?.length||0,themes:base?.themes?.()||[]};
    if(name==='highlighter:theme:security')return this.themeAnalyzer.analyze(base?.theme?.(args.id||opts.theme||'rawnode-auto'));
    if(name==='highlighter:component:list')return this.components.all();if(name==='highlighter:preset:list')return this.presets.all();
    if(name.startsWith('highlighter:component:')){const component=this.components.get(args.id||opts.id||'docs-code');if(name.endsWith(':accessibility'))return this.accessibility.analyze(component);if(name.endsWith(':render')){const source=this.assertSource(opts.source||'const value = true;');return {component,html:base?.renderCodeBlock?.(source,{language:opts.language||'js',theme:opts.theme||'rawnode-auto'})};}return component;}
    if(name.startsWith('highlighter:preset:')){const preset=this.presets.get(args.id||opts.id||'documentation');if(name.endsWith(':render')){const source=this.assertSource(opts.source||'const value = true;');return {preset,html:base?.renderCodeBlock?.(source,{...preset,language:opts.language||'js'})};}return preset;}
    if(name==='highlighter:markdown:scan'||name==='highlighter:markdown:parity'){const file=args.file||opts.file;const text=file?await fs.readFile(path.resolve(this.root,file),'utf8'):String(opts.source||'');return scanMarkdown(text);}
    if(name==='highlighter:markdown:compile'||name==='highlighter:markdown:preview')return compileFence(this.assertSource(opts.source||''),opts.language||'text',opts.metadata||'');
    if(name==='highlighter:markdown:fences')return {supported:['docs-code','docs-code-group','code-diff','code-file','code-playground','code-terminal']};
    if(name==='highlighter:markdown:doctor')return {ok:true,metadata:parseCodeMetadata('title="Example" lineNumbers highlight="2-4"'),components:this.registry.all('markdown')};
    if(name.startsWith('highlighter:ssr:')){const source=this.assertSource(opts.source||'const value = true;');const language=opts.language||'js';const html=base?.renderCodeBlock?.(source,{language,lineNumbers:true});return {ok:typeof html==='string'&&/data-rn-highlight-source-hash=/.test(html),language,sourceBytes:Buffer.byteLength(source),htmlBytes:Buffer.byteLength(String(html||'')),html:name.endsWith(':security')?undefined:html};}
    if(name.startsWith('highlighter:worker:')||name.startsWith('highlighter:cache:')){if(name==='highlighter:cache:clear')base?.clearCache?.();return {ok:true,runtime:base?.snapshot?.()?.runtime||null,operation:name};}
    if(name==='highlighter:performance:budget')return this.performance.analyze({manager:base,source:opts.source||'const value = true;',language:opts.language||'js',iterations:parseInteger(opts.iterations,100,1),budgetMs:Number(opts.budget||25)});
    if(name==='highlighter:performance:report')return {ok:true,benchmark:base?.benchmark?.({iterations:parseInteger(opts.iterations,1000,1),language:opts.language||'js'}),snapshot:base?.metrics?.()||null};
    if(name.startsWith('highlighter:release:')){const manifest=await this.manifest.verify({required:true,compareCurrent:true});const source=await this.sourceAnalyzer.analyze({manager:base,source:'const value = true;',language:'js'});return {ok:manifest.ok&&source.ok,manifest,source,report:name.endsWith(':report')?await this.doctor():undefined};}
    if(name.endsWith(':doctor')){const integration=name.split(':')[1];return this.integrations[integration]?.probe?.()||{ok:false,available:false,integration};}
    if(name==='highlighter:studio:serve'){if(!this.server)this.server=new CodeHighlighterStudioServer({manager:this,host:opts.host||this.settings.host,port:parseInteger(opts.port,this.settings.port,0,65535),token:opts.token});return this.server.start({allowRemote:parseBoolean(opts['allow-remote']),signal:context.signal,assertTransportStartAllowed:context.assertTransportStartAllowed});}
    return {ok:true,command:name,snapshot:await this.snapshot()};
  }
  async close(){await this.server?.close?.();this.server=null;}
}
