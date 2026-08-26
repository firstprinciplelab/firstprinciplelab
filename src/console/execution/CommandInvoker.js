'use strict';

import { Command } from '../Command.js';
import { CommandInput } from '../input/CommandInput.js';
import { SignatureCompiler } from '../input/SignatureCompiler.js';
import { CommandResult, normalizeCommandResult } from '../contracts/CommandResult.js';
import { ProcessExitGuard, ProcessExitSignal } from './ProcessExitGuard.js';
import { LocalMutex } from './LocalMutex.js';
import { LegacyCommandAdapter } from './LegacyCommandAdapter.js';
import { currentInvocation, runWithInvocation } from './InvocationStore.js';

function globalVerbose(input) {
  const value = input?.option('verbose', false);
  return Array.isArray(value) ? value.length : (value ? 1 : 0);
}

export class CommandInvoker {
  constructor(options = {}) {
    this.registry = options.registry;
    this.captureMachineOutput = options.captureMachineOutput !== false;
    this.includeOutputInResult = options.includeOutputInResult !== false;
    this.rejectUnknownOptions = options.rejectUnknownOptions === true;
    this.profile = options.profile || this.registry?.profile || {};
    this.processStateMutexKey = options.processStateMutexKey || 'rawnode.console.process-state';
    this.exitGuard = options.exitGuard || new ProcessExitGuard({
      enabled: options.guardProcessExit ?? this.profile.guardProcessExit !== false,
    });
    this.legacyAdapter = options.legacyAdapter || new LegacyCommandAdapter({
      legacyHandlerArguments: this.profile.legacyHandlerArguments !== false,
    });
  }

  createInput(descriptor, argv = [], options = {}) {
    const definition = SignatureCompiler.compile(descriptor.meta.signature || descriptor.meta.name);
    const policy = descriptor.meta.input || {};
    return CommandInput.parse(definition, argv, {
      invokedAs: options.invokedAs || descriptor.meta.name,
      includesCommand: false,
      rejectUnknownOptions: options.rejectUnknownOptions
        ?? policy.rejectUnknownOptions
        ?? this.profile.rejectUnknownOptions
        ?? this.rejectUnknownOptions,
      validateRequiredArguments: options.validateRequiredArguments
        ?? policy.validateRequiredArguments
        ?? this.profile.validateRequiredArguments === true,
      rejectExtraArguments: options.rejectExtraArguments
        ?? policy.rejectExtraArguments
        ?? this.profile.rejectExtraArguments === true,
      limits: options.limits || policy.limits,
    });
  }

