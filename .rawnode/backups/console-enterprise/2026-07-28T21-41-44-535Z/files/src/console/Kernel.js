'use strict';

import { EventEmitter } from 'node:events';
import path from 'node:path';
import { CommandRegistry } from './CommandRegistry.js';
import { CONSOLE_COMMAND_CATALOG } from './commands/catalog.js';
import { ConsoleIO } from './io/ConsoleIO.js';
import { CommandInvoker } from './execution/CommandInvoker.js';
import { CommandContext } from './execution/CommandContext.js';
import {
  CommandPipeline,
  confirmationMiddleware,
  environmentPolicyMiddleware,
  lockMiddleware,
  requiredServicesMiddleware,
} from './execution/CommandPipeline.js';
import { Deadline } from './execution/Deadline.js';
import { BootProfileResolver, bootProfileMiddleware } from './execution/BootProfileResolver.js';
import { SignalManager } from './execution/SignalManager.js';
import { CommandResult } from './contracts/CommandResult.js';
import { ExitCode } from './contracts/ExitCode.js';
import { CommandNotFoundError } from './errors/ConsoleError.js';
import { parseDurationMs } from './support/duration.js';
import { compileSignature } from './input/SignatureCompiler.js';
import { redact, redactArgv } from './diagnostics/redact.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}
function basename(value) {
  try { return path.basename(String(value || '')).toLowerCase(); }
  catch { return ''; }
}
function isProduction(environment) {
  const value = String(environment || '').toLowerCase();
  return value === 'production' || value === 'prod';
}

export function normalizeArgv(argv = process.argv) {
  const values = Array.from(argv || [], String);
  if (values.length >= 2 && (basename(values[0]).startsWith('node') || values[0] === process.execPath)) return values.slice(2);
  if (values.length && ['raw', 'raw.js', 'raw.mjs', 'artisan'].includes(basename(values[0]))) return values.slice(1);
  return values;
}

function locateCommand(tokens) {
  const prefix = [];
  const globalsWithValue = new Set(['--format', '--profile', '--timeout', '--tenant', '--correlation-id']);
  let index = 0;
  while (index < tokens.length) {
    const value = tokens[index];
    if (value === '--') return { command: tokens[index + 1] || null, tail: [...prefix, ...tokens.slice(index + 2)] };
    if (!value.startsWith('-') || /^-\d/.test(value)) return { command: value, tail: [...prefix, ...tokens.slice(index + 1)] };
    prefix.push(value);
    const key = value.includes('=') ? value.slice(0, value.indexOf('=')) : value;
    if (globalsWithValue.has(key) && !value.includes('=') && tokens[index + 1] !== undefined) prefix.push(tokens[++index]);
    index++;
  }
  return { command: null, tail: prefix };
}

function preScan(tokens, configuration) {
  let format = configuration?.get?.('io.format', 'auto') || 'auto';
  let quiet = false;
  let verbose = 0;
  let noColor = false;
  let noInteraction = false;
  let yes = false;
  let help = false;
  let version = false;
  for (let index = 0; index < tokens.length; index++) {
    const value = tokens[index];
    if (value === '--json') format = 'json';
    else if (value === '--jsonl') format = 'jsonl';
    else if (value === '--plain') format = 'plain';
    else if (value === '--ansi') format = 'ansi';
    else if (value.startsWith('--format=')) format = value.slice(9);
    else if (value === '--format' && tokens[index + 1]) format = tokens[++index];
    else if (value === '--quiet' || value === '-q') quiet = true;
    else if (value === '--verbose') verbose++;
    else if (/^-v+$/.test(value)) verbose += value.length - 1;
    else if (value === '--no-color') noColor = true;
    else if (value === '--no-interaction' || value === '-n') noInteraction = true;
    else if (value === '--yes' || value === '-y') yes = true;
    else if (value === '--help' || value === '-h') help = true;
    else if (value === '--version' || value === '-V') version = true;
  }
  return { format, quiet, verbose, noColor, noInteraction, yes, help, version };
}

function errorResult(error, options = {}) {
  return CommandResult.failure(error, {
    command: options.command || null,
    correlationId: options.correlationId || null,
    exitCode: error?.exitCode ?? ExitCode.FAILURE,
    stack: options.verbose === true,
    output: options.output || null,
  });
}

