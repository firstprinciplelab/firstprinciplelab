'use strict';
import { Command } from '../Command.js';

export class CommandWhyCommand extends Command {
  signature = 'command:why {command}';
  description = 'Explain why a command is available, unavailable, replaced, conflicted, or rejected.';

  async handle() {
    const result = this.app.resolve('console.manager').why(this.argument('command'));
    const canonical = result.found ? result.command.canonical : result.requested;
    if (!this._jsonMode) {
      this.section(result.found ? `Command available: ${canonical}` : `Command unavailable: ${canonical}`);
      if (result.selected) {
        this.table([
          ['Property', 'Value'],
          ['Signature', result.selected.signature],
          ['Binding', result.selected.binding || '—'],
          ['Owner', result.selected.owner || '—'],
          ['Registration', result.selected.registration || '—'],
          ['Priority', result.selected.priority],
        ]);
      }
      for (const step of result.steps) {
        this.line(`  ${step.selected ? '✓' : '·'} ${step.source}${step.binding ? ` → ${step.binding}` : ''}${step.owner ? ` (${step.owner})` : ''}`);
      }
      if (result.conflicts.length) this.warning(`${result.conflicts.length} registration conflict(s) recorded.`);
      if (result.rejections.length) this.warning(`${result.rejections.length} rejected registration(s) recorded.`);
      if (!result.found && result.suggestions?.length) this.line(`Suggestions: ${result.suggestions.join(', ')}`);
    }
    return result;
  }
}
export default CommandWhyCommand;
