'use strict';
import { Command } from '../Command.js';
export class CommandGraphCommand extends Command {
  signature = 'command:graph {command?}';
  description = 'Show command → binding → provider → service and middleware relationships.';
  async handle() {
    const graph = this.app.resolve('console.manager').graph(this.argument('command'));
    if (!this._jsonMode) this.table([
      ['Command', 'Binding', 'Owner', 'Requires', 'Middleware'],
      ...graph.map((entry) => [entry.command, entry.binding || '—', entry.owner || '—', entry.requires.join(', ') || '—', entry.middleware.join(', ') || '—']),
    ]);
    return graph;
  }
}
export default CommandGraphCommand;
