'use strict';

import { NavigatorInput } from './NavigatorInput.js';
import { NavigatorRenderer } from './NavigatorRenderer.js';
import { NavigatorResult } from './NavigatorResult.js';
import { normalizeCommandPath } from './CommandTree.js';

function isCI(environment = process.env) {
  const value = environment?.CI;
  return value != null && value !== '' && !['0', 'false', 'no', 'off'].includes(String(value).toLowerCase());
}

function parentPath(tree, path) { return tree.parent(path)?.path ?? ''; }

export class ConsoleNavigator {
  constructor(options = {}) {
    this.registry = options.registry;
    this.tree = options.tree;
    this.searchIndex = options.searchIndex;
    this.io = options.io;
    this.configuration = options.configuration || null;
    this.renderer = options.renderer || new NavigatorRenderer(options);
    this.framework = Object.freeze({
      name: options.framework?.name || 'RawNode',
      version: options.framework?.version || '1.0.0',
    });
    this.options = options;
  }

  canInteract(options = {}) {
    if (this.options.enabled === false || options.enabled === false) return false;
    if (this.io?.machine || this.io?.noInteraction) return false;
    if (this.io?.input?.isTTY !== true || this.io?.output?.isTTY !== true) return false;
    if ((this.options.disableInCI ?? true) && isCI(options.environment || process.env)) return false;
    return true;
  }

  async navigate(options = {}) {
    let path = normalizeCommandPath(options.path || '');
    if (path && !this.tree.hasPath(path)) return NavigatorResult.cancelled('unknown-path', { path });
    if (!this.canInteract(options)) {
      const data = this.tree.toJSON({ path, depth: options.depth ?? 2 });
      return NavigatorResult.displayed(data, { path });
    }

    const input = new NavigatorInput(this.io, {
      maxBytes: this.options.maxInputBytes,
      maxTokens: this.options.maxTokens,
    });
    let page = 0;
    let search = null;
    let commandDetail = null;
    let previousPath = path;

    try {
      while (true) {
        if (options.signal?.aborted) return NavigatorResult.cancelled('aborted', { path });

        let screen;
        if (commandDetail) {
          this.renderer.renderCommand({ io: this.io, command: commandDetail, framework: this.framework, path });
          const answer = await input.question('Command', { signal: options.signal });
          if (answer == null) return NavigatorResult.cancelled('eof', { path });
          const lower = answer.toLowerCase();
          if (['q', 'quit', 'exit'].includes(lower)) return NavigatorResult.cancelled('quit', { path });
          if (['b', 'back'].includes(lower)) { commandDetail = null; path = previousPath; page = 0; continue; }
          if (['?', 'help'].includes(lower)) { this.renderer.renderNavigationHelp(this.io); continue; }
          const extra = ['r', 'run', 'execute', ''].includes(lower) ? [] : input.tokenize(answer);
          return NavigatorResult.selected([commandDetail.name, ...extra], { path });
        }

        if (search) screen = this.renderer.renderSearch({ io: this.io, results: search.results, query: search.query, framework: this.framework, page });
        else screen = this.renderer.renderNode({ io: this.io, tree: this.tree, path, page, framework: this.framework });

        const answer = await input.question(path ? path : 'RawNode', { signal: options.signal });
        if (answer == null) return NavigatorResult.cancelled('eof', { path });
        const trimmed = answer.trim();
        const lower = trimmed.toLowerCase();
        if (!trimmed || lower === 'r' || lower === 'refresh') continue;
        if (['q', 'quit', 'exit'].includes(lower)) return NavigatorResult.cancelled('quit', { path });
        if (['?', 'help'].includes(lower)) { this.renderer.renderNavigationHelp(this.io); continue; }
        if (['n', 'next'].includes(lower)) { page = Math.min(screen.pages - 1, page + 1); continue; }
        if (['p', 'prev', 'previous'].includes(lower)) { page = Math.max(0, page - 1); continue; }
        if (['b', 'back'].includes(lower)) {
          if (search) { search = null; page = 0; continue; }
          path = parentPath(this.tree, path); page = 0; continue;
        }
        if (trimmed.startsWith('/')) {
          const query = trimmed.slice(1).trim();
          if (!query) { search = null; page = 0; continue; }
          search = { query, results: this.searchIndex.search(query, { limit: this.options.searchLimit }) };
          page = 0;
          continue;
        }
        if (lower === '.' && this.tree.node(path)?.command) {
          previousPath = path;
          commandDetail = this.tree.node(path).command;
          continue;
        }

        const numeric = Number(trimmed);
        if (Number.isSafeInteger(numeric) && numeric > 0) {
          const source = search ? search.results : screen.entries;
          const selected = source[numeric - 1];
          if (!selected) { this.io.warning?.(`Selection [${numeric}] is outside the current result set.`); continue; }
          if (search) {
            previousPath = path;
            commandDetail = this.tree.resolveCommand(selected.name) || selected;
            continue;
          }
          if (selected.type === 'branch') { path = selected.path; search = null; page = 0; continue; }
          previousPath = path;
          commandDetail = selected.command;
          continue;
        }

        let tokens;
        try { tokens = input.tokenize(trimmed); }
        catch (error) { this.io.error?.(error.message); continue; }
        if (!tokens.length) continue;
        const exact = this.registry.get(tokens[0]);
        if (exact) return NavigatorResult.selected([exact.meta.name, ...tokens.slice(1)], { path });

        const relative = path === this.tree.generalNamespace
          ? normalizeCommandPath(tokens[0])
          : normalizeCommandPath(path ? `${path}:${tokens[0]}` : tokens[0]);
        const relativeExact = this.registry.get(relative);
        if (relativeExact) return NavigatorResult.selected([relativeExact.meta.name, ...tokens.slice(1)], { path });
        if (this.tree.hasPath(relative)) { path = relative; search = null; page = 0; continue; }
        if (this.tree.hasPath(tokens[0])) { path = normalizeCommandPath(tokens[0]); search = null; page = 0; continue; }

        const suggestions = this.searchIndex.search(tokens[0], { limit: 5, path: path === this.tree.generalNamespace ? '' : path });
        if (suggestions.length) {
          this.io.warning?.(`No exact command or namespace matched [${tokens[0]}].`);
          search = { query: tokens[0], results: suggestions };
          page = 0;
        } else this.io.error?.(`Command or namespace [${tokens[0]}] was not found.`);
      }
    } finally { input.close(); }
  }
}

export { isCI as isContinuousIntegration };
export default ConsoleNavigator;