/** RawNode's exact-match, embeddable and machine-safe console kernel. */
export class Kernel extends EventEmitter {
  constructor(app, options = {}) {
    super();
    this.app = app;
    this.configuration = options.configuration
      || safeResolve(app, 'console.configuration')
      || safeResolve(app, 'console.config')
      || { get: (_key, fallback) => fallback, profile: {} };
    this.registry = options.registry
      || safeResolve(app, 'console.registry')
      || safeResolve(app, 'command.registry')
      || new CommandRegistry(app, { strict: false });
    this.commands = [...(options.commands || CONSOLE_COMMAND_CATALOG)];
    if (this.registry.size === 0 && options.registerCore !== false) {
      this.registry.addMany(this.commands, {
        owner: 'rawnode.console',
        registration: 'kernel-compat',
        priority: 10,
        allowConstructorProbe: false,
      });
    }
    this.ioFactory = options.ioFactory || ((ioOptions = {}) => new ConsoleIO(ioOptions));
    this.metrics = options.metrics || safeResolve(app, 'console.metrics');
    this.audit = options.audit || safeResolve(app, 'console.audit');
    this.flightRecorder = options.flightRecorder || safeResolve(app, 'console.flight-recorder');
    this.signalManager = options.signalManager || new SignalManager({
      enabled: this.configuration.get('signals.enabled', true),
      signals: this.configuration.get('signals.gracefulSignals', ['SIGINT', 'SIGTERM']),
    });
    this.invoker = options.invoker || new CommandInvoker({
      registry: this.registry,
      profile: this.configuration.profile,
      captureMachineOutput: this.configuration.get('execution.captureMachineOutput', true),
      rejectUnknownOptions: this.configuration.profile?.rejectUnknownOptions === true,
      guardProcessExit: this.configuration.get('execution.guardProcessExit', true),
      includeOutputInResult: this.configuration.get('io.includeOutputInResult', true),
    });
    this.pipeline = options.pipeline || new CommandPipeline({
      container: app?.container,
      maxDepth: this.configuration.get('execution.maxMiddlewareDepth', 64),
    });
    this.bootProfileResolver = options.bootProfileResolver || new BootProfileResolver({
      app,
      strict: this.configuration.get('profile') === 'strict',
    });
    this.globalMiddleware = [...(options.middleware || [])];
    this._autoLoaded = false;
    this._closed = false;
  }

  register(commandClass, options = {}) {
    this.commands.push(commandClass);
    this.registry.add(commandClass, {
      owner: 'kernel',
      registration: 'kernel.register',
      priority: 200,
      ...options,
    });
    return this;
  }

  async loadCommandsFrom(directory, options = {}) {
    await this.registry.discover(directory, { recursive: true, ...options });
    return this;
  }

  async _prepareRegistry(options = {}) {
    if (this.registry.frozen) return;
    if (!this.registry.finalized && this.configuration.get('discover.enabled', true)) await this._autoLoad(options);
    if (!this.registry.finalized) {
      await this.registry.finalize({
        app: this.app,
        bindings: this.configuration.get('commands.bindings', []),
        tag: this.configuration.get('commands.tag', 'console.command'),
        includeProviderCommands: this.configuration.get('commands.providerCommands', true),
        includeTagged: this.configuration.get('commands.tagCommands', true),
        resolveFallback: false,
        validateBindings: this.configuration.get('commands.validateBindings', true),
        failOnError: this.configuration.get('failFast', false),
        freeze: this.configuration.profile?.freezeAfterFinalize === true,
      });
    } else if (this.configuration.get('commands.refreshOnDispatch', true) && !this.registry.frozen) {
      await this.registry.refresh(this.app, {
        resolveFallback: false,
        bindings: this.configuration.get('commands.bindings', []),
        tag: this.configuration.get('commands.tag', 'console.command'),
        includeProviderCommands: this.configuration.get('commands.providerCommands', true),
        includeTagged: this.configuration.get('commands.tagCommands', true),
      });
    }
  }

