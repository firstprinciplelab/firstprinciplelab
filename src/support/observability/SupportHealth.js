'use strict';

export class SupportHealth {
  constructor(manager) { this.manager = manager; }
  check() {
    const manager = this.manager;
    const contexts = manager.context.snapshot();
    const facades = manager.facades.snapshot();
    const pipelines = manager.pipelines.snapshot();
    const ok = manager.state === 'ready' && !manager.closed;
    return Object.freeze({
      ok,
      live: manager.state !== 'closed' && manager.state !== 'failed',
      ready: ok,
      state: manager.state,
      profile: manager.configuration.profile.name,
      startedAt: manager.startedAt,
      uptimeMs: manager.startedAt ? Date.now() - manager.startedAt : 0,
      contexts: { active: contexts.active, closed: contexts.closed },
      facades: { count: facades.count, frozen: facades.frozen },
      pipelines: { count: pipelines.count, frozen: pipelines.frozen },
      legacy: manager.legacySnapshot(),
      lastError: manager.lastError,
    });
  }
  snapshot() { return this.check(); }
}
export default SupportHealth;
