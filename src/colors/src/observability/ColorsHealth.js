'use strict';

function issue(code, severity, details = {}) {
  return Object.freeze({ code, severity, ...details });
}

function ratio(value, max) {
  const numerator = Number(value) || 0;
  const denominator = Number(max) || 0;
  return denominator > 0 ? numerator / denominator : 0;
}

export class ColorsHealth {
  constructor(runtime) {
    this.runtime = runtime;
  }

  snapshot() {
    const runtime = this.runtime;
    const terminal = runtime._terminalSession;
    const terminalSnapshot = terminal ? terminal.snapshot() : null;
    const writer = terminalSnapshot?.writer || null;
    const scheduler = terminalSnapshot?.scheduler || null;
    const plugins = runtime.plugins.list();
    const dataSources = runtime.dataSources.snapshot?.() || { closed: false, size: runtime.dataSources.list().length };
    const issues = [];

    if (runtime.disposed) issues.push(issue('COLORS_RUNTIME_DISPOSED', 'error'));

    if (terminal && !terminal.disposed) {
      if (writer?.closed || writer?.closing) {
        issues.push(issue('COLORS_TERMINAL_WRITER_CLOSED', 'error', { closed: writer.closed, closing: writer.closing }));
      }
      if (scheduler?.closed) {
        issues.push(issue('COLORS_RENDER_SCHEDULER_CLOSED', 'error'));
      }

      const byteRatio = ratio(writer?.pendingBytes, writer?.maxPendingBytes);
      const itemRatio = ratio(writer?.pendingItems, writer?.maxPendingItems);
      if (byteRatio >= 0.8 || itemRatio >= 0.8) {
        issues.push(issue('COLORS_TERMINAL_BACKPRESSURE', 'warning', {
          pendingBytes: writer?.pendingBytes || 0,
          maxPendingBytes: writer?.maxPendingBytes || 0,
          pendingItems: writer?.pendingItems || 0,
          maxPendingItems: writer?.maxPendingItems || 0,
          utilization: Math.max(byteRatio, itemRatio),
        }));
      }
    }

    if (!runtime.disposed && dataSources.closed) {
      issues.push(issue('COLORS_DATA_SOURCE_REGISTRY_CLOSED', 'error'));
    }

    for (const plugin of plugins) {
      if (plugin.state === 'failed') {
        issues.push(issue('COLORS_PLUGIN_FAILED', 'warning', {
          plugin: plugin.name,
          message: plugin.error?.message || null,
        }));
      }
    }

    const errors = issues.filter((entry) => entry.severity === 'error').length;
    const warnings = issues.filter((entry) => entry.severity === 'warning').length;

    return {
      ok: errors === 0,
      status: errors ? 'unhealthy' : warnings ? 'degraded' : 'healthy',
      profile: runtime.config.get('profile'),
      capabilities: runtime.capability.snapshot(),
      plugins,
      activeTheme: runtime.themes.active || null,
      terminal: terminalSnapshot,
      dataSources,
      metrics: runtime.metrics.snapshot(),
      issueCounts: { errors, warnings },
      issues,
    };
  }
}

export default ColorsHealth;
