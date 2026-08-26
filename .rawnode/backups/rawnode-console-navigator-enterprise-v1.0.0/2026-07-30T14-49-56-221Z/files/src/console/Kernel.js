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

const GLOBAL_VALUE_OPTIONS = new Set(['--format', '--profile', '--timeout', '--tenant', '--correlation-id']);

/**
 * Canonical, embeddable RawNode Console kernel. It never installs process
 * signals, never exits the process, and identifies the command before any
 * capability provider is initialized.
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

    if (!parsed.command || ['help', 'list'].includes(parsed.command) || parsed.tokens.includes('--help') || parsed.tokens.includes('-h')) {
      const result = CommandResult.success(this.listHelp(), { command: parsed.command || 'help' });
      if (io.machine) await io.renderResult(result.toJSON());
      else this.printHelp(io);
      if (options.setProcessExitCode === true) process.exitCode = result.exitCode;
      return result;
    }

    const descriptor = this.registry.get(parsed.command);
    if (!descriptor) {
      const error = new CommandNotFoundError(parsed.command, this.registry.suggest(parsed.command));
      const result = CommandResult.failure(error, { command: parsed.command, exitCode: error.exitCode });
      if (io.machine) await io.renderResult(result.toJSON());
      else io.error(error.message + (error.details?.suggestions?.length ? ` Did you mean: ${error.details.suggestions.join(', ')}?` : ''));
      if (options.setProcessExitCode === true) process.exitCode = result.exitCode;
      return result;
    }

    let input;
    let deadline;
    let result;
    const startedAtMs = Date.now();
    const metric = this.metrics?.start?.(descriptor.meta.name, {
      correlationId: options.correlationId || null,
      boot: descriptor.meta.boot,
    });

    try {
      input = this.invoker.createInput(descriptor, parsed.commandArgs, {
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
      const configuredTimeout = descriptor.meta.timeoutMs || this.config('execution.defaultTimeoutMs', 0);
      const timeoutMs = parseDurationMs(input.option('timeout', configuredTimeout), configuredTimeout);
      deadline = new Deadline(descriptor.meta.name, timeoutMs, { signal: options.signal, unref: false });
      const context = new CommandContext({
        app: this.app,
        container: this.app?.container || this.app,
        registry: this.registry,
        descriptor,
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
          processMode: descriptor.meta.processMode,
          transportOwnership: descriptor.meta.allowTransportStart,
        },
      });

      const middleware = [
        ...this.globalMiddleware,
        environmentPolicyMiddleware(descriptor.meta.environments),
        bootProfileMiddleware(this.bootResolver),
        requiredServicesMiddleware(descriptor.meta.requires, descriptor.meta.optional),
        ...(descriptor.meta.destructive ? [confirmationMiddleware()] : []),
        ...(descriptor.meta.lock ? [lockMiddleware(descriptor.meta.lock === true ? {} : descriptor.meta.lock)] : []),
        ...descriptor.meta.middleware,
      ];
      const execute = this.pipeline.compile(middleware, async (ctx) => await this.invoker.invoke(ctx));

      this.flightRecorder?.record?.('console:command:started', {
        command: descriptor.meta.name,
        boot: descriptor.meta.boot,
        processMode: descriptor.meta.processMode,
        allowTransportStart: descriptor.meta.allowTransportStart,
      });
      result = await execute(context);
    } catch (error) {
      result = CommandResult.failure(error, {
        command: descriptor.meta.name,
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
      command: descriptor.meta.name,
      status: result.status,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      correlationId: result.correlationId,
      argv: parsed.commandArgs,
      input: input?.toJSON?.(),
      error: result.error,
    });
    this.flightRecorder?.record?.('console:command:finished', {
      command: descriptor.meta.name,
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

  listHelp() {
    return {
      framework: 'RawNode',
      usage: 'node raw [command] [arguments] [options]',
      commands: this.registry.list({ includeHidden: false }),
    };
  }

  printHelp(io = this.ioFactory({ format: 'ansi' })) {
    io.line('');
    io.line(io.yellow ? io.yellow('RawNode Framework 1.0.0') : 'RawNode Framework 1.0.0');
    io.line('');
    io.line('Usage: node raw [command] [arguments] [options]');
    io.line('');
    const groups = this.registry.groups({ includeHidden: false });
    for (const namespace of Object.keys(groups).sort()) {
      io.section(namespace === 'general' ? 'General Commands' : `${namespace} Commands`);
      io.table([
        ['Command', 'Description'],
        ...groups[namespace].map((command) => [command.signature || command.name, command.description || '']),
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

export { parseProcessArgv };
export default Kernel;
