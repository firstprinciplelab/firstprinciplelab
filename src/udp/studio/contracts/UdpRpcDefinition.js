'use strict';

import UdpQueryDefinition from './UdpQueryDefinition.js';

/**
 * Compatibility alias for early TCP-derived Studio prototypes.
 * UDP's canonical request/response definition is UdpQueryDefinition.
 */
export class UdpRpcDefinition extends UdpQueryDefinition {
  static metadata = Object.freeze({ deprecatedAlias: 'UdpQueryDefinition' });
}

export default UdpRpcDefinition;
