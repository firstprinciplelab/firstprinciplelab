'use strict';

import { Command } from '../Command.js';

export class ConsoleProgressCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'console:progress {correlation?} {--limit=100} {--clear}';
    this.description = 'Inspect or clear bounded command progress events.';
  }

  async handle() {
    const bus = this.app.resolve('console.progress');
    if (this.hasOption('clear')) {
      const before = bus.list().length;
      bus.clear();
      return { ok: true, cleared: before };
    }
    const correlationId = this.argument('correlation');
    const limit = Math.max(1, Math.min(10_000, Number(this.option('limit', 100)) || 100));
    const values = bus.list(correlationId).slice(-limit);
    if (!this.io()?.machine) this.table([
      ['Sequence', 'At', 'Correlation', 'Event'],
      ...values.map((entry) => [entry.sequence, entry.at, entry.correlationId, entry.event]),
    ]);
    return { ok: true, correlationId: correlationId || null, count: values.length, events: values };
  }
}
export default ConsoleProgressCommand;
