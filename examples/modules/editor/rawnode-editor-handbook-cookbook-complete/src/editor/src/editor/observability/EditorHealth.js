'use strict';

export class EditorHealth {
  constructor(options = {}) {
    this.repository = options.repository || null;
    this.history = options.history || null;
    this.outbox = options.outbox || null;
    this.schema = options.schema || null;
    this.config = options.config || null;
    this.realtime = options.realtime || null;
  }

  async check(options = {}) {
    const checks = Object.create(null);
    const run = async (name, target) => {
      if (!target) return { status: 'optional', ok: true };
      try {
        const result = typeof target.health === 'function' ? await target.health(options) : { ok: true };
        return { status: result?.ok === false ? 'down' : 'up', ok: result?.ok !== false, details: result || null };
      } catch (error) {
        return { status: 'down', ok: false, error: error?.message || String(error) };
      }
    };

    checks.repository = await run('repository', this.repository);
    checks.history = await run('history', this.history);
    checks.outbox = await run('outbox', this.outbox);
    checks.schema = {
      status: this.schema?.compiled === false ? 'degraded' : 'up',
      ok: !!this.schema,
      details: this.schema?.snapshot?.() || null,
    };
    checks.realtime = this.realtime
      ? { status: this.realtime.attached ? 'up' : 'degraded', ok: true, details: this.realtime.snapshot?.() || null }
      : { status: 'optional', ok: true };

    const required = ['repository', 'schema'];
    const ok = required.every((name) => checks[name]?.ok !== false);
    const degraded = Object.values(checks).some((check) => check.status === 'degraded' || check.status === 'down');
    return {
      ok,
      status: ok ? (degraded ? 'degraded' : 'ready') : 'not-ready',
      profile: this.config?.profile || null,
      checks,
      checkedAt: new Date().toISOString(),
    };
  }
}
