'use strict';

import { Command } from '../Command.js';

export class CommandSearchCommand extends Command {
  signature = 'command:search {query} {--limit=10} {--hidden} {--path=}';
  description = 'Search commands by name, alias, namespace, signature, description, or fuzzy relevance.';

  async handle() {
    const query = String(this.argument('query') || '').trim().toLowerCase();
    if (!query) throw new Error('Search query is required.');
    const limit = Math.max(1, Math.min(100, Number(this.option('limit', 10)) || 10));
    const navigator = this.app.resolve('console.navigator');
    const results = navigator.search(query, {
      includeHidden: this.hasOption('hidden'),
      path: this.option('path', ''),
      limit,
    });
    if (!this.io()?.machine) {
      if (!results.length) this.warning(`No commands matched [${query}].`);
      else this.table([
        ['Command', 'Match', 'Description'],
        ...results.map((command) => [command.signature || command.name, command.matchedBy || '', command.description || '']),
      ]);
    }
    return { query, count: results.length, results };
  }
}

export default CommandSearchCommand;
