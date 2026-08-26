'use strict';

import { EventEmitter } from 'node:events';
import { CommandRegistry } from './CommandRegistry.js';
import { CommandInvoker } from './execution/CommandInvoker.js';
import { CommandContext } from './execution/CommandContext.js';
import {
  CommandPipeline,
  confirmationMiddleware,
  environmentPolicyMiddleware,
  lockMiddleware,
  requiredServicesMiddleware,
} from './execution/CommandPipeline.js';
import { BootProfileResolver, bootProfileMiddleware } from './execution/BootProfileResolver.js';
import { Deadline } from './execution/Deadline.js';
import { ConsoleIO } from './io/ConsoleIO.js';
import { CommandResult } from './contracts/CommandResult.js';
import { ExitCode } from './contracts/ExitCode.js';
import { CommandNotFoundError } from './errors/ConsoleError.js';
import { parseDurationMs } from './support/duration.js';
import { NamespaceRegistry } from './navigation/NamespaceRegistry.js';
import { ConsoleNavigatorService } from './navigation/ConsoleNavigatorService.js';
import { normalizeCommandPath } from './navigation/CommandTree.js';

const GLOBAL_VALUE_OPTIONS = new Set(['--format', '--profile', '--timeout', '--tenant', '--correlation-id']);
const NAVIGATION_ONLY_OPTIONS = new Set(['--browse', '--all', '--hidden', '--help', '-h']);

/**
 * Canonical, embeddable RawNode Console kernel. It never installs process
 * signals, never exits the process, and identifies the exact command before
 * any capability provider is initialized.
 *
 * The recursive navigator lives at the presentation boundary only. A selected
 * command is re-dispatched through this same kernel, which preserves boot
 * profiles, service requirements, policy, locks, confirmation, auditing,
 * deadlines, transport ownership, background ownership, and shutdown.
 */
export class Kernel extends EventEmitter {
  constructor(app, options = {}) {
    super();
    this.app = app;
    this.configuration = options.configuration || null;
    this.registry = options.registry
      || safeResolve(app, 'console.registry')
      || safeResolve(app, 'command.registry')
      || new CommandRegistry(app, { strict: false });
    this.registry.setApplication(app);
    if (Array.isArray(options.commands) && options.registerCore !== false) this.registry.addMany(options.commands);
    this.ioFactory = options.ioFactory || ((ioOptions = {}) => new ConsoleIO(ioOptions));
    this.metrics = options.metrics || null;
    this.audit = options.audit || null;
    this.flightRecorder = options.flightRecorder || null;
    this.bootResolver = options.bootResolver
      || safeResolve(app, 'console.boot-resolver')
      || new BootProfileResolver({ app });
    this.navigator = options.navigator
      || safeResolve(app, 'console.navigator')
      || new ConsoleNavigatorService({
        registry: this.registry,
        namespaceRegistry: safeResolve(app, 'console.namespaces') || new NamespaceRegistry({
          namespaces: this.config('navigation.namespaces', {}),
        }),
        configuration: this.configuration,
        ioFactory: this.ioFactory,
      });
    this.invoker = options.invoker || new CommandInvoker({
      registry: this.registry,
      profile: this.configuration?.profile || {},
      captureMachineOutput: this.config('execution.captureMachineOutput', true),
      includeOutputInResult: this.config('io.includeOutputInResult', true),
      guardProcessExit: this.config('execution.guardProcessExit', true),
    });
    this.pipeline = options.pipeline || new CommandPipeline({
      container: app?.container || app,
      maxDepth: this.config('execution.maxMiddlewareDepth', 64),
    });
    this.globalMiddleware = [...(options.middleware || [])];
    this.commands = options.commands ? [...options.commands] : [];
    this._closed = false;
  }

  config(key, fallback = undefined) {
    try { return this.configuration?.get?.(key, fallback) ?? fallback; }
    catch { return fallback; }
  }

  register(commandLike, options = {}) {
    this.registry.add(commandLike, options);
    this.commands.push(commandLike);
    return this;
  }

  async loadCommandsFrom(directory, options = {}) {
    await this.registry.discover(directory, { recursive: true, ...options });
    return this;
  }

