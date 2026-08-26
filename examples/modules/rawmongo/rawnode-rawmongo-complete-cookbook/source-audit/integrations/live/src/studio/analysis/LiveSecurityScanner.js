'use strict';
import { freeze } from '../support/index.js';

const DANGEROUS = /(innerHTML\s*=|eval\s*\(|new\s+Function\s*\(|javascript:|document\.write\s*\()/i;

export class LiveSecurityScanner {
  scan(definition, { source = '' } = {}) {
    const errors = [];
    const warnings = [];
    if (definition.security?.explicitActions === false) errors.push({ code: 'explicit_actions_disabled' });
    if (definition.security?.signedSnapshots === false) errors.push({ code: 'signed_snapshots_disabled' });
    if (definition.room?.membership === false && definition.type === 'collaboration') warnings.push({ code: 'collaboration_membership_disabled' });
    for (const [name, prop] of Object.entries(definition.props || {})) {
      if (prop?.sensitive && prop?.expose !== false) errors.push({ code: 'sensitive_prop_exposed', prop: name });
      if (['__proto__', 'prototype', 'constructor'].includes(name)) errors.push({ code: 'forbidden_prop_name', prop: name });
    }
    if (source && DANGEROUS.test(source)) warnings.push({ code: 'dangerous_source_construct' });
    return freeze({ ok: errors.length === 0, errors, warnings });
  }
}
export default LiveSecurityScanner;
