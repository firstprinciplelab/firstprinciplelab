'use strict';

import path from 'node:path';
import {
  parseBoolean, parseInteger, projectDiagnostic, resolveService, rootOf,
} from './support/index.js';
import { resolveWebSocketStudioCompatibility } from './compatibility/CompatibilityProfile.js';
import WebSocketDefinitionRegistry from './registry/WebSocketDefinitionRegistry.js';
import WebSocketStoryRegistry from './registry/WebSocketStoryRegistry.js';
import WebSocketScenarioRegistry from './registry/WebSocketScenarioRegistry.js';
import WebSocketPresetRegistry from './registry/WebSocketPresetRegistry.js';
import WebSocketSourceDiscovery from './discovery/WebSocketSourceDiscovery.js';
import WebSocketContractCompiler from './compiler/WebSocketContractCompiler.js';
import WebSocketClientManifestCompiler from './compiler/WebSocketClientManifestCompiler.js';
import WebSocketRouteGraphCompiler from './compiler/WebSocketRouteGraphCompiler.js';
import WebSocketParityCompiler from './compiler/WebSocketParityCompiler.js';
import WebSocketApplicationCompiler from './compiler/WebSocketApplicationCompiler.js';
import WebSocketContractAnalyzer from './analysis/WebSocketContractAnalyzer.js';
import WebSocketSecurityAnalyzer from './analysis/WebSocketSecurityAnalyzer.js';
import WebSocketDeliveryAnalyzer from './analysis/WebSocketDeliveryAnalyzer.js';
import WebSocketGraphAnalyzer from './analysis/WebSocketGraphAnalyzer.js';
import WebSocketEnvironmentAnalyzer from './analysis/WebSocketEnvironmentAnalyzer.js';
import WebSocketIntegrationAnalyzer from './analysis/WebSocketIntegrationAnalyzer.js';
import WebSocketRuntimeAnalyzer from './analysis/WebSocketRuntimeAnalyzer.js';
import WebSocketStudioValidator from './validation/WebSocketStudioValidator.js';
import WebSocketLintReport from './validation/WebSocketLintReport.js';
import WebSocketStudioManifestCompiler from './manifest/WebSocketStudioManifestCompiler.js';
import WebSocketStudioManifestManager from './manifest/WebSocketStudioManifestManager.js';
import WebSocketStudioManifestValidator from './manifest/WebSocketStudioManifestValidator.js';
import WebSocketStudioGenerator from './generation/WebSocketStudioGenerator.js';
import WebSocketSimulationHarness from './simulation/WebSocketSimulationHarness.js';
import WebSocketScenarioRunner from './testing/WebSocketScenarioRunner.js';
import WebSocketSnapshotManager from './testing/WebSocketSnapshotManager.js';
import WebSocketDefinitionRegistrar from './runtime/WebSocketDefinitionRegistrar.js';
import WebSocketStudioWatcher from './runtime/WebSocketStudioWatcher.js';
import WebSocketStudioHttpBridge from './runtime/WebSocketStudioHttpBridge.js';