  async handle(argv = process.argv, options = {}) {
    if (this._closed) return errorResult(new Error('Console kernel is closed.'));
    await this._prepareRegistry(options);

    const tokens = normalizeArgv(argv);
    const scan = preScan(tokens, this.configuration);
    const io = options.io || this.ioFactory({
      input: options.input || options.stdin,
      output: options.output || options.stdout,
      errorOutput: options.errorOutput || options.stderr,
      format: options.format || scan.format,
      quiet: options.quiet ?? scan.quiet,
      verbose: options.verbose ?? scan.verbose,
      color: options.color ?? (!scan.noColor && this.configuration.get('io.color', true)),
      noInteraction: options.noInteraction ?? scan.noInteraction,
      assumeYes: options.yes ?? scan.yes,
      sanitize: this.configuration.get('io.sanitize', false),
      maxCapturedItems: this.configuration.get('io.maxCapturedItems', 2_000),
      maxCapturedBytes: this.configuration.get('io.maxCapturedBytes', 4 * 1024 * 1024),
    });
    const located = locateCommand(tokens);
    const commandName = located.command;
    const tail = located.tail;

    if (scan.version && !commandName) return await this._present(this.versionResult(io), io, options);
    if (!commandName || ['list', '--help', '-h'].includes(commandName)) {
      return await this._present(this.printHelp(io), io, options);
    }
    if (['--version', '-V', 'version'].includes(commandName)) {
      return await this._present(this.versionResult(io), io, options);
    }
    if (commandName === 'help') {
      const requested = tail.find((value) => !value.startsWith('-'));
      return await this._present(requested ? this.printCommandHelp(requested, io) : this.printHelp(io), io, options);
    }

    const canonical = this.registry.resolveName(commandName);
    if (!canonical) {
      const error = new CommandNotFoundError(commandName, this.registry.suggest(commandName));
      if (!io.machine) {
        io.error(error.message);
        if (error.details.suggestions.length) {
          io.line('');
          io.line('Did you mean?');
          for (const suggestion of error.details.suggestions) io.line(`  ${suggestion}`);
        }
      }
      return await this._present(errorResult(error, {
        command: commandName,
        verbose: scan.verbose > 0,
      }), io, options);
    }

    const descriptor = this.registry.get(canonical);
    let input;
    try {
      input = this.invoker.createInput(descriptor, tail, {
        invokedAs: commandName,
        rejectUnknownOptions: options.rejectUnknownOptions,
        validateRequiredArguments: options.validateRequiredArguments,
        rejectExtraArguments: options.rejectExtraArguments,
      });
    } catch (error) {
      if (!io.machine) io.error(error.message);
      return await this._present(errorResult(error, {
        command: canonical,
        verbose: scan.verbose > 0,
      }), io, options);
    }

    if (input.option('help', false)) {
      return await this._present(this.printCommandHelp(canonical, io), io, options);
    }

    const timeoutMs = parseDurationMs(
      input.option('timeout'),
      options.timeoutMs ?? descriptor.meta.timeoutMs ?? this.configuration.get('execution.defaultTimeoutMs', 0),
    );
    const invocationSignals = options.signalManager?.fork?.(canonical, { enabled: false }) || new SignalManager({
      enabled: options.embedded ? false : this.configuration.get('signals.enabled', true),
      signals: this.configuration.get('signals.gracefulSignals', ['SIGINT', 'SIGTERM']),
      command: canonical,
    });
    invocationSignals.reset(canonical).install();
    const deadline = new Deadline(canonical, timeoutMs);
    deadline.link(invocationSignals.signal);
    if (options.signal) deadline.link(options.signal);
    const context = new CommandContext({
      app: this.app,
      container: this.app?.container,
      registry: this.registry,
      descriptor,
      command: canonical,
      input,
      io,
      signal: deadline.signal,
      deadline,
      logger: safeResolve(this.app, 'logger', console),
      events: safeResolve(this.app, 'events'),
      metrics: this.metrics,
      audit: this.audit,
      flightRecorder: this.flightRecorder,
      progressBus: safeResolve(this.app, 'console.progress'),
      correlationId: input.option('correlation-id', options.correlationId),
      tenant: input.option('tenant', options.tenant),
      environment: this.configuration.get('env'),
      cwd: options.cwd,
      metadata: options.metadata,
    });

    const metric = this.metrics?.start?.(canonical, { correlationId: context.correlationId });
    const redactionOptions = {
      keys: [
        ...(this.configuration.get('security.redact', []) || []),
        ...(descriptor.meta.sensitiveOptions || []),
      ],
    };
    const safeInput = redact(input.toJSON(), redactionOptions);
    safeInput.raw = redactArgv(input.raw || [], redactionOptions);
    context.event('console:command:starting', { input: safeInput });
    context.progress('starting', { input: safeInput });
    this.flightRecorder?.record?.('console:command:starting', {
      command: canonical,
      correlationId: context.correlationId,
    });
    this.audit?.record?.({
      event: 'command.started',
      command: canonical,
      alias: commandName === canonical ? null : commandName,
      correlationId: context.correlationId,
      tenant: context.tenant,
      environment: context.environment,
      cwd: context.workingDirectory,
      pid: process.pid,
      argv: [commandName, ...tail],
      input: safeInput,
    });

    // Ordering is intentional: cheap environment policy first, capability-aware
    // boot second, required-service resolution third, then user middleware.
    const middleware = [];
    if (descriptor.meta.environments?.length) {
      middleware.push(environmentPolicyMiddleware(descriptor.meta.environments));
    }
    middleware.push(bootProfileMiddleware(this.bootProfileResolver));
    if (descriptor.meta.requires?.length || descriptor.meta.optional?.length) {
      middleware.push(requiredServicesMiddleware(descriptor.meta.requires, descriptor.meta.optional));
    }
    middleware.push(...this.globalMiddleware, ...(descriptor.meta.middleware || []));
    const mustConfirm = descriptor.meta.destructive && (
      this.configuration.profile?.destructiveConfirmation === true
      || (isProduction(context.environment) && this.configuration.get('security.productionConfirmation', true))
    );
    if (mustConfirm) middleware.push(confirmationMiddleware());
    if (descriptor.meta.lock) middleware.push(lockMiddleware(descriptor.meta.lock === true ? {} : descriptor.meta.lock));
    const execute = this.pipeline.compile(middleware, (activeContext) => this.invoker.invoke(activeContext));

    let result;
    try {
      result = await execute(context);
    } catch (error) {
      result = errorResult(error, {
        command: canonical,
        correlationId: context.correlationId,
        verbose: scan.verbose > 0,
        output: io.machine && this.configuration.get('io.includeOutputInResult', true) ? io.snapshot() : null,
      });
    } finally {
      deadline.dispose();
      invocationSignals.close();
    }

    metric?.finish?.(result.status, { exitCode: result.exitCode });
    context.event(result.ok ? 'console:command:succeeded' : 'console:command:failed', {
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      error: result.error,
    });
    context.progress(result.ok ? 'succeeded' : 'failed', {
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      error: result.error,
    });
    this.flightRecorder?.record?.(
      result.ok ? 'console:command:succeeded' : 'console:command:failed',
      {
        command: canonical,
        correlationId: context.correlationId,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      },
    );
    this.audit?.record?.({
      event: result.ok ? 'command.succeeded' : 'command.failed',
      command: canonical,
      correlationId: context.correlationId,
      tenant: context.tenant,
      environment: context.environment,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      data: result.data,
      error: result.error,
    });

    if (!io.machine && !result.ok) io.error(result.message || result.error?.message || 'Command failed.');
    return await this._present(result, io, options);
  }

