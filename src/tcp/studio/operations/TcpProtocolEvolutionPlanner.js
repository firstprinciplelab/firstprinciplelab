'use strict';

import TcpCompatibilityAnalyzer
  from '../analysis/TcpCompatibilityAnalyzer.js';

export class TcpProtocolEvolutionPlanner {
  constructor() {
    this.analyzer = new TcpCompatibilityAnalyzer();
  }

  plan(previous, current) {
    const compatibility = this.analyzer.compare(previous, current);

    return {
      ...compatibility,
      compatible: compatibility.ok,
      action: compatibility.ok
        ? 'compatible-release'
        : 'version-or-migrate',
    };
  }
}

export default TcpProtocolEvolutionPlanner;
