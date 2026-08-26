'use strict';

import UdpMessageStreamDefinition from './UdpMessageStreamDefinition.js';

/** Compatibility alias for bounded fragmented UDP message streams. */
export class UdpStreamDefinition extends UdpMessageStreamDefinition {
  static metadata = Object.freeze({ deprecatedAlias: 'UdpMessageStreamDefinition' });
}

export default UdpStreamDefinition;
