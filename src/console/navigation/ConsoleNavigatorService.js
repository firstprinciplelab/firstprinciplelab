'use strict';

import { CommandTree } from './CommandTree.js';
import { CommandSearchIndex } from './CommandSearchIndex.js';
import { ConsoleNavigator } from './ConsoleNavigator.js';
import { NavigatorRenderer } from './NavigatorRenderer.js';

export class ConsoleNavigatorService {
  constructor(options = {}) {
    this.registry = options.registry;
    this.namespaceRegistry = options.namespaceRegistry;
    this.configuration = options.configuration || null;
    this.ioFactory = options.ioFactory || null;
    this._cache = new Map();
  }

  config(key, fallback = undefined) {
    try { return this.configuration?.get?.(`navigation.${key}`, fallback) ?? fallback; }
    catch { return fallback; }
  }

  _key(includeHidden = false) {
    return `${this.registry?.revision || 0}:${this.namespaceRegistry?.revision || 0}:${includeHidden ? 1 : 0}`;
  }

  tree(options = {}) {
    const includeHidden = options.includeHidden === true;
    const key = this._key(includeHidden);
    if (!this._cache.has(key)) {
      this._cache.clear();
      const tree = CommandTree.fromRegistry(this.registry, {
        includeHidden,
        namespaceRegistry: this.namespaceRegistry,
      });
      this._cache.set(key, {
        tree,
        search: new CommandSearchIndex([...tree.commands.values()], { limit: this.config('searchLimit', 20) }),
      });
    }
    return this._cache.get(key).tree;
  }

  searchIndex(options = {}) {
    this.tree(options);
    return this._cache.get(this._key(options.includeHidden === true)).search;
  }

  search(query, options = {}) { return this.searchIndex(options).search(query, options); }

  catalog(path = '', options = {}) {
    const tree = this.tree(options);
    return {
      schemaVersion: 1,
      framework: {
        name: this.configuration?.get?.('metadata.appName', 'RawNode') || 'RawNode',
        version: this.configuration?.get?.('metadata.appVersion', '1.0.0') || '1.0.0',
      },
      totals: { namespaces: tree.root.children.size, commands: tree.commands.size },
      path,
      tree: tree.catalog(path, { depth: options.depth ?? 2 }),
      commands: options.includeCommands === false
        ? undefined
        : [...tree.commands.values()].filter((command) => {
            if (!path) return true;
            if (path === tree.generalNamespace) return !command.name.includes(':');
            return command.name === path || command.name.startsWith(`${path}:`);
          }),
    };
  }

  create(io, options = {}) {
    const tree = this.tree(options);
    return new ConsoleNavigator({
      registry: this.registry,
      tree,
      searchIndex: this.searchIndex(options),
      io: io || this.ioFactory?.({ format: 'ansi' }),
      configuration: this.configuration,
      renderer: new NavigatorRenderer({
        pageSize: this.config('pageSize', 0),
        maxPageSize: this.config('maxPageSize', 50),
        showCounts: this.config('showCounts', true),
        showDescriptions: this.config('showDescriptions', true),
        showRuntimeBadges: this.config('showRuntimeBadges', true),
      }),
      framework: {
        name: this.configuration?.get?.('metadata.appName', 'RawNode') || 'RawNode',
        version: this.configuration?.get?.('metadata.appVersion', '1.0.0') || '1.0.0',
      },
      enabled: this.config('enabled', true),
      disableInCI: this.config('disableInCI', true),
      searchLimit: this.config('searchLimit', 20),
      maxInputBytes: this.config('maxInputBytes', 16 * 1024),
      maxTokens: this.config('maxTokens', 256),
    });
  }

  canInteract(io, options = {}) { return this.create(io, options).canInteract(options); }

  async navigate(io, options = {}) { return await this.create(io, options).navigate(options); }

  doctor(io = null) {
    const tree = this.tree({ includeHidden: true });
    return {
      ok: !!this.registry && !!this.namespaceRegistry && tree.commands.size === this.registry.size,
      enabled: this.config('enabled', true),
      interactiveConfigured: this.config('interactive', true),
      disableInCI: this.config('disableInCI', true),
      commandCount: tree.commands.size,
      namespaceCount: tree.root.children.size,
      registryRevision: this.registry?.revision || 0,
      namespaceRevision: this.namespaceRegistry?.revision || 0,
      inputTTY: io?.input?.isTTY === true,
      outputTTY: io?.output?.isTTY === true,
      interactive: io ? this.canInteract(io) : null,
      lifecycle: {
        boot: 'none',
        processMode: 'finite',
        allowTransportStart: false,
        allowTransportAutoStart: false,
        allowBackgroundStart: false,
        allowBackgroundAutoStart: false,
      },
    };
  }
}

export default ConsoleNavigatorService;
