'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class ClientTcpApplicationDefinition extends TcpDefinition {
  static kind = 'client-application';
  static connection = 'default';
  static routes = Object.freeze([]);
  static middleware = Object.freeze([]);
  static reconnect = Object.freeze({ enabled: true, maxRetries: 10 });
  static describe() {
    return deepFreeze({
      ...super.describe(),
      connection: String(this.connection || 'default'),
      routes: uniqueStrings(this.routes),
      middleware: uniqueStrings(this.middleware),
      reconnect: {
        enabled: this.reconnect?.enabled !== false,
        maxRetries: Math.max(0, Number(this.reconnect?.maxRetries) || 0),
      },
    });
  }
}
export default ClientTcpApplicationDefinition;
