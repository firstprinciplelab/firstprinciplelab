'use strict';
import { Command } from '../Command.js';

export class CommandInspectCommand extends Command {
  signature = 'command:inspect {command}';
  description = 'Inspect a command descriptor, binding, owner, provenance, middleware, and requirements.';

  async handle() {
    const name = this.argument('command');
    const result = this.app.resolve('console.manager').inspect(name);
    if (!result) throw new Error(`Command [${name}] is not registered.`);
    const meta = result.metadata;
    if (!this._jsonMode) {
      this.section(meta.name);
      this.table([
        ['Property', 'Value'],
        ['Canonical', result.canonical],
        ['Signature', meta.signature],
        ['Kind', result.kind],
        ['Binding', result.binding || '—'],
        ['Owner', result.owner || '—'],
        ['Registration', result.registrationSource || '—'],
        ['Resolvable', result.resolvable ? 'yes' : 'no'],
        ['Priority', meta.priority ?? '—'],
        ['Boot', meta.boot || 'application'],
        ['Timeout', meta.timeoutMs ? `${meta.timeoutMs}ms` : 'none'],
      ]);
      if (meta.aliases.length) this.line(`Aliases: ${meta.aliases.join(', ')}`);
      if (meta.requires.length) this.line(`Requires: ${meta.requires.join(', ')}`);
      if (meta.middleware.length) this.line(`Middleware: ${meta.middleware.map(describe).join(', ')}`);
    }
    return result;
  }
}
function describe(value) { return typeof value === 'string' ? value : value?.name || value?.constructor?.name || '[anonymous]'; }
export default CommandInspectCommand;
