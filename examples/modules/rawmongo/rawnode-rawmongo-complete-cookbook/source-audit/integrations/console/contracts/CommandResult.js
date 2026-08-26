'use strict';

import { ExitCode, exitStatus, normalizeExitCode } from './ExitCode.js';
import { serializeError, toJsonSafe } from '../support/serialization.js';

function timeMs(primary, secondary, fallback = Date.now()) {
  const direct = Number(primary);
  if (Number.isFinite(direct)) return direct;
  const parsed = secondary == null ? Number.NaN : Date.parse(secondary);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function iso(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

export class CommandResult {
  constructor(options = {}) {
    const startedAtMs = timeMs(options.startedAtMs, options.startedAt);
    const finishedAtMs = timeMs(options.finishedAtMs, options.finishedAt, Date.now());
    const defaultExitCode = options.ok === false ? ExitCode.FAILURE : ExitCode.SUCCESS;
    const exitCode = normalizeExitCode(options.exitCode, defaultExitCode);
    this.ok = options.ok === undefined ? exitCode === ExitCode.SUCCESS : options.ok === true;
    this.status = options.status || (this.ok ? 'succeeded' : exitStatus(exitCode));
    this.exitCode = exitCode;
    this.command = options.command || null;
    this.data = options.data === undefined ? null : toJsonSafe(options.data);
    this.message = options.message || null;
    this.warnings = Object.freeze([...(options.warnings || [])].map((item) => toJsonSafe(item)));
    this.diagnostics = options.diagnostics == null ? null : toJsonSafe(options.diagnostics);
    this.error = options.error == null ? null : toJsonSafe(options.error);
    this.correlationId = options.correlationId || null;
    this.startedAt = iso(options.startedAt ?? startedAtMs);
    this.finishedAt = iso(options.finishedAt ?? finishedAtMs);
    this.durationMs = Number(options.durationMs ?? Math.max(0, finishedAtMs - startedAtMs));
    this.output = options.output == null ? null : toJsonSafe(options.output);
    this.metadata = options.metadata == null ? null : toJsonSafe(options.metadata);
    Object.freeze(this);
  }

  static success(data = null, options = {}) {
    return new CommandResult({ ...options, ok: true, exitCode: options.exitCode ?? ExitCode.SUCCESS, data });
  }
  static degraded(data = null, options = {}) {
    return new CommandResult({ ...options, ok: false, status: 'degraded', exitCode: ExitCode.DEGRADED, data });
  }
  static failure(error, options = {}) {
    const exitCode = options.exitCode ?? error?.exitCode ?? ExitCode.FAILURE;
    return new CommandResult({
      ...options,
      ok: false,
      status: options.status || exitStatus(exitCode),
      exitCode,
      error: serializeError(error, { stack: options.stack === true }),
      message: options.message || error?.message || String(error),
    });
  }

  with(overrides = {}) { return new CommandResult({ ...this.toJSON(), ...overrides }); }
  toJSON() {
    return {
      ok: this.ok,
      status: this.status,
      exitCode: this.exitCode,
      command: this.command,
      data: this.data,
      message: this.message,
      warnings: [...this.warnings],
      diagnostics: this.diagnostics,
      error: this.error,
      correlationId: this.correlationId,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      durationMs: this.durationMs,
      output: this.output,
      metadata: this.metadata,
    };
  }
}

export function normalizeCommandResult(value, options = {}) {
  if (value instanceof CommandResult) {
    return value.command || !options.command ? value : value.with({ command: options.command, ...options });
  }
  if (Number.isInteger(value)) {
    return new CommandResult({ ...options, ok: value === ExitCode.SUCCESS, exitCode: value, data: null });
  }
  if (value && typeof value === 'object' && ('ok' in value || 'exitCode' in value || 'status' in value)) {
    const control = new Set([
      'ok', 'status', 'exitCode', 'command', 'data', 'result', 'message',
      'warnings', 'diagnostics', 'error', 'correlationId', 'startedAt',
      'finishedAt', 'durationMs', 'output', 'metadata',
    ]);
    const payload = Object.fromEntries(Object.entries(value).filter(([key]) => !control.has(key)));
    const data = value.data !== undefined
      ? value.data
      : value.result !== undefined
        ? value.result
        : Object.keys(payload).length
          ? payload
          : null;
    return new CommandResult({ ...options, ...value, data });
  }
  return CommandResult.success(value ?? null, options);
}

export default CommandResult;
