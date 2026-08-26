'use strict';

import { LiveComponent, action } from '#live';

export default class ConnectionDiagnostics extends LiveComponent {
  static key = 'docs-connection-diagnostics';
  static view = 'live.docs.connection-diagnostics';
  static explicitActions = true;
  static actions = { ping: action() };

  async mount() { await super.mount({ pings: 0, lastPingAt: null }); }
  ping() { this.state.pings++; this.state.lastPingAt = new Date().toISOString(); this.emit('docs:connection-ping', { at: this.state.lastPingAt }); }
}
