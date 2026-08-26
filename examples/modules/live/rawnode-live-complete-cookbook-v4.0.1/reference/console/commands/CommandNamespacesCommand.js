'use strict';

import { Command } from '../Command.js';

export class CommandNamespacesCommand extends Command {
  signature = 'command:namespaces {--hidden}';
  description = 'List recursive Console namespaces with dynamic command counts.';

  async handle() {
    const includeHidden = this.hasOption('hidden');
    const navigator = this.app.resolve('console.navigator');
    const tree = navigator.tree({ includeHidden });
    const namespaces = tree.entries('').map((entry) => ({
      name: entry.path,
      label: entry.label,
      description: entry.description,
      commandCount: entry.commandCount,
      directCommandCount: entry.directCommandCount,
    }));
    const result = {
      ok: true,
      commandCount: tree.commands.size,
      namespaceCount: namespaces.length,
      namespaces,
    };
    if (!this.io()?.machine) this.table([
      ['Namespace', 'Commands', 'Description'],
      ...namespaces.map((namespace) => [namespace.name, namespace.commandCount, namespace.description]),
    ]);
    return result;
  }
}

export default CommandNamespacesCommand;