  async handle(argv = process.argv, options = {}) {
    if (this._closed) throw new Error('Console kernel is closed.');
    const parsed = parseProcessArgv(argv);
    const initialFormat = formatFromTokens(parsed.tokens, options.format || this.config('io.format', 'auto'));
    let io = options.io || this.ioFactory({
      ...this.config('io', {}),
      format: initialFormat,
      quiet: parsed.tokens.includes('--quiet') || parsed.tokens.includes('-q'),
      verbose: verbosity(parsed.tokens),
      noInteraction: parsed.tokens.includes('--no-interaction') || parsed.tokens.includes('-n'),
      assumeYes: parsed.tokens.includes('--yes') || parsed.tokens.includes('-y'),
      color: !parsed.tokens.includes('--no-color') && !parsed.tokens.includes('--no-ansi'),
    });

    const exact = parsed.command ? this.registry.get(parsed.command) : null;
    const helpRequested = hasAny(parsed.tokens, '--help', '-h');
    const includeHidden = hasAny(parsed.tokens, '--all', '--hidden');
    const explicitBrowse = hasAny(parsed.tokens, '--browse');

    // Exact command and alias resolution always wins over tree navigation.
    if (exact && !explicitBrowse) {
      if (helpRequested) return await this._showCommandHelp(exact.meta, io, options);
      return await this._executeDescriptor(exact, parsed, io, initialFormat, options);
    }

    // Compatibility meta-entrypoints. An actual registered command with one of
    // these names would already have won above.
    if (parsed.command === 'list') {
      const path = firstPositional(parsed.commandArgs);
      return await this._showExhaustive(io, options, { path, includeHidden });
    }
    if (parsed.command === 'help') {
      const path = firstPositional(parsed.commandArgs);
      if (path && this.registry.get(path)) return await this._showCommandHelp(this.registry.get(path).meta, io, options);
      if (includeHidden) return await this._showExhaustive(io, options, { path, includeHidden: true });
      return await this._showStatic(path, io, options, { includeHidden });
    }
    if (parsed.command === 'browse') {
      const path = firstPositional(parsed.commandArgs);
      return await this._browse(path, parsed, io, options, {
        includeHidden,
        forceInteractive: true,
        consumePositionals: path ? 1 : 0,
      });
    }
    if (parsed.command === 'search') {
      const query = firstPositional(parsed.commandArgs);
      return await this._showSearch(query, io, options, { includeHidden });
    }

    // Bare invocation is the front door. Machine and non-interactive callers
    // receive a deterministic catalog/summary and can never be left waiting.
    if (!parsed.command) {
      if (io.machine) return await this._showCatalog('', io, options, { includeHidden, includeCommands: true });
      if (helpRequested && includeHidden) return await this._showExhaustive(io, options, { includeHidden: true });
      if (helpRequested) return await this._showStatic('', io, options, { includeHidden });
      return await this._browse('', parsed, io, options, { includeHidden });
    }

    const path = normalizeCommandPath(parsed.command);
    if (this.navigator.tree({ includeHidden }).hasPath(path)) {
      if (io.machine) return await this._showCatalog(path, io, options, { includeHidden, includeCommands: true });
      if (helpRequested || hasAny(parsed.tokens, '--no-interaction', '-n')) {
        return await this._showStatic(path, io, options, { includeHidden });
      }
      return await this._browse(path, parsed, io, options, { includeHidden, forceInteractive: explicitBrowse });
    }

    const error = new CommandNotFoundError(parsed.command, this.registry.suggest(parsed.command));
    const result = CommandResult.failure(error, { command: parsed.command, exitCode: error.exitCode });
    if (io.machine) await io.renderResult(result.toJSON());
    else {
      io.error(error.message + (error.details?.suggestions?.length
        ? ` Did you mean: ${error.details.suggestions.join(', ')}?`
        : ''));
      const search = this.navigator.search(parsed.command, { limit: this.config('navigation.searchLimit', 20), includeHidden });
      if (search.length) io.line(`Search with: node raw command:search ${parsed.command}`);
    }
    await io.flush?.();
    if (options.setProcessExitCode === true) process.exitCode = result.exitCode;
    return result;
  }

