'use strict';

function badge(command, io, enabled = true) {
  if (!enabled) return '';
  if (!command) return '';
  const values = [];
  if (command.destructive) values.push(io?.red ? io.red('[!]') : '[!]');
  if (command.processMode === 'long-running') values.push(io?.yellow ? io.yellow('[∞]') : '[∞]');
  if (command.allowTransportStart) values.push(io?.magenta ? io.magenta('[net]') : '[net]');
  if (command.allowBackgroundStart) values.push(io?.cyan ? io.cyan('[bg]') : '[bg]');
  if (command.deprecated) values.push(io?.gray ? io.gray('[old]') : '[old]');
  return values.join(' ');
}

function pageSize(io, options, count) {
  const configured = Number(options.pageSize || 0);
  const max = Math.max(5, Number(options.maxPageSize) || 50);
  if (configured > 0) return Math.min(max, configured);
  const rows = Math.max(12, Number(io?.capabilities?.rows) || 40);
  return Math.max(5, Math.min(max, count, rows - 14));
}

function truncate(value, max = 100) {
  const input = String(value || '');
  return input.length <= max ? input : `${input.slice(0, Math.max(0, max - 1))}…`;
}

export class NavigatorRenderer {
  constructor(options = {}) { this.options = options; }

  runtimeBadge(command, io) {
    return badge(command, io, this.options.showRuntimeBadges !== false);
  }

  showCounts() { return this.options.showCounts !== false; }
  showDescriptions() { return this.options.showDescriptions !== false; }

  title(io, framework, subtitle = '') {
    io.line('');
    io.line(io.bold ? io.bold(`${framework.name} Framework ${framework.version}`) : `${framework.name} Framework ${framework.version}`);
    if (subtitle) io.line(io.gray ? io.gray(subtitle) : subtitle);
    io.line('');
  }

  renderNode({ io, tree, path = '', page = 0, framework }) {
    const node = tree.node(path);
    const entries = tree.entries(path);
    const size = pageSize(io, this.options, entries.length);
    const pages = Math.max(1, Math.ceil(entries.length / size));
    const currentPage = Math.max(0, Math.min(pages - 1, page));
    const start = currentPage * size;
    const visible = entries.slice(start, start + size);
    const breadcrumb = path ? tree.breadcrumbs(path).map((item) => item.segment).join(' › ') : 'Namespaces';

    this.title(io, framework, `${tree.commands.size} commands across ${tree.root.children.size} namespaces`);
    io.section(path ? breadcrumb : 'Choose a namespace');
    if (node?.command) {
      io.line(`${this.runtimeBadge(node.command, io)} ${node.command.signature || node.command.name}`.trim());
      if (node.command.description) io.line(`  ${node.command.description}`);
      io.line(`  Enter '.' to run this exact command, or choose a child.`);
      io.line('');
    }

    if (!visible.length) {
      io.warning?.('This command-tree node has no visible children.');
    } else {
      const headers = ['#', 'Name'];
      if (this.showCounts()) headers.push('Commands');
      if (this.showDescriptions()) headers.push('Description');
      io.table([
        headers,
        ...visible.map((entry, index) => {
          const row = [
            String(start + index + 1),
            `${entry.type === 'branch' ? '›' : ' '} ${this.runtimeBadge(entry.command, io)} ${entry.label}`.replace(/\s+/g, ' ').trim(),
          ];
          if (this.showCounts()) row.push(entry.type === 'branch' ? String(entry.commandCount) : '');
          if (this.showDescriptions()) row.push(truncate(entry.description, Math.max(40, Math.floor((io.capabilities?.columns || 120) * 0.48))));
          return row;
        }),
      ], { maxColumnWidth: Math.max(24, Math.floor((io.capabilities?.columns || 120) * 0.5)) });
    }

    if (pages > 1) io.line(`Page ${currentPage + 1}/${pages} · entries ${start + 1}-${Math.min(entries.length, start + size)} of ${entries.length}`);
    io.line('');
    io.line("Input: number/name · full command · /search · b back · n/p page · ? help · q quit");
    return { entries, visible, page: currentPage, pages, pageSize: size, start };
  }

