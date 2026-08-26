'use strict';

import { projectDiagnostic } from '../support/index.js';

export class UdpRuntimeAnalyzer {
  constructor(options = {}) {
    this.manager = options.manager || null;
  }

  analyze(manager = this.manager) {
    if (!manager) {
      return {
        ok: true,
        issues: [],
        runtime: {
          available: false,
          instantiated: false,
          transportPassive: true,
        },
      };
    }

    const runtimeNames = manager.runtimes instanceof Map
      ? [...manager.runtimes.keys()]
      : [];
    const configured = typeof manager.names === 'function'
      ? manager.names()
      : [];

    let metrics = null;
    let diagnostics = null;
    try { metrics = manager.metrics?.() ?? null; } catch (error) { metrics = { error: error?.message || String(error) }; }
    try { diagnostics = manager.diagnostics?.() ?? null; } catch (error) { diagnostics = { error: error?.message || String(error) }; }

    return {
      ok: true,
      issues: [],
      runtime: projectDiagnostic({
        available: true,
        configured,
        instantiated: runtimeNames.length > 0,
        runtimeServers: runtimeNames,
        clients: manager.clients?.size || 0,
        closing: manager._closing === true,
        metrics,
        diagnostics,
        transportPassive: true,
        note: 'Snapshot used existing manager state only; manager.get(), bind(), connect(), and startAll() were not invoked.',
      }),
    };
  }
}

export default UdpRuntimeAnalyzer;
