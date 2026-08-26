'use strict';

function normalizePath(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ':')
    .replace(/:{2,}/g, ':')
    .replace(/^:+|:+$/g, '');
}

function descriptorJson(value) {
  if (!value) return null;
  if (typeof value.toJSON === 'function') return value.toJSON();
  if (value.meta && typeof value.meta.toJSON === 'function') return value.meta.toJSON();
  return { ...value };
}

class CommandTreeNode {
  constructor({ segment = '', path = '', parent = null, synthetic = false } = {}) {
    this.segment = segment;
    this.path = path;
    this.parent = parent;
    this.synthetic = synthetic;
    this.command = null;
    this.children = new Map();
    this.commandCount = 0;
    this.directCommandCount = 0;
    this.depth = parent ? parent.depth + 1 : 0;
  }

  get isRoot() { return this.parent == null; }
  get hasChildren() { return this.children.size > 0; }
  get hasCommand() { return !!this.command; }
}

export class CommandTree {
  constructor(commands = [], options = {}) {
    this.namespaceRegistry = options.namespaceRegistry || null;
    this.generalNamespace = String(options.generalNamespace || 'general').toLowerCase();
    this.root = new CommandTreeNode();
    this.nodes = new Map([['', this.root]]);
    this.commands = new Map();
    this.aliases = new Map();
    this.includeHidden = options.includeHidden === true;
    this.revision = Number(options.revision || 0);
    this._build(commands);
  }

  static fromRegistry(registry, options = {}) {
    const includeHidden = options.includeHidden === true;
    return new CommandTree(registry?.list?.({ includeHidden, detailed: true }) || [], {
      ...options,
      includeHidden,
      revision: registry?.revision || 0,
    });
  }

  _build(commands) {
    for (const raw of commands || []) {
      const command = descriptorJson(raw);
      if (!command?.name || (!this.includeHidden && command.hidden)) continue;
      this._insert(command);
    }
    this._count(this.root);
  }

  _insert(command) {
    const name = normalizePath(command.name);
    if (!name) return;
    this.commands.set(name, Object.freeze({ ...command, name }));
    for (const alias of command.aliases || []) this.aliases.set(normalizePath(alias), name);

    const parts = name.split(':').filter(Boolean);
    let node = this.root;
    if (parts.length === 1) {
      node = this._child(this.root, this.generalNamespace, this.generalNamespace, true);
      const leaf = this._child(node, parts[0], name, false);
      leaf.command = this.commands.get(name);
      return;
    }

    const pathParts = [];
    for (const part of parts) {
      pathParts.push(part);
      node = this._child(node, part, pathParts.join(':'), false);
    }
    node.command = this.commands.get(name);
  }

  _child(parent, segment, path, synthetic) {
    if (parent.children.has(segment)) return parent.children.get(segment);
    const node = new CommandTreeNode({ segment, path, parent, synthetic });
    parent.children.set(segment, node);
    this.nodes.set(path, node);
    return node;
  }

  _count(node) {
    let count = node.command ? 1 : 0;
    let direct = node.command ? 1 : 0;
    for (const child of node.children.values()) {
      count += this._count(child);
      if (child.command) direct++;
    }
    node.commandCount = count;
    node.directCommandCount = direct;
    return count;
  }

  resolveCommand(nameOrAlias) {
    const normalized = normalizePath(nameOrAlias);
    const canonical = this.commands.has(normalized) ? normalized : this.aliases.get(normalized);
    return canonical ? this.commands.get(canonical) || null : null;
  }

  hasCommand(nameOrAlias) { return !!this.resolveCommand(nameOrAlias); }

  node(path = '') {
    const normalized = normalizePath(path);
    return this.nodes.get(normalized) || null;
  }

  hasPath(path = '') { return !!this.node(path); }

  parent(path = '') {
    return this.node(path)?.parent || null;
  }

  entries(path = '', options = {}) {
    const node = this.node(path);
    if (!node) return [];
    const output = [];
    for (const child of node.children.values()) {
      const command = child.command;
      const branch = child.children.size > 0;
      const namespace = child.depth === 1
        ? this.namespaceRegistry?.get?.(child.path)
        : null;
      output.push({
        type: branch ? 'branch' : 'command',
        path: child.path,
        segment: child.segment,
        label: namespace?.label || child.segment,
        description: namespace?.description || command?.description || this._branchDescription(child),
        commandCount: child.commandCount,
        directCommandCount: child.directCommandCount,
        command,
        exactCommand: !!command,
        synthetic: child.synthetic,
        depth: child.depth,
        order: namespace?.order ?? 10_000,
      });
    }
    return output.sort((left, right) => {
      if (left.order !== right.order) return left.order - right.order;
      if (left.type !== right.type) return left.type === 'branch' ? -1 : 1;
      return left.path.localeCompare(right.path);
    });
  }

  _branchDescription(node) {
    const first = [...node.children.values()].find((child) => child.command)?.command;
    return first?.description || `${node.commandCount} commands`;
  }

  breadcrumbs(path = '') {
    const node = this.node(path);
    if (!node) return [];
    const output = [];
    let current = node;
    while (current && !current.isRoot) {
      output.unshift({ path: current.path, segment: current.segment });
      current = current.parent;
    }
    return output;
  }

  catalog(path = '', options = {}) {
    const node = this.node(path);
    if (!node) return null;
    const maxDepth = Math.max(0, Number(options.depth ?? 1));
    const serialize = (current, depth) => {
      const namespace = current.depth === 1 ? this.namespaceRegistry?.get?.(current.path) : null;
      const result = {
        path: current.path,
        segment: current.segment,
        label: namespace?.label || (current.isRoot ? 'RawNode' : current.segment),
        description: namespace?.description || current.command?.description || null,
        commandCount: current.commandCount,
        directCommandCount: current.directCommandCount,
        command: current.command ? { ...current.command } : null,
        children: [],
      };
      if (depth < maxDepth) {
        result.children = this.entries(current.path).map((entry) => serialize(this.node(entry.path), depth + 1));
      }
      return result;
    };
    return serialize(node, 0);
  }

  toJSON(options = {}) {
    const commands = [...this.commands.values()].sort((a, b) => a.name.localeCompare(b.name));
    const root = this.catalog(options.path || '', { depth: options.depth ?? 2 });
    return {
      schemaVersion: 1,
      commandCount: commands.length,
      namespaceCount: this.root.children.size,
      path: normalizePath(options.path || ''),
      root,
      commands: options.includeCommands === false ? undefined : commands.map((command) => ({ ...command })),
    };
  }
}

export { CommandTreeNode, normalizePath as normalizeCommandPath };
export default CommandTree;