  async _browse(path, parsed, io, options, navigationOptions = {}) {
    const normalized = normalizeCommandPath(path || '');
    const navigator = this.navigator.create(io, { includeHidden: navigationOptions.includeHidden });
    const interactive = navigator.canInteract({
      enabled: this.config('navigation.interactive', true),
      environment: options.environment,
    });

    if (!interactive && navigationOptions.forceInteractive !== true) {
      return await this._showStatic(normalized, io, options, navigationOptions);
    }
    if (!interactive && navigationOptions.forceInteractive === true) {
      const data = this.navigator.catalog(normalized, {
        includeHidden: navigationOptions.includeHidden,
        depth: this.config('navigation.catalogDepth', 2),
      });
      const result = CommandResult.success(data, {
        command: normalized ? `browse:${normalized}` : 'browse',
        message: 'Interactive navigation requires TTY input and output.',
      });
      if (io.machine) await io.renderResult(result.toJSON());
      else {
        io.warning('Interactive navigation requires both TTY input and TTY output.');
        navigator.renderer.renderStatic({ io, tree: navigator.tree, path: normalized, framework: navigator.framework });
      }
      await io.flush?.();
      return this._finishMeta(result, options);
    }

    this.flightRecorder?.record?.('console:navigator:opened', {
      path: normalized,
      commandCount: navigator.tree.commands.size,
      namespaceCount: navigator.tree.root.children.size,
    });
    const selected = await navigator.navigate({
      path: normalized,
      signal: options.signal,
      includeHidden: navigationOptions.includeHidden,
    });
    if (!selected.selected) {
      const result = CommandResult.success({
        navigator: true,
        cancelled: selected.cancelled,
        reason: selected.reason,
        path: selected.path,
      }, { command: 'navigator' });
      this.flightRecorder?.record?.('console:navigator:closed', { status: selected.status, reason: selected.reason });
      await io.flush?.();
      return this._finishMeta(result, options);
    }

    this.flightRecorder?.record?.('console:navigator:selected', {
      command: selected.tokens[0],
      path: selected.path,
    });
    const passthrough = navigationPassthrough(parsed.commandArgs, {
      consumePositionals: navigationOptions.consumePositionals || 0,
    });
    return await this.handle(
      [process.execPath, 'raw', ...selected.tokens, ...passthrough],
      { ...options, io, _navigationDispatch: true },
    );
  }

  async _showStatic(path, io, options, navigationOptions = {}) {
    const normalized = normalizeCommandPath(path || '');
    const mode = String(this.config('navigation.nonInteractiveMode', 'summary')).toLowerCase();
    if (mode === 'all') {
      return await this._showExhaustive(io, options, {
        path: normalized,
        includeHidden: navigationOptions.includeHidden,
      });
    }
    const tree = this.navigator.tree({ includeHidden: navigationOptions.includeHidden });
    if (normalized && !tree.hasPath(normalized)) {
      const error = new CommandNotFoundError(normalized, this.registry.suggest(normalized));
      const result = CommandResult.failure(error, { command: normalized, exitCode: error.exitCode });
      if (io.machine) await io.renderResult(result.toJSON());
      else io.error(error.message);
      return this._finishMeta(result, options);
    }
    if (io.machine) return await this._showCatalog(normalized, io, options, navigationOptions);
    const navigator = this.navigator.create(io, navigationOptions);
    navigator.renderer.renderStatic({
      io,
      tree,
      path: normalized,
      framework: navigator.framework,
      depth: mode === 'tree' ? this.config('navigation.catalogDepth', 2) : 1,
    });
    const result = CommandResult.success(this.navigator.catalog(normalized, {
      includeHidden: navigationOptions.includeHidden,
      depth: 1,
      includeCommands: false,
    }), { command: normalized || 'help' });
    await io.flush?.();
    return this._finishMeta(result, options);
  }

