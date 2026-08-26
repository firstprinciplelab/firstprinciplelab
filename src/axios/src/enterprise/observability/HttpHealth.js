'use strict';

export class HttpHealth {
  constructor(client) { this.client = client; }
  check() {
    const client = this.client;
    const scheduler = client?.scheduler?.snapshot?.() || null;
    const circuits = client?.circuits?.snapshot?.() || null;
    const workers = client?.jsonWorkers?.snapshot?.() || null;
    const state = client?.state || 'unknown';
    const ready = state === 'ready';
    const degraded = !!(scheduler?.queued >= scheduler?.maxQueued * 0.8 || circuits?.open > 0 || workers?.failed > 0);
    return {
      ok: ready && !degraded,
      live: state !== 'closed' && state !== 'destroyed',
      ready,
      degraded,
      state,
      scheduler,
      circuits,
      workers,
      metrics: client?.metrics?.snapshot?.() || null,
    };
  }
}
