'use strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertNoSymlinkEscape, resolveInside, rootOf, sha256, writeAtomic } from '../support/index.js';
import * as templates from './TcpStudioTemplates.js';
import { resolveTcpStudioPreset } from './TcpStudioPresets.js';
function words(name){return String(name).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[^A-Za-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);}function cls(name,suffix=''){return words(name).map((part)=>part[0]?.toUpperCase()+part.slice(1)).join('')+suffix;}function slug(name){return String(name).replace(/([a-z0-9])([A-Z])/g,'$1-$2').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').toLowerCase();}
export class TcpStudioGenerator { constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.allowedRoots=new Set(options.allowedRoots||['app','src','config','resources','routes','database','storage','tests','types']);}
 target(relative){const normalized=String(relative).replaceAll('\\','/').replace(/^\/+/, '');const first=normalized.split('/')[0];if(!this.allowedRoots.has(first))throw new Error(`Generation target root [${first}] is not allowed.`);return resolveInside(this.root,normalized,'TCP Studio generation target');}
 artifact(kind,name,options={}){const base=cls(name),s=slug(name);const values={
  application:{path:`app/Tcp/Applications/${base}Application.js`,content:templates.applicationTemplate(name,options)},
  rpc:{path:`app/Tcp/Rpc/${base}Rpc.js`,content:templates.rpcTemplate(name,options)},
  command:{path:`app/Tcp/Commands/${base}Command.js`,content:templates.commandTemplate(name,options)},
  event:{path:`app/Tcp/Events/${base}Event.js`,content:templates.eventTemplate(name,options)},
  broadcast:{path:`app/Tcp/Broadcasts/${base}Broadcast.js`,content:templates.broadcastTemplate(name,options)},
  stream:{path:`app/Tcp/Streams/${base}Stream.js`,content:templates.streamTemplate(name)},
  contract:{path:`app/Tcp/Contracts/${base}Contract.js`,content:templates.contractTemplate(name)},
  room:{path:`app/Tcp/Rooms/${base}Room.js`,content:templates.roomTemplate(name)},
  presence:{path:`app/Tcp/Presence/${base}Presence.js`,content:templates.presenceTemplate(name)},
  durability:{path:`app/Tcp/Durability/${base}Durability.js`,content:templates.durabilityTemplate(name)},
  recovery:{path:`app/Tcp/Recovery/${base}Recovery.js`,content:templates.recoveryTemplate(name)},
  codec:{path:`app/Tcp/Codecs/${base}Codec.js`,content:templates.codecTemplate(name)},
  client:{path:`app/Tcp/Clients/${base}ClientApplication.js`,content:templates.clientApplicationTemplate(name,options)},
  'client-application':{path:`resources/clients/tcp/applications/${base}ClientApplication.js`,content:templates.clientApplicationTemplate(name,options)},
  'client-router':{path:`resources/clients/tcp/routers/${base}ClientRouter.js`,content:templates.clientRouterTemplate(name)},
  'client-route':{path:`resources/clients/tcp/routes/${s}.js`,content:templates.clientRouteTemplate(name,options)},
  'client-controller':{path:`resources/clients/tcp/controllers/${base}ClientController.js`,content:templates.clientControllerTemplate(name)},
  'client-middleware':{path:`resources/clients/tcp/middleware/${base}ClientMiddleware.js`,content:templates.clientMiddlewareTemplate(name)},
  story:{path:`resources/tcp-studio/stories/${s}/default.js`,content:templates.storyTemplate(name)},
  scenario:{path:`resources/tcp-studio/scenarios/${s}.js`,content:templates.scenarioTemplate(name)},
  integration:{path:`app/Tcp/Integrations/${base}TcpIntegration.js`,content:templates.integrationTemplate(name)},
  controller:{path:`app/Tcp/Controllers/${base}Controller.js`,content:templates.serverControllerTemplate(name)},
  route:{path:`routes/tcp/${s}.js`,content:templates.routeTemplate(name,options)},
  test:{path:`tests/Tcp/${base}/${base}Application.test.js`,content:templates.testTemplate(name)},
 };
 const value=values[kind];if(!value)throw new Error(`Unsupported TCP Studio generator [${kind}].`);return value;}
 featureArtifacts(name,options={}){const preset=resolveTcpStudioPreset(options.preset||'device-gateway');const command=preset.command||`${name}Command`,broadcast=preset.broadcast||`${name}Updated`,room=preset.room||name,presence=preset.presence||'Client';const common={...options,codec:options.codec||preset.codec,withDurability:options.withDurability||preset.durability,withRecovery:options.withRecovery||preset.recovery};const operationKind=preset.kind==='rpc'?'rpc':'command';const output=[this.artifact('application',name,common),this.artifact('controller',name,common),this.artifact(operationKind,command,{...common,event:slug(command).replaceAll('-',':'),path:`/${slug(command)}`}),this.artifact('broadcast',broadcast,{...common,event:slug(broadcast).replaceAll('-',':')}),this.artifact('room',room,common),this.artifact('presence',presence,common),this.artifact('contract',`${name}Contract`,common),this.artifact('client-application',name,common),this.artifact('client-router',name,common),this.artifact('client-route',command,{...common,event:slug(command).replaceAll('-',':')}),this.artifact('client-controller',name,common),this.artifact('route',name,{...common,commandClass:`${cls(command)}${operationKind==='rpc'?'Rpc':'Command'}`}),this.artifact('story',command,common),this.artifact('scenario',name,common),this.artifact('test',name,common)];if(preset.stream||options.withStream)output.push(this.artifact('stream',name,common));if(common.withDurability)output.push(this.artifact('durability',name,common));if(common.withRecovery)output.push(this.artifact('recovery',name,common));if(options.withCodec||preset.codec&&preset.codec!=='object')output.push(this.artifact('codec',name,common));return output;}
 async plan(kind,name,options={}){const artifacts=['feature','realtime-app'].includes(kind)?this.featureArtifacts(name,options):[this.artifact(kind,name,options)];const files=[];for(const artifact of artifacts){const absolute=this.target(artifact.path);await assertNoSymlinkEscape(this.root,absolute);let current=null;try{current=await fs.readFile(absolute,'utf8');}catch(error){if(error?.code!=='ENOENT')throw error;}const status=current===null?'create':current===artifact.content?'unchanged':options.force?'replace':'conflict';files.push({path:artifact.path,absolute,content:artifact.content,status,currentHash:current===null?null:sha256(current),nextHash:sha256(artifact.content),...(options.diff?{current,next:artifact.content}:{})});}return{schemaVersion:1,operation:'generate',artifact:kind,name:String(name),dryRun:options.dryRun===true,files,conflicts:files.filter((entry)=>entry.status==='conflict').map((entry)=>entry.path)};}
 async apply(plan){if(plan.conflicts.length)throw new Error(`TCP generation conflicts: ${plan.conflicts.join(', ')}`);const writes=[];try{for(const file of plan.files){if(file.status==='unchanged')continue;let backup=null;try{backup=await fs.readFile(file.absolute);}catch(error){if(error?.code!=='ENOENT')throw error;}writes.push({file,backup});await writeAtomic(file.absolute,file.content,{mode:0o644});}return{...plan,ok:true,applied:true,written:writes.map((entry)=>entry.file.path)};}catch(error){for(const entry of writes.reverse()){if(entry.backup===null)await fs.rm(entry.file.absolute,{force:true});else await writeAtomic(entry.file.absolute,entry.backup,{mode:0o644});}throw error;}}
 async generate(kind,name,options={}){const plan=await this.plan(kind,name,options);return options.dryRun?plan:this.apply(plan);}}
export default TcpStudioGenerator;