  async _showCatalog(path, io, options, navigationOptions = {}) {
    const normalized = normalizeCommandPath(path || '');
    const catalog = this.navigator.catalog(normalized, {
      includeHidden: navigationOptions.includeHidden,
      includeCommands: navigationOptions.includeCommands !== false,
      depth: navigationOptions.depth ?? this.config('navigation.catalogDepth', 2),
    });
    if (!catalog?.tree) {
      const error = new CommandNotFoundError(normalized, this.registry.suggest(normalized));
      const result = CommandResult.failure(error, { command: normalized, exitCode: error.exitCode });
      await io.renderResult(result.toJSON());
      return this._finishMeta(result, options);
    }
    const result = CommandResult.success(catalog, { command: normalized || 'catalog' });
    await io.renderResult(result.toJSON());
    return this._finishMeta(result, options);
  }

  async _showSearch(query, io, options, navigationOptions = {}) {
    const normalized = String(query || '').trim();
    if (!normalized) {
      const error = new Error('Search query is required.');
      error.exitCode = ExitCode.INVALID_USAGE;
      const result = CommandResult.failure(error, { command: 'search' });
      if (io.machine) await io.renderResult(result.toJSON());
      else io.error(error.message);
      return this._finishMeta(result, options);
    }
    const results = this.navigator.search(normalized, {
      includeHidden: navigationOptions.includeHidden,
      limit: this.config('navigation.searchLimit', 20),
    });
    const data = { query: normalized, count: results.length, results };
    const result = CommandResult.success(data, { command: 'search' });
    if (io.machine) await io.renderResult(result.toJSON());
    else {
      if (!results.length) io.warning(`No commands matched [${normalized}].`);
      else io.table([
        ['Command', 'Match', 'Description'],
        ...results.map((command) => [command.signature || command.name, command.matchedBy || '', command.description || '']),
      ]);
    }
    await io.flush?.();
    return this._finishMeta(result, options);
  }

  async _showCommandHelp(descriptor, io, options) {
    const data = { framework: this._framework(), command: descriptor.toJSON ? descriptor.toJSON() : descriptor };
    const result = CommandResult.success(data, { command: descriptor.name });
    if (io.machine) await io.renderResult(result.toJSON());
    else {
      const navigator = this.navigator.create(io);
      navigator.renderer.renderCommand({ io, command: data.command, framework: navigator.framework });
    }
    await io.flush?.();
    return this._finishMeta(result, options);
  }

  async _showExhaustive(io, options, helpOptions = {}) {
    const data = this.listHelp(helpOptions);
    const result = CommandResult.success(data, { command: helpOptions.path ? `list:${helpOptions.path}` : 'list' });
    if (io.machine) await io.renderResult(result.toJSON());
    else this.printHelp(io, helpOptions);
    await io.flush?.();
    return this._finishMeta(result, options);
  }

  _finishMeta(result, options) {
    if (options.setProcessExitCode === true) process.exitCode = result.exitCode;
    return result;
  }