  versionResult(io = null) {
    const version = this.configuration.get('metadata.appVersion', '1.0.0');
    const appName = this.configuration.get('metadata.appName', 'RawNode');
    if (io && !io.machine) io.line(`${appName} Framework ${version}`);
    return CommandResult.success({ name: appName, version }, { command: 'version' });
  }

  printHelp(io = this.ioFactory({ format: 'auto' })) {
    const groups = this.registry.groups({ includeHidden: false });
    const data = {
      usage: 'node raw [command] [arguments] [options]',
      commands: this.registry.list({ includeHidden: false }),
      globalOptions: globalHelp(),
    };
    if (!io.machine) {
      const appName = this.configuration.get('metadata.appName', 'RawNode');
      const version = this.configuration.get('metadata.appVersion', '1.0.0');
      io.line('');
      io.highlight(`${appName} Framework ${version}`);
      io.line('');
      io.line(data.usage);
      io.line('');
      for (const namespace of Object.keys(groups).sort()) {
        io.section(namespace === 'general' ? 'General Commands' : `${namespace} Commands`);
        io.table([
          ['Command', 'Description'],
          ...groups[namespace].map((command) => [command.signature || command.name, command.description || '']),
        ]);
      }
      io.section('Global Options');
      for (const [flag, description] of globalHelp()) io.line(`  ${flag.padEnd(30)} ${description}`);
    }
    return CommandResult.success(data, { command: 'list' });
  }

