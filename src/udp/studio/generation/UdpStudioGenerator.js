'use strict';
import path from 'node:path';
import { rootOf } from '../support/index.js';
import UdpGenerationTransaction from './UdpGenerationTransaction.js';
import { resolveUdpStudioPreset } from './UdpStudioPresets.js';
import * as templates from './UdpStudioTemplates.js';

export class UdpStudioGenerator {
 constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.transaction=new UdpGenerationTransaction({root:this.root});}
 artifact(kind,name,options={}){const base=templates.className(name);const s=templates.slug(name);const values={
  application:{path:`app/Udp/Applications/${base}Application.js`,content:templates.applicationTemplate(name)},
  datagram:{path:`app/Udp/Datagrams/${base}Datagram.js`,content:templates.datagramTemplate(name,options)},
  command:{path:`app/Udp/Commands/${base}Command.js`,content:templates.commandTemplate(name,options)},
  query:{path:`app/Udp/Queries/${base}Query.js`,content:templates.queryTemplate(name,options)},
  event:{path:`app/Udp/Events/${base}Event.js`,content:templates.eventTemplate(name,options)},
  broadcast:{path:`app/Udp/Broadcasts/${base}Broadcast.js`,content:templates.broadcastTemplate(name,options)},
  'peer-group':{path:`app/Udp/Groups/${base}PeerGroup.js`,content:templates.peerGroupTemplate(name)},
  presence:{path:`app/Udp/Presence/${base}Presence.js`,content:templates.presenceTemplate(name)},
  contract:{path:`app/Udp/Contracts/${base}Contract.js`,content:templates.contractTemplate(name)},
  reliability:{path:`app/Udp/Reliability/${base}Reliability.js`,content:templates.reliabilityTemplate(name)},
  handshake:{path:`app/Udp/Handshake/${base}HandshakePolicy.js`,content:templates.handshakeTemplate(name)},
  encryption:{path:`app/Udp/Encryption/${base}EncryptionPolicy.js`,content:templates.encryptionTemplate(name)},
  compression:{path:`app/Udp/Compression/${base}CompressionPolicy.js`,content:templates.compressionTemplate(name)},
  codec:{path:`app/Udp/Codecs/${base}Codec.js`,content:templates.codecTemplate(name)},
  durability:{path:`app/Udp/Durability/${base}DurableChannel.js`,content:templates.durabilityTemplate(name)},
  recovery:{path:`app/Udp/Recovery/${base}Recovery.js`,content:templates.recoveryTemplate(name)},
  client:{path:`resources/clients/udp/applications/${base}ClientApplication.js`,content:templates.clientApplicationTemplate(name)},
  'client-router':{path:`resources/clients/udp/routers/${base}ClientRouter.js`,content:templates.clientRouterTemplate(name)},
  'client-route':{path:`resources/clients/udp/routes/${s}.js`,content:templates.clientRouteTemplate(name,options)},
  'client-controller':{path:`resources/clients/udp/controllers/${base}ClientController.js`,content:templates.clientControllerTemplate(name)},
  'client-middleware':{path:`resources/clients/udp/middleware/${base}ClientMiddleware.js`,content:templates.clientMiddlewareTemplate(name)},
  controller:{path:`app/Udp/Controllers/${base}Controller.js`,content:templates.serverControllerTemplate(name)},
  route:{path:`routes/udp/${s}.js`,content:templates.routeTemplate(name,options)},
  story:{path:`resources/udp-studio/stories/${s}/default.js`,content:templates.storyTemplate(name)},
  scenario:{path:`resources/udp-studio/scenarios/${s}.js`,content:templates.scenarioTemplate(name)},
  integration:{path:`app/Udp/Integrations/${base}UdpIntegration.js`,content:templates.integrationTemplate(name)},
  test:{path:`tests/Udp/${base}/${base}Application.test.js`,content:templates.testTemplate(name)},
 };const value=values[kind];if(!value)throw new Error(`Unsupported UDP Studio generator [${kind}].`);return value;}
 featureArtifacts(name,options={}){const preset=resolveUdpStudioPreset(options.preset||'telemetry-reliable');const common={...options,preset};const operationKind=preset.kind||'command';const output=[this.artifact('application',name,common),this.artifact('controller',name,common),this.artifact(operationKind,name,common),this.artifact('event',`${name}Updated`,{...common,path:`${templates.id(name)}.updated`}),this.artifact('contract',name,common),this.artifact('reliability',name,common),this.artifact('handshake',name,common),this.artifact('encryption',name,common),this.artifact('client',name,common),this.artifact('client-router',name,common),this.artifact('client-route',name,{...common,path:templates.id(name)}),this.artifact('client-controller',name,common),this.artifact('route',name,{...common,commandClass:`${templates.className(name)}${operationKind[0].toUpperCase()+operationKind.slice(1)}`}),this.artifact('story',name,common),this.artifact('scenario',name,common),this.artifact('test',name,common)];if(preset.presence||options.withPresence){output.push(this.artifact('peer-group',name,common),this.artifact('presence',name,common));}if(preset.durability||options.withDurability)output.push(this.artifact('durability',name,common));if(preset.recovery||options.withRecovery)output.push(this.artifact('recovery',name,common));if(options.withCompression)output.push(this.artifact('compression',name,common));if(options.withCodec)output.push(this.artifact('codec',name,common));return output;}
 async plan(kind,name,options={}){if(!String(name||'').trim())throw new TypeError('UDP generator name is required.');const artifacts=['feature','realtime-app'].includes(kind)?this.featureArtifacts(name,options):[this.artifact(kind,name,options)];const plan=await this.transaction.plan(artifacts,options);return{schemaVersion:1,operation:'generate',artifact:kind,name:String(name),dryRun:options.dryRun===true,...plan};}
 async generate(kind,name,options={}){const plan=await this.plan(kind,name,options);return options.dryRun?plan:this.transaction.apply(plan);}
}
export default UdpStudioGenerator;
