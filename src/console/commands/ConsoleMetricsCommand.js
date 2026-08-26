'use strict';
import { Command } from '../Command.js';

export class ConsoleMetricsCommand extends Command {
  signature = 'console:metrics {--prometheus} {--reset}';
  description = 'Inspect command execution, failure, timeout, registry, and latency metrics.';

  async handle() {
    const metrics = this.app.resolve('console.metrics');
    if (this.hasOption('reset')) {
      metrics.reset();
      if (!this._jsonMode) this.success('Console metrics reset.');
      return { reset: true };
    }
    if (this.hasOption('prometheus')) {
      const text = metrics.prometheus();
      if (!this._jsonMode) this.line(text.trimEnd());
      return { format: 'prometheus', text };
    }
    const snapshot = metrics.snapshot();
    if (!this._jsonMode) this.table([
      ['Metric', 'Value'],
      ['Active', snapshot.active],
      ['Counters', snapshot.counters.length],
      ['Gauges', snapshot.gauges.length],
      ['Commands timed', snapshot.durations.length],
      ['History', snapshot.history.length],
    ]);
    return snapshot;
  }
}
export default ConsoleMetricsCommand;
