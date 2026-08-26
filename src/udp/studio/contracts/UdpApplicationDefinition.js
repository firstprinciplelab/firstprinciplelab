'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class UdpApplicationDefinition extends UdpDefinition {
  static kind = 'application';
  static server = 'default';
  static definitions = Object.freeze([]);
  static clients = Object.freeze([]);
  static integrations = Object.freeze([]);
  static security = Object.freeze({ validatedPeer: false, encryption: 'inherit' });
  static describe() {
    return deepFreeze({
      ...super.describe(),
      server: String(this.server || 'default'),
      definitions: uniqueStrings(this.definitions),
      clients: uniqueStrings(this.clients),
      integrations: uniqueStrings(this.integrations),
      security: {
        validatedPeer: this.security?.validatedPeer === true,
        encryption: String(this.security?.encryption || 'inherit'),
      },
    });
  }
}
export default UdpApplicationDefinition;
