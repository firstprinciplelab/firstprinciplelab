'use strict';

import { Command } from '../Command.js';

export class CommandSearchCommand extends Command {
  signature = 'command:search {query} {--limit=10} {--hidden}';
  description = 'Search commands by name, alias, namespace, signature, or description.';

  async handle() {
    const query = String(this.argument('query') || '').trim().toLowerCase();
    if (!query) throw new Error('Search query is required.');
    const limit = Math.max(1, Math.min(100, Number(this.option('limit', 10)) || 10));
    const registry = this.app.resolve('console.registry');
    const results = registry.list({ includeHidden: this.hasOption('hidden'), detailed: true })
      .map((command) => ({ command, score: score(command, query) }))
      .filter((entry) => Number.isFinite(entry.score))
      .sort((left, right) => left.score - right.score || left.command.name.localeCompare(right.command.name))
      .slice(0, limit)
      .map(({ command, score: relevance }) => ({ ...command, relevance }));
    if (!this._jsonMode) {
      if (!results.length) this.warning(`No commands matched [${query}].`);
      else this.table([
        ['Command', 'Description'],
        ...results.map((command) => [command.signature || command.name, command.description || '']),
      ]);
    }
    return { query, count: results.length, results };
  }
}

function score(command, query) {
  const name = String(command.name || '').toLowerCase();
  const signature = String(command.signature || '').toLowerCase();
  const description = String(command.description || '').toLowerCase();
  const namespace = String(command.namespace || '').toLowerCase();
  const aliases = (command.aliases || []).map((value) => String(value).toLowerCase());
  if (name === query || aliases.includes(query)) return 0;
  if (name.startsWith(query)) return 1;
  if (aliases.some((alias) => alias.startsWith(query))) return 2;
  if (namespace === query) return 3;
  if (name.includes(query) || signature.includes(query)) return 4;
  if (aliases.some((alias) => alias.includes(query))) return 5;
  if (description.includes(query)) return 6;
  return Number.POSITIVE_INFINITY;
}

export default CommandSearchCommand;
