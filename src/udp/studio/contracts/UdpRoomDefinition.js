'use strict';

import UdpPeerGroupDefinition from './UdpPeerGroupDefinition.js';

/** Compatibility alias. UDP peer groups are application-level, not socket rooms. */
export class UdpRoomDefinition extends UdpPeerGroupDefinition {
  static metadata = Object.freeze({ deprecatedAlias: 'UdpPeerGroupDefinition' });
}

export default UdpRoomDefinition;
