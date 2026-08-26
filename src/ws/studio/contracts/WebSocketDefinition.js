'use strict';

import {
  deepFreeze,
  normalizeId,
  projectDiagnostic,
  uniqueStrings,
} from '../support/index.js';

export const WS_DEFINITION_KINDS = deepFreeze([
  'application', 'namespace', 'event', 'command', 'broadcast', 'room',
  'presence', 'contract', 'durability', 'recovery', 'rtc',
  'client-application', 'integration', 'story', 'scenario', 'fixture',
]);

export class WebSocketDefinition {
  static kind = 'contract';
  static id = null;
  static version = '1.0.0';
  static description = '';
  static tags = Object.freeze([]);
  static dependencies = Object.freeze([]);
  static metadata = Object.freeze({});
  static autoRegister = false;

  static describe() {
    const kind = String(this.kind || 'contract');
    if (!WS_DEFINITION_KINDS.includes(kind)) throw new TypeError(`Unsupported WebSocket definition kind [${kind}].`);
    const id = normalizeId(this.id || this.name, 'WebSocket definition id');
    return deepFreeze({
      kind,
      id,
      version: String(this.version || '1.0.0'),
      description: String(this.description || ''),
      tags: uniqueStrings(this.tags),
      dependencies: uniqueStrings(this.dependencies),
      metadata: projectDiagnostic(this.metadata || {}),
      autoRegister: this.autoRegister === true,
    });
  }
}

export default WebSocketDefinition;