function normalizedSettings(input={}) {
  const profileName=String(input.profile||process.env.WS_STUDIO_PROFILE||'enterprise').trim().toLowerCase();
  const compatibility=resolveWebSocketStudioCompatibility(profileName);
  const csv=(value,fallback)=>String(value??fallback).split(',').map((entry)=>entry.trim()).filter(Boolean);
  const manifest=input.manifest&&typeof input.manifest==='object'?input.manifest:{};
  const limits=input.limits&&typeof input.limits==='object'?input.limits:{};
  const watch=input.watch&&typeof input.watch==='object'?input.watch:{};
  const diagnostic=input.diagnostic&&typeof input.diagnostic==='object'?input.diagnostic:{};
  const lifecycle=input.lifecycle&&typeof input.lifecycle==='object'?input.lifecycle:{};
  if(lifecycle.allowTransportStart===true||lifecycle.allowTransportAutoStart===true||lifecycle.allowControlPlaneListener===true){
    throw new Error('WebSocket Studio is transport-passive and cannot own listeners.');
  }
  return Object.freeze({
    enabled: input.enabled ?? parseBoolean(process.env.WS_STUDIO_ENABLED,true),
    profile: profileName,
    compatibility,
    strict: input.strict ?? parseBoolean(process.env.WS_STUDIO_STRICT,compatibility.strictConfiguration),
    failFast: input.failFast ?? parseBoolean(process.env.WS_STUDIO_FAIL_FAST,compatibility.failFast),
    discovery: input.discovery ?? parseBoolean(process.env.WS_STUDIO_DISCOVERY,compatibility.discoverOnBoot),
    discoveryPaths: input.discoveryPaths||csv(process.env.WS_STUDIO_DISCOVERY_PATHS,'app/Websocket,resources/websocket-studio/definitions,resources/websocket-studio/stories,resources/websocket-studio/scenarios'),
    sourceDirectories: input.sourceDirectories||csv(process.env.WS_STUDIO_SOURCE_DIRS,'app/Websocket,routes/ws,resources/assets/js/websocket,resources/websocket-studio'),
    registerCommands: input.registerCommands ?? parseBoolean(process.env.WS_STUDIO_REGISTER_COMMANDS,true),
    registerDefinitions: input.registerDefinitions ?? parseBoolean(process.env.WS_STUDIO_REGISTER_DEFINITIONS,compatibility.registerDefinitionsOnBoot),
    manifestPath: String(input.manifestPath||manifest.path||process.env.WS_STUDIO_MANIFEST_PATH||'storage/framework/ws-studio/manifests/ws-studio.json'),
    manifestRequired: input.manifestRequired ?? manifest.required ?? parseBoolean(process.env.WS_STUDIO_MANIFEST_REQUIRED,compatibility.requireManifest),
    manifestVerifyOnBoot: input.manifestVerifyOnBoot ?? manifest.verifyOnBoot ?? parseBoolean(process.env.WS_STUDIO_MANIFEST_VERIFY_ON_BOOT,compatibility.verifyManifestOnBoot),
    manifestRequireSignature: input.manifestRequireSignature ?? manifest.requireSignature ?? parseBoolean(process.env.WS_STUDIO_MANIFEST_REQUIRE_SIGNATURE,false),
    manifestHmacKey: input.manifestHmacKey||manifest.hmacKey||process.env.WS_STUDIO_MANIFEST_HMAC_KEY||null,
    maxDefinitions: parseInteger(input.maxDefinitions??limits.definitions??process.env.WS_STUDIO_MAX_DEFINITIONS,compatibility.limits.maxDefinitions,{min:1}),
    maxSourceBytes: parseInteger(input.maxSourceBytes??limits.sourceBytes??process.env.WS_STUDIO_MAX_SOURCE_BYTES,8*1024*1024,{min:1}),
    maxManifestBytes: parseInteger(input.maxManifestBytes??limits.manifestBytes??process.env.WS_STUDIO_MAX_MANIFEST_BYTES,compatibility.limits.maxManifestBytes,{min:1}),
    maxGraphNodes: parseInteger(input.maxGraphNodes??limits.graphNodes??process.env.WS_STUDIO_MAX_GRAPH_NODES,compatibility.limits.maxGraphNodes,{min:1}),
    maxGraphEdges: parseInteger(input.maxGraphEdges??limits.graphEdges??process.env.WS_STUDIO_MAX_GRAPH_EDGES,compatibility.limits.maxGraphEdges,{min:1}),
    maxIssues: parseInteger(input.maxIssues??limits.issues??process.env.WS_STUDIO_MAX_ISSUES,compatibility.limits.maxIssues,{min:1}),
    watchDebounceMs: parseInteger(input.watchDebounceMs??watch.debounceMs??process.env.WS_STUDIO_WATCH_DEBOUNCE_MS,100,{min:10}),
    diagnostic: Object.freeze({maxDepth:parseInteger(diagnostic.maxDepth??process.env.WS_STUDIO_DIAGNOSTIC_MAX_DEPTH,12,{min:1,max:64}),maxEntries:parseInteger(diagnostic.maxEntries??process.env.WS_STUDIO_DIAGNOSTIC_MAX_ENTRIES,256,{min:1}),maxArrayItems:parseInteger(diagnostic.maxArrayItems??process.env.WS_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS,256,{min:1}),maxStringBytes:parseInteger(diagnostic.maxStringBytes??process.env.WS_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES,16384,{min:64}),maxNodes:parseInteger(diagnostic.maxNodes??process.env.WS_STUDIO_DIAGNOSTIC_MAX_NODES,10000,{min:64}),includeStack:diagnostic.includeStack??parseBoolean(process.env.WS_STUDIO_DIAGNOSTIC_INCLUDE_STACK,false)}),
  });
}

