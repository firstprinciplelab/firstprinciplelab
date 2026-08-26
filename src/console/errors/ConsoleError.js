'use strict';

import { ExitCode } from '../contracts/ExitCode.js';
import { toJsonSafe } from '../support/serialization.js';

export class ConsoleError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'CONSOLE_ERROR';
    this.exitCode = options.exitCode ?? ExitCode.FAILURE;
    this.details = options.details || null;
    this.retryable = options.retryable === true;
    this.expose = options.expose !== false;
  }

  toJSON(options = {}) {
    const value = {
      name: this.name,
      code: this.code,
      message: this.message,
      exitCode: this.exitCode,
      retryable: this.retryable,
      details: toJsonSafe(this.details),
    };
    if (options.stack === true) value.stack = this.stack;
    if (this.cause) value.cause = this.cause?.message || String(this.cause);
    return value;
  }
}

export class CommandNotFoundError extends ConsoleError {
  constructor(command, suggestions = []) {
    super(`Command "${command}" not found.`, {
      code: 'CONSOLE_COMMAND_NOT_FOUND',
      exitCode: ExitCode.INVALID_USAGE,
      details: { command, suggestions },
    });
  }
}

export class CommandConflictError extends ConsoleError {
  constructor(name, conflict) {
    super(`Command registration conflict for [${name}].`, {
      code: 'CONSOLE_COMMAND_CONFLICT',
      exitCode: ExitCode.CONFIGURATION,
      details: { name, conflict },
    });
  }
}

export class CommandInputError extends ConsoleError {
  constructor(message, details = null) {
    super(message, { code: 'CONSOLE_INPUT_INVALID', exitCode: ExitCode.INVALID_USAGE, details });
  }
}

export class CommandUnavailableError extends ConsoleError {
  constructor(command, details = null) {
    super(`Command [${command}] is unavailable.`, {
      code: 'CONSOLE_COMMAND_UNAVAILABLE',
      exitCode: ExitCode.UNAVAILABLE,
      details,
    });
  }
}

export class CommandPolicyError extends ConsoleError {
  constructor(message, details = null) {
    super(message, { code: 'CONSOLE_COMMAND_DENIED', exitCode: ExitCode.DENIED, details });
  }
}

export class CommandTimeoutError extends ConsoleError {
  constructor(command, timeoutMs) {
    super(`Command [${command}] exceeded its ${timeoutMs}ms deadline.`, {
      code: 'CONSOLE_COMMAND_TIMEOUT',
      exitCode: ExitCode.TIMEOUT,
      details: { command, timeoutMs },
      retryable: true,
    });
  }
}

export class CommandCancelledError extends ConsoleError {
  constructor(command, reason = null, exitCode = ExitCode.INTERRUPTED) {
    super(`Command [${command}] was cancelled.`, {
      code: 'CONSOLE_COMMAND_CANCELLED',
      exitCode,
      details: { command, reason: reason instanceof Error ? reason.message : reason },
      retryable: true,
    });
  }
}

export class CommandLockError extends ConsoleError {
  constructor(command, lock, cause = null) {
    super(`Command [${command}] could not acquire lock [${lock}].`, {
      code: 'CONSOLE_COMMAND_LOCKED',
      exitCode: ExitCode.UNAVAILABLE,
      details: { command, lock },
      cause,
      retryable: true,
    });
  }
}

export class CommandDiscoveryError extends ConsoleError {
  constructor(file, cause) {
    super(`Could not discover console command module [${file}].`, {
      code: 'CONSOLE_DISCOVERY_FAILED',
      exitCode: ExitCode.CONFIGURATION,
      details: { file },
      cause,
    });
  }
}

export class CommandManifestError extends ConsoleError {
  constructor(message, details = null, cause = null) {
    super(message, {
      code: 'CONSOLE_MANIFEST_INVALID',
      exitCode: ExitCode.CONFIGURATION,
      details,
      cause,
    });
  }
}

export class CommandOutputError extends ConsoleError {
  constructor(message, details = null, cause = null) {
    super(message, { code: 'CONSOLE_OUTPUT_FAILED', exitCode: ExitCode.FAILURE, details, cause });
  }
}

export default ConsoleError;