  async _executeDescriptor(descriptor, parsed, initialIo, initialFormat, options) {
    let io = initialIo;
    let input;
    let deadline;
    let result;
    const startedAtMs = Date.now();
    const metric = this.metrics?.start?.(descriptor.meta?.name || descriptor.name, {
      correlationId: options.correlationId || null,
      boot: descriptor.meta?.boot || descriptor.boot,
    });
    const meta = descriptor.meta || descriptor;

    try {
      input = this.invoker.createInput(descriptor.meta ? descriptor : { meta }, parsed.commandArgs, {
        invokedAs: parsed.invokedAs,
        rejectUnknownOptions: options.rejectUnknownOptions,
      });
      const format = formatFromInput(input, initialFormat);
      if (format !== io.format && !options.io) {
        io = this.ioFactory({
          ...this.config('io', {}),
          format,
          quiet: input.option('quiet', false),
          verbose: input.count?.('verbose') || Number(input.option('verbose', false) || 0),
          noInteraction: input.option('no-interaction', false),
          assumeYes: input.option('yes', false),
          color: !input.option('no-color', false) && !input.option('no-ansi', false),
        });
      }
      const configuredTimeout = meta.timeoutMs || this.config('execution.defaultTimeoutMs', 0);
      const timeoutMs = parseDurationMs(input.option('timeout', configuredTimeout), configuredTimeout);
      deadline = new Deadline(meta.name, timeoutMs, { signal: options.signal, unref: false });
      const context = new CommandContext({
        app: this.app,
        container: this.app?.container || this.app,
        registry: this.registry,
        descriptor: descriptor.meta ? descriptor : { meta: descriptor },
        input,
        io,
        signal: deadline.signal,
        deadline,
        metrics: this.metrics,
        audit: this.audit,
        flightRecorder: this.flightRecorder,
        progressBus: safeResolve(this.app, 'console.progress'),
        correlationId: input.option('correlation-id', options.correlationId),
        tenant: input.option('tenant', options.tenant),
        cwd: options.cwd,
        metadata: {
          invokedAs: parsed.invokedAs,
          processMode: meta.processMode,
          transportOwnership: meta.allowTransportStart,
          selectedThroughNavigator: options._navigationDispatch === true,
        },
      });

      const middleware = [
        ...this.globalMiddleware,
        environmentPolicyMiddleware(meta.environments),
        bootProfileMiddleware(this.bootResolver),
        requiredServicesMiddleware(meta.requires, meta.optional),
        ...(meta.destructive ? [confirmationMiddleware()] : []),
        ...(meta.lock ? [lockMiddleware(meta.lock === true ? {} : meta.lock)] : []),
        ...meta.middleware,
      ];
      const execute = this.pipeline.compile(middleware, async (ctx) => await this.invoker.invoke(ctx));

      this.flightRecorder?.record?.('console:command:started', {
        command: meta.name,
        boot: meta.boot,
        processMode: meta.processMode,
        allowTransportStart: meta.allowTransportStart,
      });
      result = await execute(context);
    } catch (error) {
      result = CommandResult.failure(error, {
        command: meta.name,
        correlationId: options.correlationId || input?.option?.('correlation-id', null),
        startedAtMs,
        finishedAtMs: Date.now(),
        stack: verbosity(parsed.tokens) > 1,
      });
    } finally {
      deadline?.close?.();
    }

    metric?.finish?.(result.status, { exitCode: result.exitCode });
    this.audit?.record?.({
      command: meta.name,
      status: result.status,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      correlationId: result.correlationId,
      argv: parsed.commandArgs,
      input: input?.toJSON?.(),
      error: result.error,
    });
    this.flightRecorder?.record?.('console:command:finished', {
      command: meta.name,
      status: result.status,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
    });

    if (io.machine) await io.renderResult(result.toJSON());
    else if (!result.ok && result.message) io.error(result.message);
    await io.flush?.();
    if (options.setProcessExitCode === true) process.exitCode = result.exitCode;
    return result;
  }

  _framework() {
    return {
      name: this.config('metadata.appName', 'RawNode'),
      version: this.config('metadata.appVersion', '1.0.0'),
    };
  }

  listHelp(options = {}) {
    const path = normalizeCommandPath(options.path || '');
    let commands = this.registry.list({ includeHidden: options.includeHidden === true, detailed: true });
    if (path) {
      commands = path === 'general'
        ? commands.filter((command) => !String(command.name).includes(':'))
        : commands.filter((command) => command.name === path || command.name.startsWith(`${path}:`));
    }
    return {
      framework: this._framework(),
      usage: 'node raw [command] [arguments] [options]',
      path: path || null,
      commandCount: commands.length,
      commands,
    };
  }

  /** Exhaustive compatibility renderer used by `list` and `--help --all`. */
  printHelp(io = this.ioFactory({ format: 'ansi' }), options = {}) {
    const data = this.listHelp(options);
    io.line('');
    io.line(io.yellow ? io.yellow(`${data.framework.name} Framework ${data.framework.version}`) : `${data.framework.name} Framework ${data.framework.version}`);
    io.line('');
    io.line('Usage: node raw [command] [arguments] [options]');
    io.line('');
    const groups = new Map();
    for (const command of data.commands) {
      const namespace = command.namespace || 'general';
      if (!groups.has(namespace)) groups.set(namespace, []);
      groups.get(namespace).push(command);
    }
    for (const namespace of [...groups.keys()].sort()) {
      io.section(namespace === 'general' ? 'General Commands' : `${namespace} Commands`);
      io.table([
        ['Command', 'Description'],
        ...groups.get(namespace).sort((a, b) => a.name.localeCompare(b.name)).map((command) => [command.signature || command.name, command.description || '']),
      ]);
    }
    io.section('Global options');
    io.table([
      ['Option', 'Description'],
      ['--quiet, -q', 'Suppress non-error output'],
      ['--verbose, -v', 'Show diagnostic output'],
      ['--json / --jsonl', 'Emit one machine-readable result'],
      ['--timeout=<duration>', 'Apply an invocation deadline'],
      ['--no-interaction', 'Disable prompts'],
      ['--browse', 'Force namespace browsing when no exact command exists'],
      ['--all', 'Include hidden commands or request the exhaustive catalog'],
    ]);
  }