  renderCommand({ io, command, framework, path = '' }) {
    this.title(io, framework, path ? `Selected from ${path}` : 'Command details');
    io.section(command.name);
    io.line(command.description || 'No description available.');
    io.line('');
    io.table([
      ['Property', 'Value'],
      ['Usage', `node raw ${command.signature || command.name}`],
      ['Namespace', command.namespace || 'general'],
      ['Boot profile', command.boot || 'none'],
      ['Process mode', command.processMode || 'finite'],
      ['Network listener', command.allowTransportStart ? 'explicitly allowed' : 'denied'],
      ['Background work', command.allowBackgroundStart ? 'explicitly allowed' : 'denied'],
      ['Destructive', command.destructive ? 'yes' : 'no'],
      ['Remote execution', command.remoteAllowed === false ? 'denied' : 'allowed'],
      ['Aliases', (command.aliases || []).join(', ') || 'none'],
    ]);
    if (command.examples?.length) {
      io.section('Examples');
      for (const example of command.examples) io.line(`  ${example}`);
    }
    io.line('');
    io.line("Enter arguments/options, 'r' to run, 'b' back, or 'q' to quit.");
  }

  renderSearch({ io, results, query, framework, page = 0 }) {
    const size = pageSize(io, this.options, results.length);
    const pages = Math.max(1, Math.ceil(results.length / size));
    const currentPage = Math.max(0, Math.min(pages - 1, page));
    const start = currentPage * size;
    const visible = results.slice(start, start + size);
    this.title(io, framework, `Search results for “${query}”`);
    if (!visible.length) io.warning?.(`No commands matched [${query}].`);
    else {
      const headers = ['#', 'Command', 'Match'];
      if (this.showDescriptions()) headers.push('Description');
      io.table([
        headers,
        ...visible.map((command, index) => {
          const row = [
            String(start + index + 1),
            `${this.runtimeBadge(command, io)} ${command.name}`.trim(),
            command.matchedBy || '',
          ];
          if (this.showDescriptions()) row.push(truncate(command.description, 90));
          return row;
        }),
      ]);
    }
    if (pages > 1) io.line(`Page ${currentPage + 1}/${pages}`);
    io.line('');
    io.line("Input: number · /new-search · b back · n/p page · q quit");
    return { visible, page: currentPage, pages, pageSize: size, start };
  }

  renderNavigationHelp(io) {
    io.section('Navigator help');
    io.table([
      ['Input', 'Action'],
      ['number', 'Open the numbered branch or command'],
      ['name', 'Open a relative namespace/command'],
      ['full command', 'Execute an exact command through the canonical pipeline'],
      ['/query', 'Search every visible command'],
      ['.', 'Run the exact command attached to the current tree node'],
      ['b', 'Go back one level'],
      ['n / p', 'Next or previous page'],
      ['r', 'Refresh the current screen'],
      ['?', 'Show this help'],
      ['q', 'Quit without executing a command'],
    ]);
  }

  renderStatic({ io, tree, path = '', framework, exhaustive = false, depth = 1 }) {
    if (exhaustive) return false;
    const maxDepth = Math.max(1, Number(depth) || 1);
    const entries = [];
    const visit = (currentPath, level) => {
      for (const entry of tree.entries(currentPath)) {
        entries.push({ ...entry, level });
        if (entry.type === 'branch' && level < maxDepth) visit(entry.path, level + 1);
      }
    };
    visit(path, 1);
    this.title(io, framework, `${tree.commands.size} commands across ${tree.root.children.size} namespaces`);
    io.section(path ? `${path} command tree` : 'Namespaces');
    const headers = ['Path'];
    if (this.showCounts()) headers.push('Commands');
    if (this.showDescriptions()) headers.push('Description');
    io.table([
      headers,
      ...entries.map((entry) => {
        const row = [`${'  '.repeat(Math.max(0, entry.level - 1))}${entry.path}`];
        if (this.showCounts()) row.push(String(entry.commandCount));
        if (this.showDescriptions()) row.push(truncate(entry.description, 100));
        return row;
      }),
    ]);
    io.line('');
    io.line(path
      ? `Run an exact command, or use an interactive terminal to browse: node raw ${path}`
      : 'Run node raw in an interactive terminal to browse recursively.');
    io.line('Use node raw list or node raw --help --all for the exhaustive catalog.');
    return true;
  }
}

export { badge as commandRuntimeBadge };
export default NavigatorRenderer;
