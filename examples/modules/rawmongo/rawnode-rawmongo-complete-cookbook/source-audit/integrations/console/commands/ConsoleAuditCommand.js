'use strict';
import { Command } from '../Command.js';
export class ConsoleAuditCommand extends Command {
  signature = 'console:audit {--limit=}';
  description = 'Inspect the bounded, redacted console audit history.';
  async handle() {
    const entries = this.app.resolve('console.audit').list({ limit: Number(this.option('limit', 50)) });
    if (!this._jsonMode) this.table([['At', 'Event', 'Command', 'Exit'], ...entries.map((entry) => [entry.at, entry.event, entry.command || '—', entry.exitCode ?? '—'])]);
    return entries;
  }
}
export default ConsoleAuditCommand;
