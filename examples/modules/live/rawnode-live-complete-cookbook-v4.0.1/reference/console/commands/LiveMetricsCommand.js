'use strict';

// src/console/commands/LiveMetricsCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, resolveLive } from './LiveCommandSupport.js';

export class LiveMetricsCommand extends Command {
  signature = 'live:metrics';
  description = 'Print RawNode Live metrics in JSON or Prometheus text format.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const metrics = safeResolve(this.app, 'live.metrics') || live.metrics;
    if (!metrics) throw new Error('Live metrics are not available.');

    if (flagOn(flags, 'prometheus', 'prom')) {
      const text = typeof metrics.prometheus === 'function'
        ? metrics.prometheus()
        : typeof metrics.toPrometheus === 'function'
          ? metrics.toPrometheus()
          : '';
      console.log(String(text || ''));
      return text;
    }

    const snapshot = typeof metrics.snapshot === 'function' ? metrics.snapshot() : metrics;
    if (flagOn(flags, 'json')) return snapshot;
    console.log(JSON.stringify(snapshot, null, 2));
    return snapshot;
  }
}

export default LiveMetricsCommand;