  printCommandHelp(name, io = this.ioFactory({ format: 'auto' })) {
    const inspected = this.registry.inspect(name);
    if (!inspected) {
      const error = new CommandNotFoundError(name, this.registry.suggest(name));
      if (!io.machine) io.error(error.message);
      return CommandResult.failure(error, { command: 'help' });
    }
    const meta = inspected.metadata || inspected;
    const definition = compileSignature(meta.signature);
    const data = {
      ...inspected,
      arguments: definition.arguments.map((item) => ({ ...item })),
      options: definition.options.map((item) => ({ ...item, aliases: [...item.aliases] })),
    };
    if (!io.machine) {
      io.section(meta.name);
      if (meta.description) io.line(meta.description);
      io.line('');
      io.line(`Usage: node raw ${meta.signature}`);
      if (meta.aliases?.length) io.line(`Aliases: ${meta.aliases.join(', ')}`);
      if (definition.arguments.length) {
        io.section('Arguments');
        io.table([
          ['Name', 'Required', 'Variadic', 'Default', 'Description'],
          ...definition.arguments.map((item) => [
            item.name,
            item.required ? 'yes' : 'no',
            item.variadic || 'no',
            item.defaultValue ?? '',
            item.description || '',
          ]),
        ]);
      }
      if (definition.options.length) {
        io.section('Options');
        io.table([
          ['Option', 'Value', 'Repeatable', 'Description'],
          ...definition.options.map((item) => [
            `--${item.declaredName || item.name}${item.aliases.length ? `, -${item.aliases.join(', -')}` : ''}`,
            item.valueMode,
            item.repeatable ? 'yes' : 'no',
            item.description || '',
          ]),
        ]);
      }
      if (meta.requires?.length) {
        io.section('Required Services');
        meta.requires.forEach((item) => io.line(`  ${item}`));
      }
      if (meta.examples?.length) {
        io.section('Examples');
        meta.examples.forEach((item) => io.line(`  ${item}`));
      }
    }
    return CommandResult.success(data, { command: 'help' });
  }

  async _present(result, io, options = {}) {
    if (io.machine) {
      await io.renderResult(this._machinePayload(result), {
        prometheus: result.data?.text || this.metrics?.prometheus?.(),
      });
    } else await io.flush();
    this._setExitCode(result, options);
    return result;
  }

  _machinePayload(result) {
    const json = result.toJSON();
    if (this.configuration.get('profile') === 'compat') {
      return { success: result.ok, result: result.data, ...json };
    }
    return json;
  }

  _setExitCode(result, options) {
    if (options.setProcessExitCode === false || this.configuration.get('execution.setProcessExitCode', true) === false) return;
    if (options.embedded && this.configuration.profile?.legacyProcessExitCode === false) return;
    process.exitCode = result.exitCode;
  }

  async _autoLoad(options = {}) {
    if (this._autoLoaded) return;
    this._autoLoaded = true;
    for (const directory of this.configuration.get('discover.absolutePaths', [path.resolve(process.cwd(), 'src/console/commands')])) {
      await this.loadCommandsFrom(directory, {
        recursive: this.configuration.get('discover.recursive', true),
        once: this.configuration.get('discover.once', true),
        failOnError: this.configuration.get('discover.failOnError', false),
        signal: options.signal,
      });
    }
  }

  // V1 compatibility method. It now installs cancellation-only handlers.
  _installSignalHandlers() { this.signalManager.install(); return this; }

  _formatNamespace(namespace) {
    const title = namespace === 'general' ? 'General Commands' : `${namespace} Commands`;
    return `\x1b[32m${title}\x1b[0m`;
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    this.signalManager.close();
    await this.audit?.flush?.();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

function globalHelp() {
  return [
    ['--quiet, -q', 'Suppress non-error semantic output'],
    ['--verbose, -v/-vv/-vvv', 'Increase diagnostic verbosity'],
    ['--json | --jsonl', 'Emit one machine-readable result'],
    ['--format=<format>', 'ansi, plain, json, jsonl, or prometheus'],
    ['--no-color', 'Disable ANSI color'],
    ['--no-interaction, -n', 'Never prompt'],
    ['--yes, -y', 'Accept confirmations'],
    ['--force, -f', 'Authorize explicitly destructive operations'],
    ['--timeout=<duration>', 'Override the command deadline'],
    ['--tenant=<id>', 'Run in a tenant context'],
    ['--correlation-id=<id>', 'Supply an external trace/correlation identifier'],
  ];
}

export default Kernel;
