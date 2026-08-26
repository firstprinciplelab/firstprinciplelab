'use strict';
// src/routes/console/MakeProtocolMiddlewareCommand.js
import path from 'node:path';
import { createClassFile, middlewareTemplate, policyTemplate, protocolDefinition } from './GeneratorSupport.js';
export class MakeProtocolMiddlewareCommand {
  constructor(app, protocol) { this.app = app; this.protocol = protocol; this.signature = `make:${protocol}-middleware {name} {--force}`; this.description = `Create RawNode ${protocol.toUpperCase()} route middleware.`; }
  async handle(name, options = {}) { const root = this.app?.rootPath || process.cwd(); const definition = protocolDefinition(this.protocol); return await createClassFile({ rootPath: root, name, force: options.force === true, directory: path.join('app', definition.directory, 'Middleware'), render: (className) => middlewareTemplate(this.protocol, className) }); }
}
export class MakeProtocolPolicyCommand {
  constructor(app, protocol) { this.app = app; this.protocol = protocol; this.signature = `make:${protocol}-policy {name} {--force}`; this.description = `Create a RawNode ${protocol.toUpperCase()} route policy.`; }
  async handle(name, options = {}) { const root = this.app?.rootPath || process.cwd(); const definition = protocolDefinition(this.protocol); return await createClassFile({ rootPath: root, name, force: options.force === true, directory: path.join('app', definition.directory, 'Policies'), render: (className) => policyTemplate(this.protocol, className) }); }
}
export class MakeWsMiddlewareCommand extends MakeProtocolMiddlewareCommand { constructor(app) { super(app, 'ws'); } }
export class MakeUdpMiddlewareCommand extends MakeProtocolMiddlewareCommand { constructor(app) { super(app, 'udp'); } }
export class MakeWsPolicyCommand extends MakeProtocolPolicyCommand { constructor(app) { super(app, 'ws'); } }
export class MakeUdpPolicyCommand extends MakeProtocolPolicyCommand { constructor(app) { super(app, 'udp'); } }


