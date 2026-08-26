'use strict';

function text(value) { return String(value ?? '').trim().toLowerCase(); }
function tokens(value) { return text(value).split(/[^a-z0-9]+/).filter(Boolean); }

function editDistance(left, right, limit = 4) {
  if (left === right) return 0;
  if (!left || !right) return Math.max(left.length, right.length);
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = new Array(right.length + 1);
  for (let i = 1; i <= left.length; i++) {
    current[0] = i;
    let rowMin = current[0];
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > limit) return limit + 1;
    for (let j = 0; j <= right.length; j++) previous[j] = current[j];
  }
  return previous[right.length];
}

export function scoreCommand(command, query) {
  const q = text(query);
  if (!q) return null;
  const name = text(command.name);
  const signature = text(command.signature);
  const description = text(command.description);
  const namespace = text(command.namespace);
  const aliases = (command.aliases || []).map(text);
  const haystackTokens = new Set([
    ...tokens(name), ...tokens(signature), ...tokens(description), ...tokens(namespace),
    ...aliases.flatMap(tokens),
  ]);

  if (name === q) return { score: 0, matchedBy: 'name' };
  if (aliases.includes(q)) return { score: 1, matchedBy: 'alias' };
  if (name.startsWith(`${q}:`) || name.startsWith(q)) return { score: 10 + Math.max(0, name.length - q.length) / 100, matchedBy: 'name-prefix' };
  if (aliases.some((alias) => alias.startsWith(q))) return { score: 20, matchedBy: 'alias-prefix' };
  if (namespace === q) return { score: 30, matchedBy: 'namespace' };
  if (name.includes(q)) return { score: 40 + name.indexOf(q) / 100, matchedBy: 'name' };
  if (signature.includes(q)) return { score: 45 + signature.indexOf(q) / 100, matchedBy: 'signature' };
  if (aliases.some((alias) => alias.includes(q))) return { score: 50, matchedBy: 'alias' };
  if (haystackTokens.has(q)) return { score: 60, matchedBy: 'token' };
  if (description.includes(q)) return { score: 70 + description.indexOf(q) / 100, matchedBy: 'description' };

  const distance = editDistance(name, q, 3);
  if (distance <= 3) return { score: 100 + distance, matchedBy: 'fuzzy' };
  return null;
}

export class CommandSearchIndex {
  constructor(commands = [], options = {}) {
    this.commands = (commands || []).map((command) => typeof command?.toJSON === 'function' ? command.toJSON() : { ...command });
    this.defaultLimit = Math.max(1, Number(options.limit) || 20);
  }

  search(query, options = {}) {
    const limit = Math.max(1, Math.min(500, Number(options.limit) || this.defaultLimit));
    const prefix = text(options.path || '');
    return this.commands
      .filter((command) => !prefix || command.name === prefix || command.name.startsWith(`${prefix}:`))
      .map((command) => ({ command, relevance: scoreCommand(command, query) }))
      .filter((entry) => entry.relevance)
      .sort((left, right) => left.relevance.score - right.relevance.score || left.command.name.localeCompare(right.command.name))
      .slice(0, limit)
      .map(({ command, relevance }) => ({ ...command, relevance: relevance.score, matchedBy: relevance.matchedBy }));
  }
}

export default CommandSearchIndex;
