'use strict';

import UdpWireCompatibilityCompiler from '../compiler/UdpWireCompatibilityCompiler.js';

export class UdpProtocolEvolutionPlanner {
  constructor(options = {}) {
    this.compatibility = options.compatibility || new UdpWireCompatibilityCompiler();
  }

  plan(previous = {}, current = {}) {
    return this.compatibility.compare(previous, current);
  }
}

export default UdpProtocolEvolutionPlanner;
