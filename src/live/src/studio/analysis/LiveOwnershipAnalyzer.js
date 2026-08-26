'use strict';
import { freeze } from '../support/index.js';
export class LiveOwnershipAnalyzer {
  analyze(definition) {
    const owner = definition.stateOwner || 'server';
    const findings = [];
    if (owner === 'hybrid' && !definition.companion?.enabled) findings.push({ level: 'warning', code: 'hybrid_without_companion' });
    if (owner === 'server' && definition.companion?.authoritative === true) findings.push({ level: 'error', code: 'dual_authority' });
    return freeze({ owner, companion: definition.companion, findings, ok: !findings.some((item) => item.level === 'error') });
  }
}
export default LiveOwnershipAnalyzer;
