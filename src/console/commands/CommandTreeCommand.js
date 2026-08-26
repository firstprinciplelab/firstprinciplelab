'use strict';

import { Command } from '../Command.js';

export class CommandTreeCommand extends Command {
  signature = 'command:tree {path?} {--depth=2} {--hidden}';
  description = 'Inspect the recursive command tree without booting capability providers.';

  async handle() {
    const path = String(this.argument('path') || '').trim().toLowerCase();
    const depth = Math.max(0, Math.min(32, Number(this.option('depth', 2)) || 2));
    const navigator = this.app.resolve('console.navigator');
    const catalog = navigator.catalog(path, {
      depth,
      includeHidden: this.hasOption('hidden'),
      includeCommands: true,
    });
    if (!catalog?.tree) throw new Error(`Command-tree path [${path}] was not found.`);
    if (!this.io()?.machine) {
      this.section(path ? `${path} command tree` : 'RawNode command tree');
      this.table([
        ['Path', 'Commands', 'Description'],
        ...flatten(catalog.tree).map((node) => [node.path || '(root)', node.commandCount, node.description || '']),
      ]);
    }
    return catalog;
  }
}

function flatten(node, output = []) {
  output.push(node);
  for (const child of node.children || []) flatten(child, output);
  return output;
}

export default CommandTreeCommand;