export class WebSocketStudioManager {
  constructor(options={}) {
    this.app=options.app||null; this.root=path.resolve(options.root||rootOf(this.app)); this.runtime=options.runtime||resolveService(this.app,'ws.manager',null,{passive:true}); this.providerSettings=options.providerSettings||options.wsSettings||{}; this.settings=normalizedSettings(options.settings||{});
    this.registry=options.registry||new WebSocketDefinitionRegistry({app:this.app,root:this.root,paths:this.settings.discoveryPaths,maxDefinitions:this.settings.maxDefinitions});
    this.stories=new WebSocketStoryRegistry(this.registry); this.scenarios=new WebSocketScenarioRegistry(this.registry); this.presets=new WebSocketPresetRegistry();
    this.sourceDiscovery=new WebSocketSourceDiscovery({app:this.app,root:this.root,directories:this.settings.sourceDirectories,maxSourceBytes:this.settings.maxSourceBytes});
    this.contractCompiler=new WebSocketContractCompiler({registry:this.registry,maxBytes:this.settings.maxManifestBytes}); this.clientCompiler=new WebSocketClientManifestCompiler({registry:this.registry,maxBytes:this.settings.maxManifestBytes});
    this.graphCompiler=new WebSocketRouteGraphCompiler({registry:this.registry,maxNodes:this.settings.maxGraphNodes,maxEdges:this.settings.maxGraphEdges}); this.parityCompiler=new WebSocketParityCompiler(); this.applicationCompiler=new WebSocketApplicationCompiler({registry:this.registry});
    this.contractAnalyzer=new WebSocketContractAnalyzer(); this.securityAnalyzer=new WebSocketSecurityAnalyzer({profile:this.settings.compatibility,settings:this.providerSettings}); this.deliveryAnalyzer=new WebSocketDeliveryAnalyzer(); this.graphAnalyzer=new WebSocketGraphAnalyzer(); this.environmentAnalyzer=new WebSocketEnvironmentAnalyzer(this.providerSettings); this.integrationAnalyzer=new WebSocketIntegrationAnalyzer(this.app,this.runtime); this.runtimeAnalyzer=new WebSocketRuntimeAnalyzer(this.runtime); this.validator=new WebSocketStudioValidator();
    this.manifestValidator=new WebSocketStudioManifestValidator({maxBytes:this.settings.maxManifestBytes,hmacKey:this.settings.manifestHmacKey});
    this.manifest=new WebSocketStudioManifestManager({root:this.root,path:this.settings.manifestPath,validator:this.manifestValidator,compiler:new WebSocketStudioManifestCompiler({registry:this.registry,sourceDiscovery:this.sourceDiscovery,contractCompiler:this.contractCompiler,clientCompiler:this.clientCompiler,graphCompiler:this.graphCompiler,maxBytes:this.settings.maxManifestBytes,analyzers:[this.contractAnalyzer,this.securityAnalyzer,this.deliveryAnalyzer,this.environmentAnalyzer]})});
    this.generator=new WebSocketStudioGenerator({app:this.app,root:this.root}); this.simulation=new WebSocketSimulationHarness({registry:this.registry}); this.scenarioRunner=new WebSocketScenarioRunner({manager:this}); this.snapshots=new WebSocketSnapshotManager({root:this.root}); this.registrar=new WebSocketDefinitionRegistrar({app:this.app,registry:this.registry}); this.httpBridge=new WebSocketStudioHttpBridge({manager:this});
    this.discovered=false; this.booted=false; this.lastDiscovery=null; this.lastRegistration=null; this.watcher=null;
  }