  async invoke(context) {
    const startedAtMs = Date.now();
    const descriptor = context.descriptor;
    const meta = descriptor.meta;
    const command = await context.registry.resolveAsync(meta.name, context.app);
    context.instance = command;
    context.throwIfAborted();

    const legacy = command instanceof Command || typeof command?.parse === 'function';
    if (command && typeof command === 'object') {
      if (!command.app) command.app = context.app;
      command.setContext?.(context);
      command.setIO?.(context.io);
      command.setInput?.(context.input);
      command.setVerbosity?.({
        quiet: context.input.option('quiet', false) || context.io.machine,
        verbose: globalVerbose(context.input),
      });
      command._jsonMode = context.io.machine;
      command._startTimer?.();
    }

    context.event('console:command:invoking', {
      adapter: meta.invocation || inferAdapter(command),
      legacy,
    });

    let mutex = null;
    let priorArgv = null;
    let priorExitCode;
    let requestedExitCode = 0;
    let raw;
    let failure = null;
    const serializeProcessState = this.profile.serializeLegacyProcessState !== false || legacy;
    const parentInvocation = currentInvocation();
    const parentProcessState = parentInvocation?.processState || null;
    const processState = parentProcessState || {
      nestedMutexKey: `${this.processStateMutexKey}:nested:${context.correlationId}`,
      depth: 0,
    };

    try {
      if (serializeProcessState) {
        const nestedAlreadyOwned = parentProcessState && parentInvocation?.ownsNestedProcessState === true;
        if (!parentProcessState) {
          mutex = await LocalMutex.acquire(this.processStateMutexKey, {
            signal: context.signal,
            command: meta.name,
            timeoutMs: context.deadline?.remainingMs === Number.POSITIVE_INFINITY
              ? 0
              : context.deadline?.remainingMs,
          });
        } else if (!nestedAlreadyOwned) {
          mutex = await LocalMutex.acquire(processState.nestedMutexKey, {
            signal: context.signal,
            command: meta.name,
            timeoutMs: context.deadline?.remainingMs === Number.POSITIVE_INFINITY
              ? 0
              : context.deadline?.remainingMs,
          });
        }
      }

      priorArgv = process.argv;
      priorExitCode = process.exitCode;
      if (this.profile.legacyGlobalArgvFallback !== false) {
        process.argv = [
          priorArgv?.[0] || process.execPath,
          priorArgv?.[1] || 'raw',
          context.input.invokedAs || meta.name,
          ...context.input.raw,
        ];
      }
      process.exitCode = 0;

      raw = await runWithInvocation({
        argv: [context.input.invokedAs || meta.name, ...context.input.raw],
        context,
        input: context.input,
        command,
        processState,
        ownsNestedProcessState: !!parentProcessState,
      }, async () => await this.exitGuard.run(async () => await context.io.captureConsole(
        async () => await context.deadline.race(this._call(command, context)),
        {
          enabled: this.captureMachineOutput,
          maxBytes: context.io.maxCapturedBytes,
        },
      )));
      requestedExitCode = Number(process.exitCode || 0);
    } catch (error) {
      requestedExitCode = Number(process.exitCode || 0);
      if (error instanceof ProcessExitSignal) requestedExitCode = error.exitCode;
      else failure = error;
    } finally {
      if (this.profile.legacyGlobalArgvFallback !== false && priorArgv) process.argv = priorArgv;
      process.exitCode = priorExitCode;
      mutex?.release?.();
    }

    const finishedAtMs = Date.now();
    let result;
    if (failure) {
      result = CommandResult.failure(failure, {
        command: meta.name,
        correlationId: context.correlationId,
        startedAtMs,
        finishedAtMs,
        durationMs: finishedAtMs - startedAtMs,
        output: context.io.machine && this.includeOutputInResult ? context.io.snapshot() : null,
        stack: globalVerbose(context.input) > 1,
      });
    } else {
      result = normalizeCommandResult(raw, {
        command: meta.name,
        correlationId: context.correlationId,
        startedAtMs,
        finishedAtMs,
        durationMs: finishedAtMs - startedAtMs,
      });
      if (requestedExitCode !== 0) {
        result = result.with({
          ok: false,
          exitCode: requestedExitCode,
          status: requestedExitCode === 130 || requestedExitCode === 143 ? 'cancelled' : 'failed',
        });
      }
      if (context.io.machine && this.includeOutputInResult) result = result.with({ output: context.io.snapshot() });
    }

    if (!context.io.machine) command?._doneTimer?.();
    return result;
  }

  async _call(command, context) {
    if (typeof command === 'function' && typeof command.handle !== 'function') {
      return await command(context.input, context);
    }
    if (!command || typeof command.handle !== 'function') {
      throw new TypeError(`Command [${context.command}] does not expose handle().`);
    }
    if (command instanceof Command || command.__rawNodeConsoleCommand === true) {
      return await command.handle();
    }
    return await this.legacyAdapter.invoke(command, context);
  }
}

function inferAdapter(command) {
  if (command instanceof Command || typeof command?.parse === 'function') return 'legacy-command';
  if (typeof command === 'function') return 'function-command';
  return 'object-command';
}

export default CommandInvoker;
