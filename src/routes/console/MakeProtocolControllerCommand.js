'use strict';
// src/routes/console/MakeProtocolControllerCommand.js
import path from 'node:path';
import { createClassFile, controllerTemplate, protocolDefinition } from './GeneratorSupport.js';
export class MakeProtocolControllerCommand {
  constructor(app, protocol) { this.app = app; this.protocol = protocol; this.signature = `make:${protocol}-controller {name} {--force}`; this.description = `Create a RawNode ${protocol.toUpperCase()} controller.`; }
  async handle(name, options = {}) { const root = this.app?.rootPath || process.cwd(); const definition = protocolDefinition(this.protocol); return await createClassFile({ rootPath: root, name, force: options.force === true, directory: path.join('app', definition.directory, 'Controllers'), render: (className) => controllerTemplate(this.protocol, className) }); }
}
export class MakeWsControllerCommand extends MakeProtocolControllerCommand { constructor(app) { super(app, 'ws'); } }
export class MakeTcpApplicationControllerCommand extends MakeProtocolControllerCommand { constructor(app) { super(app, 'tcp'); this.signature = 'make:tcp-application-controller {name} {--force}'; } }
export class MakeUdpControllerCommand extends MakeProtocolControllerCommand { constructor(app) { super(app, 'udp'); } }
