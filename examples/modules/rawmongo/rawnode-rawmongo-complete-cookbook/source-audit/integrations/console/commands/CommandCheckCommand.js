'use strict';
import { Command } from '../Command.js';

export class CommandCheckCommand extends Command {
  signature = 'command:check {--no-bindings}';
  description = 'Validate command bindings, conflicts, discovery failures, aliases, and registry integrity.';

  async handle() {
    const validateBindings = !this.hasOption('no-bindings');
    const result = this.app.resolve('console.manager').check({ validateBindings });
    if (!this._jsonMode) {
      this.section('Console command integrity');
      this.table([
        ['Metric', 'Value'],
        ['State', result.state],
        ['Revision', result.revision],
        ['Commands', result.commandCount],
        ['Aliases', result.aliasCount],
        ['Tagged bindings', result.taggedBindings],
        ['Unresolved', result.unresolved.length],
        ['Conflicts', result.conflictCount ?? result.conflicts.length],
        ['Rejected', result.rejectionCount ?? result.rejections.length],
      ]);
      if (result.unresolved.length) {
        this.table([
          ['Command', 'Binding', 'Owner'],
          ...result.unresolved.map((item) => [item.name, item.binding, item.owner || '—']),
        ]);
      }
      if (result.issues.length) {
        for (const issue of result.issues) {
          const message = `${issue.code}: ${issue.command || issue.binding || 'registry'}`;
          issue.level === 'error' ? this.error(message) : this.warning(message);
        }
      }
      result.ok ? this.success('Command registry is healthy.') : this.error('Command registry has integrity issues.');
    }
    return { ...result, exitCode: result.ok ? 0 : 3 };
  }
}
export default CommandCheckCommand;
