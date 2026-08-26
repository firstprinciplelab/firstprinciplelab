'use strict';
export class HelperHealth {
  constructor(runtime) { this.runtime = runtime; }
  liveness() { return Object.freeze({ ok: this.runtime.state !== 'closed' && this.runtime.state !== 'failed', live: this.runtime.state !== 'closed', state: this.runtime.state }); }
  readiness() { const registry = this.runtime.registry; return Object.freeze({ ok: this.runtime.state === 'ready' && registry.compiled, ready: this.runtime.state === 'ready' && registry.compiled, state: this.runtime.state, helpers: registry.definitions.size, aliases: registry.aliases.size, buildId: this.runtime.manifest?.buildId || null }); }
  snapshot() { return Object.freeze({ ...this.liveness(), ...this.readiness(), metrics: this.runtime.metrics.snapshot(), recorder: this.runtime.recorder.snapshot() }); }
}
export default HelperHealth;
