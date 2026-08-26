'use strict';

import {
  deepFreeze,
  normalizeId,
  projectDiagnostic,
  uniqueStrings,
} from '../support/index.js';

export const TCP_DEFINITION_KINDS = deepFreeze([
  'application',
  'operation',
  'rpc',
  'command',
  'event',
  'broadcast',
  'stream',
  'room',
  'presence',
  'contract',
  'durability',
  'recovery',
  'codec',
  'client-application',
  'integration',
  'story',
  'scenario',
  'fixture',
]);

export class TcpDefinition {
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

    if (!TCP_DEFINITION_KINDS.includes(kind)) {
      throw new TypeError(
        `Unsupported TCP definition kind [${kind}].`,
      );
    }

    return deepFreeze({
      kind,
      id: normalizeId(
        this.id || this.name,
        'TCP definition id',
      ),
      version: String(this.version || '1.0.0'),
      description: String(this.description || ''),
      tags: uniqueStrings(this.tags),
      dependencies: uniqueStrings(this.dependencies),
      metadata: projectDiagnostic(this.metadata || {}),
      autoRegister: this.autoRegister === true,
    });
  }
}

export default TcpDefinition;
