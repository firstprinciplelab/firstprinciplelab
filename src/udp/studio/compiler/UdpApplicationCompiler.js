'use strict';
import { deepFreeze } from '../support/index.js';
export class UdpApplicationCompiler {
  constructor(options = {}) { this.registry = options.registry; }
  compile(id = null) {
    const applications = this.registry.all('application')
      .filter((entry) => !id || entry.id === id)
      .map((entry) => ({
        id: entry.id,
        version: entry.version,
        server: entry.server || 'default',
        definitions: entry.definitions || [],
        clients: entry.clients || [],
        integrations: entry.integrations || [],
        security: entry.security || {},
      }));
    return deepFreeze({ applications });
  }
}
export default UdpApplicationCompiler;