  async close() { this._closed = true; }
  async [Symbol.asyncDispose]() { await this.close(); }
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

function parseProcessArgv(argv) {
  const values = Array.from(argv || [], String);
  let start = 0;
  if (values.length >= 2 && (values[0] === process.execPath || /(?:^|[\\/])node(?:\.exe)?$/i.test(values[0]))) start = 2;
  else if (values.length && /(?:^|[\\/])(?:raw|raw\.(?:js|mjs)|artisan)$/i.test(values[0])) start = 1;
  const tokens = values.slice(start);
  let commandIndex = -1;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === '--') { commandIndex = index + 1; break; }
    if (!token.startsWith('-') || /^-\d/.test(token)) { commandIndex = index; break; }
    const option = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (GLOBAL_VALUE_OPTIONS.has(option) && !token.includes('=')) index++;
  }
  const command = commandIndex >= 0 ? String(tokens[commandIndex] || '').toLowerCase() : '';
  return {
    tokens,
    command,
    invokedAs: command,
    commandIndex,
    beforeCommand: commandIndex >= 0 ? tokens.slice(0, commandIndex) : [...tokens],
    afterCommand: commandIndex >= 0 ? tokens.slice(commandIndex + 1) : [],
    commandArgs: commandIndex >= 0 ? [...tokens.slice(0, commandIndex), ...tokens.slice(commandIndex + 1)] : tokens,
  };
}

function formatFromTokens(tokens, fallback = 'auto') {
  if (tokens.includes('--json')) return 'json';
  if (tokens.includes('--jsonl')) return 'jsonl';
  if (tokens.includes('--plain')) return 'plain';
  const inline = tokens.find((token) => token.startsWith('--format='));
  if (inline) return inline.slice('--format='.length);
  const index = tokens.indexOf('--format');
  return index >= 0 ? tokens[index + 1] || fallback : fallback;
}
function formatFromInput(input, fallback) {
  if (input.option('json', false)) return 'json';
  if (input.option('jsonl', false)) return 'jsonl';
  if (input.option('plain', false)) return 'plain';
  return input.option('format', fallback);
}
function verbosity(tokens) { return tokens.filter((token) => token === '-v' || token === '--verbose').length; }
function hasAny(tokens, ...values) { return values.some((value) => tokens.includes(value)); }
function firstPositional(tokens = []) {
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token) continue;
    if (token === '--') return String(tokens[index + 1] || '');
    if (!token.startsWith('-') || /^-\d/.test(token)) return token;
    const option = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (GLOBAL_VALUE_OPTIONS.has(option) && !token.includes('=')) index++;
  }
  return '';
}

function navigationPassthrough(tokens = [], options = {}) {
  const output = [];
  let remainingPositionals = Math.max(0, Number(options.consumePositionals) || 0);

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token) continue;
    if (token === '--') {
      const remainder = tokens.slice(index + 1);
      for (const value of remainder) {
        if (remainingPositionals > 0) remainingPositionals--;
        else output.push(value);
      }
      break;
    }

    const isOption = token.startsWith('-') && !/^-\d/.test(token);
    if (isOption) {
      const option = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
      if (NAVIGATION_ONLY_OPTIONS.has(option)) continue;
      output.push(token);
      if (GLOBAL_VALUE_OPTIONS.has(option) && !token.includes('=') && index + 1 < tokens.length) {
        output.push(tokens[++index]);
      }
      continue;
    }

    if (remainingPositionals > 0) {
      remainingPositionals--;
      continue;
    }
    output.push(token);
  }
  return output;
}

export { parseProcessArgv, parseProcessArgv as normalizeArgv };
export default Kernel;
