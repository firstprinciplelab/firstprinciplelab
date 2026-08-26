'use strict';

import { buildTcpClientManifest } from '../tcp/TcpClientManifest.js';
import { buildUdpClientManifest } from '../udp/UdpClientManifest.js';

export default class ProtocolClientRouteDoctorCommand {
  static command = 'protocol:client-routes:doctor';
  static signature = 'protocol:client-routes:doctor {--json}';
  static description = 'Inspect RawNode TCP/UDP server-client route symmetry and manifest readiness.';
  static dependencies = ['app'];

  constructor(app) { this.app = app; }

  async handle() {
    const manager = safeResolve(this.app, 'routes.manager') || safeResolve(this.app, 'routes');
    const tcp = buildTcpClientManifest({ routeManager: manager });
    const udp = buildUdpClientManifest({ routeManager: manager });
    return {
      ok: tcp.routes.length > 0 || udp.routes.length > 0,
      tcp: summary(tcp),
      udp: summary(udp),
    };
  }
}

function summary(manifest) {
  return {
    protocolVersion: manifest.protocolVersion,
    fingerprint: manifest.fingerprint,
    routes: manifest.routes.length,
    clientToServer: manifest.routes.filter((route) => route.direction === 'client-to-server').length,
    serverToClient: manifest.routes.filter((route) => route.direction === 'server-to-client').length,
  };
}
function safeResolve(app, key) { try { return app?.resolve?.(key) || null; } catch { return null; } }
