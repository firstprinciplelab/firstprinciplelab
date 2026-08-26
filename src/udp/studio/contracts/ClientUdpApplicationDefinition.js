'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class ClientUdpApplicationDefinition extends UdpDefinition {
  static kind = 'client-application';
  static server = 'default';
  static routes = Object.freeze([]);
  static middleware = Object.freeze([]);
  static reconnect = Object.freeze({ enabled: true, maxRetries: 5 });
  static outbox = Object.freeze({ maximumItems: 2_048, maximumBytes: 8 * 1024 * 1024 });
  static requireValidatedPeer = false;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      server: String(this.server || 'default'),
      routes: uniqueStrings(this.routes),
      middleware: uniqueStrings(this.middleware),
      reconnect: {
        enabled: this.reconnect?.enabled !== false,
        maxRetries: Math.max(0, Number(this.reconnect?.maxRetries) || 5),
      },
      outbox: {
        maximumItems: Math.max(1, Number(this.outbox?.maximumItems) || 2_048),
        maximumBytes: Math.max(1_024, Number(this.outbox?.maximumBytes) || 8 * 1024 * 1024),
      },
      requireValidatedPeer: this.requireValidatedPeer === true,
    });
  }
}
export default ClientUdpApplicationDefinition;
