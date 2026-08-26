'use strict';
// src/routes/console/ProtocolRoutesCommand.js
export class ProtocolRoutesCommand {
  constructor(app, protocol) { this.app = app; this.protocol = protocol; this.signature = `${protocol}:routes {--json}`; this.description = `List RawNode ${protocol.toUpperCase()} application routes.`; }
  async handle() { const manager = this.app?.resolve?.('routes.manager') || this.app?.resolve?.('routes'); return manager?.list?.({ protocol: this.protocol }) || []; }
}
export class WsRoutesCommand extends ProtocolRoutesCommand { constructor(app) { super(app, 'ws'); } }
export class TcpApplicationRoutesCommand extends ProtocolRoutesCommand { constructor(app) { super(app, 'tcp'); this.signature = 'tcp:application-routes {--json}'; } }
export class UdpRoutesCommand extends ProtocolRoutesCommand { constructor(app) { super(app, 'udp'); } }


