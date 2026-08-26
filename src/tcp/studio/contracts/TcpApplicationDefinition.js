'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class TcpApplicationDefinition extends TcpDefinition {
  static kind = 'application';
  static connection = 'default';
  static definitions = Object.freeze([]);
  static middleware = Object.freeze([]);
  static clients = Object.freeze([]);
  static autoRegister = false;
  static describe() {
    return deepFreeze({
      ...super.describe(),
      connection: String(this.connection || 'default'),
      definitions: uniqueStrings(this.definitions),
      middleware: uniqueStrings(this.middleware),
      clients: uniqueStrings(this.clients),
    });
  }
  static async register(router, context = {}) {
    const contract = this.describe();
    for (const id of contract.definitions) {
      const entry = context.registry?.get?.(id);
      if (!entry?.implementation?.registerServer) continue;
      const handler = context.handlers?.[id]
        || context.handlerFor?.(entry)
        || null;
      entry.implementation.registerServer(router, handler);
    }
    return router;
  }
}
export default TcpApplicationDefinition;