  diagnostic(value){return projectDiagnostic(value,this.settings.diagnostic);}
  async ensureDefinitions(options={}){if(this.discovered&&!options.refresh)return this.registry;if(options.refresh){this.registry.entries.clear();this.registry.byId.clear();this.registry.revision++;this.registrar.clear();}this.lastDiscovery=await this.registry.discover({replace:options.replace===true});this.discovered=true;if(this.settings.compatibility.freezeDefinitions)this.registry.freeze();return this.registry;}
  async boot(context={}){if(this.booted||!this.settings.enabled)return this;if(this.settings.discovery)await this.ensureDefinitions();if(this.settings.registerDefinitions)this.lastRegistration=await this.registrar.registerAll({context});if(this.settings.manifestVerifyOnBoot){const current=this.settings.discovery?await this.manifest.build({profile:this.settings.profile}):null;const verification=await this.manifest.verify({required:this.settings.manifestRequired,expected:current,requireSignature:this.settings.manifestRequireSignature});if(!verification.ok&&this.settings.failFast){const error=new Error('WebSocket Studio manifest verification failed during boot.');error.verification=verification;throw error;}}this.booted=true;return this;}
  async catalog(kind=null){await this.ensureDefinitions();return this.registry.all(kind).map(({implementation,...entry})=>this.diagnostic(entry));}
  async show(id,kind=null){await this.ensureDefinitions();const {implementation,...entry}=this.registry.require(id,kind);return this.diagnostic(entry);}
  async sources(){return this.sourceDiscovery.discover();}
  async contracts(){await this.ensureDefinitions();return this.contractCompiler.compile({profile:this.settings.profile});}
  async clientManifest(){await this.ensureDefinitions();return this.clientCompiler.compile();}
  async graph(){await this.ensureDefinitions();return this.graphCompiler.compile();}
  existingServerClientManifest(){const router=resolveService(this.app,'routes.ws',null,{passive:true})||resolveService(this.app,'router.ws',null,{passive:true});try{if(typeof router?.clientManifest==='function')return router.clientManifest({includeUnnamed:false});if(typeof router?.list==='function'){const routes=router.list().map((entry)=>typeof entry?.manifest==='function'?entry.manifest():entry);return{schemaVersion:1,protocol:'ws',routes:routes.filter((entry)=>['event','outbound'].includes(entry.kind)).map((entry)=>({name:entry.name,direction:entry.direction,namespace:entry.namespace||entry.matcher?.namespace,event:entry.event||entry.matcher?.event,ack:entry.ack,maxPayloadBytes:entry.maxPayloadBytes,timeoutMs:entry.timeoutMs}))};}}catch(error){return{error:error?.message||String(error),routes:[]};}return null;}
  async parity(options={}){const client=await this.clientManifest();const server=options.serverManifest||this.existingServerClientManifest()||client;return this.parityCompiler.compare(server.routes||[],client.routes||[]);}
  async analyses(){await this.ensureDefinitions();const graph=await this.graph();return{contracts:this.contractAnalyzer.analyze(this.registry),security:this.securityAnalyzer.analyze(this.registry),delivery:this.deliveryAnalyzer.analyze(this.registry),graph:this.graphAnalyzer.analyze(graph),environment:this.environmentAnalyzer.analyze(),integrations:this.integrationAnalyzer.all(),runtime:this.runtimeAnalyzer.analyze(),parity:await this.parity(),sources:await this.sources()};}
  async validate(options={}){await this.ensureDefinitions({refresh:options.refresh});const analyses=await this.analyses();const issues=[...this.validator.validate(this.registry,{strict:options.strict}).issues,...analyses.contracts.issues,...analyses.security.issues,...analyses.delivery.issues,...analyses.graph.issues,...analyses.environment.issues,...analyses.parity.issues,...analyses.sources.issues].slice(0,this.settings.maxIssues);const report=new WebSocketLintReport(issues).toJSON();const strict=options.strict??this.settings.strict;return{...report,strict,truncated:issues.length>=this.settings.maxIssues,ok:strict?issues.every((entry)=>!['warning','error','critical'].includes(entry.severity)):issues.every((entry)=>!['error','critical'].includes(entry.severity))};}
  async manifestStatus(options={}){return this.manifest.verify({required:options.required??this.settings.manifestRequired,expected:options.compareCurrent?await this.manifest.build({profile:this.settings.profile}):null,requireSignature:options.requireSignature??this.settings.manifestRequireSignature});}
  runtimeSnapshot(){return this.runtimeAnalyzer.analyze();}
  async doctor(options={}){const sections={};for(const [name,operation] of Object.entries({validation:()=>this.validate({strict:options.strict,refresh:options.refresh}),manifest:()=>this.manifestStatus({required:options.requireManifest,compareCurrent:options.compareCurrent,requireSignature:options.requireSignature}),runtime:()=>this.runtimeSnapshot(),integrations:()=>this.integrationAnalyzer.all(),sources:()=>this.sources(),parity:()=>this.parity()})){try{sections[name]=await operation();}catch(error){sections[name]={ok:false,error:{name:error?.name||'Error',code:error?.code||null,message:error?.message||String(error)}};}}
    const ok=this.settings.enabled&&sections.validation?.ok!==false&&sections.manifest?.ok!==false&&sections.parity?.ok!==false;return this.diagnostic({ok,enabled:this.settings.enabled,profile:this.settings.profile,environment:process.env.APP_ENV||process.env.NODE_ENV||'development',root:this.root,definitions:this.registry.all().length,discovery:this.lastDiscovery,registration:this.lastRegistration,...sections,transportOwnership:'forbidden',backgroundOwnership:'explicit-only',remediation:{manifest:sections.manifest?.missing?'Run: node raw ws:manifest:build --write':null}});}
  async health(){const doctor=await this.doctor({requireManifest:false});return{ok:doctor.ok,enabled:doctor.enabled,profile:doctor.profile,definitions:doctor.definitions,runtime:doctor.runtime,manifest:doctor.manifest};}
  async release(options={}){const validation=await this.validate({strict:true});const manifest=await this.manifestStatus({required:options.requireManifest??true,compareCurrent:true,requireSignature:options.requireSignature});const parity=await this.parity();const blockers=[];if(!validation.ok)blockers.push({code:'WS_RELEASE_VALIDATION',message:'WebSocket Studio validation failed.'});if(!manifest.ok)blockers.push({code:'WS_RELEASE_MANIFEST',message:'WebSocket Studio manifest verification failed.'});if(!parity.ok)blockers.push({code:'WS_RELEASE_PARITY',message:'Server/client route parity failed.'});return{ok:blockers.length===0,blockers,validation,manifest,parity,runtime:this.runtimeSnapshot(),evidence:{manifest:manifest.buildId||manifest.manifest?.buildId||null,definitions:this.registry.all().length,generatedAt:new Date().toISOString()}};}
  async generate(kind,name,options={}){return this.generator.generate(kind,name,options);}
  async runScenario(id){await this.ensureDefinitions();return this.scenarioRunner.run(this.scenarios.require(id));}
  async snapshotScenario(id,options={}){const result=await this.runScenario(id);return options.update?this.snapshots.update(id,result):this.snapshots.compare(id,result);}
  async simulate(type,options={}){return this.simulation.simulate(type,options);}
  async startWatch(options={}){if(!this.watcher)this.watcher=new WebSocketStudioWatcher({app:this.app,root:this.root,debounceMs:options.debounceMs||this.settings.watchDebounceMs,persistent:options.persistent===true,callback:async(event)=>{this.discovered=false;this.registrar.clear();await this.ensureDefinitions({refresh:true});if(this.settings.registerDefinitions)this.lastRegistration=await this.registrar.registerAll({event});}});return this.watcher.start();}
  watchStatus(){return this.watcher?.status()||{active:false};}
  async close(){await this.watcher?.close?.();this.watcher=null;}
}
export default WebSocketStudioManager;
