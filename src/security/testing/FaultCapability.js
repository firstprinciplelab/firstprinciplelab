'use strict';

import { SecurityCapability } from '../contracts/SecurityCapability.js';

export class FaultCapability extends SecurityCapability {
  constructor(options = {}) {
    const state = { failProbe: options.failProbe === true, unavailable: options.unavailable === true, deny: options.deny === true, containFailures: options.containFailures === true };
    super({
      id: options.id || 'fault',
      module: options.module || 'testing',
      controls: options.controls || ['fault-injection'],
      critical: options.critical === true,
      probe: async () => {
        if (state.failProbe) throw Object.assign(new Error('Synthetic capability probe failure.'), { code: 'SECURITY_TEST_PROBE_FAILURE' });
        return { ok: !state.unavailable, available: !state.unavailable, ready: !state.unavailable, live: true, state: state.unavailable ? 'unavailable' : 'ready' };
      },
      evaluate: async () => state.deny ? { effect: 'deny', code: 'SECURITY_TEST_CAPABILITY_DENIED' } : null,
      contain: async (action) => {
        if (state.containFailures) throw Object.assign(new Error('Synthetic containment failure.'), { code: 'SECURITY_TEST_CONTAINMENT_FAILURE' });
        return { supported: true, action, contained: true };
      },
    });
    this.testState = state;
  }
  failProbe(value = true) { this.testState.failProbe = value; return this; }
  unavailable(value = true) { this.testState.unavailable = value; return this; }
  deny(value = true) { this.testState.deny = value; return this; }
}

export default FaultCapability;
