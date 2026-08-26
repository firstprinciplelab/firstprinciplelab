'use strict';

import { Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { CommandPolicyError } from '../errors/ConsoleError.js';
import { redact } from '../diagnostics/redact.js';

/**
 * Secure registered-command control plane. It never accepts shell strings and
 * is disabled by default. HTTP/WS/TCP adapters can call execute().
 */
export class ConsoleControlPlane {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('ConsoleControlPlane requires a ConsoleManager.');
    this.manager = options.manager;
    this.enabled = options.enabled === true;
    this.authenticate = options.authenticate || null;
    this.authorize = options.authorize || null;
    this.allow = compilePatterns(options.allow || []);
    this.deny = compilePatterns(options.deny || ['serve', 'raw:shell']);
    this.maxActive = Math.max(1, Number(options.maxActive) || 4);
    this.maxArgs = Math.max(1, Number(options.maxArgs) || 1_000);
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 1024 * 1024);
    this.maxOutputBytes = Math.max(1_024, Number(options.maxOutputBytes) || 4 * 1024 * 1024);
    this.maxBuckets = Math.max(16, Number(options.maxBuckets) || 10_000);
    this.replayWindowMs = Math.max(0, Number(options.replayWindowMs) || 5 * 60_000);
    this.maxReplayEntries = Math.max(1, Number(options.maxReplayEntries) || 10_000);
    this.requireNonce = options.requireNonce === true;
    this.rate = {
      limit: Math.max(1, Number(options.rateLimit) || 30),
      windowMs: Math.max(1000, Number(options.rateWindowMs) || 60_000),
    };
    this.audit = options.audit || null;
    this.active = 0;
    this.buckets = new Map();
    this.replay = new Map();
    this.closed = false;
  }

  async execute(request = {}, credentials = null) {
    if (this.closed) throw new CommandPolicyError('Remote console control plane is closed.');
    if (!this.enabled) throw new CommandPolicyError('Remote console control plane is disabled.');
    if (this.active >= this.maxActive) throw new CommandPolicyError('Remote console concurrency limit reached.');
    const command = String(request.command || '').trim().toLowerCase();
    if (!command || /[\s;&|`$<>\r\n]/.test(command)) {
      throw new CommandPolicyError('Remote command name is invalid.', { command });
    }
    const args = Array.isArray(request.args) ? request.args.map(String) : [];
    if (args.length > this.maxArgs || byteLength(request) > this.maxBytes) {
      throw new CommandPolicyError('Remote command request exceeds configured limits.', {
        maxArgs: this.maxArgs,
        maxBytes: this.maxBytes,
      });
    }
    if (!this.manager.has(command)) throw new CommandPolicyError(`Remote command [${command}] is not registered.`);
    const inspected = this.manager.inspect?.(command);
    const metadata = inspected?.metadata || inspected?.meta || inspected || {};
    if (metadata.remoteAllowed === false) throw new CommandPolicyError(`Remote command [${command}] explicitly forbids remote execution.`, { command });
    if (!this.allow.length || matches(this.deny, command) || !matches(this.allow, command)) {
      throw new CommandPolicyError(`Remote command [${command}] is not allowlisted.`, { command });
    }
    const actor = this.authenticate ? await this.authenticate(credentials, request) : credentials;
    if (!actor) throw new CommandPolicyError('Remote console authentication failed.');
    const actorId = String(actor.id || actor.sub || actor.name || 'anonymous');
    this._rateLimit(actorId);
    this._assertReplaySafe(actorId, request.nonce ?? request.requestId ?? request.idempotencyKey);
    const authorized = this.authorize ? await this.authorize(actor, command, request) : true;
    if (!authorized) {
      throw new CommandPolicyError(`Remote actor is not authorized for [${command}].`, {
        actor: actorId,
        command,
      });
    }

    const correlationId = request.correlationId || randomUUID();
    const output = sink(this.maxOutputBytes);
    const errorOutput = sink(this.maxOutputBytes);
    this.active++;
    this.audit?.record?.({
      event: 'control-plane.started',
      actor: actorId,
      command,
      correlationId,
      input: redact(request),
    });
    try {
      const result = await this.manager.runCommand(command, args, {
        options: request.options || {},
        tenant: request.tenant || null,
        correlationId,
        output,
        errorOutput,
        format: 'json',
        noInteraction: true,
        setProcessExitCode: false,
        signal: request.signal,
      });
      const response = {
        correlationId,
        actor: actorId,
        result: result.toJSON?.() || result,
        stdout: output.text(),
        stderr: errorOutput.text(),
        truncated: { stdout: output.truncated, stderr: errorOutput.truncated },
      };
      this.audit?.record?.({
        event: 'control-plane.completed',
        actor: actorId,
        command,
        correlationId,
        exitCode: result.exitCode,
      });
      return response;
    } catch (error) {
      this.audit?.record?.({
        event: 'control-plane.failed',
        actor: actorId,
        command,
        correlationId,
        error,
      });
      throw error;
    } finally {
      this.active = Math.max(0, this.active - 1);
    }
  }

  _rateLimit(actor) {
    const now = Date.now();
    if (this.buckets.size >= this.maxBuckets) this._pruneBuckets(now);
    let bucket = this.buckets.get(actor);
    if (!bucket || bucket.resetAt <= now) bucket = { count: 0, resetAt: now + this.rate.windowMs };
    bucket.count++;
    this.buckets.set(actor, bucket);
    if (bucket.count > this.rate.limit) {
      throw new CommandPolicyError('Remote console rate limit exceeded.', {
        actor,
        resetAt: bucket.resetAt,
      });
    }
  }

  _pruneBuckets(now = Date.now()) {
    for (const [actor, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(actor);
    }
    while (this.buckets.size >= this.maxBuckets) {
      const oldest = this.buckets.keys().next().value;
      if (oldest == null) break;
      this.buckets.delete(oldest);
    }
  }

  _assertReplaySafe(actor, nonce) {
    if (this.replayWindowMs <= 0 && !this.requireNonce) return;
    if (nonce == null || String(nonce).trim() === '') {
      if (this.requireNonce) throw new CommandPolicyError('Remote console request nonce is required.');
      return;
    }
    const value = String(nonce);
    if (Buffer.byteLength(value) > 512) throw new CommandPolicyError('Remote console request nonce is too large.');
    const now = Date.now();
    this._pruneReplay(now);
    const key = `${actor}:${value}`;
    if (this.replay.has(key)) {
      throw new CommandPolicyError('Remote console request replay was rejected.', { actor, nonce: '[redacted]' });
    }
    this.replay.set(key, now + this.replayWindowMs);
  }

  _pruneReplay(now = Date.now()) {
    for (const [key, expiresAt] of this.replay) if (expiresAt <= now) this.replay.delete(key);
    while (this.replay.size >= this.maxReplayEntries) {
      const oldest = this.replay.keys().next().value;
      if (oldest == null) break;
      this.replay.delete(oldest);
    }
  }

  close() {
    this.closed = true;
    this.buckets.clear();
    this.replay.clear();
  }
}

function compilePatterns(values) {
  const globstar = '\u0000GLOBSTAR\u0000';
  return (Array.isArray(values) ? values : [values])
    .filter(Boolean)
    .map((value) => {
      const escaped = String(value)
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, globstar)
        .replace(/\*/g, '[^:]*')
        .replaceAll(globstar, '.*');
      return new RegExp(`^${escaped}$`);
    });
}
function matches(patterns, command) { return patterns.some((pattern) => pattern.test(command)); }
function byteLength(value) {
  try { return Buffer.byteLength(JSON.stringify(value)); }
  catch { return Number.POSITIVE_INFINITY; }
}
function sink(maxBytes) {
  const chunks = [];
  let bytes = 0;
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = Math.max(0, maxBytes - bytes);
      if (remaining > 0) {
        const accepted = input.length > remaining ? input.subarray(0, remaining) : input;
        chunks.push(accepted);
        bytes += accepted.length;
      }
      if (input.length > remaining) stream.truncated = true;
      callback();
    },
  });
  stream.isTTY = false;
  stream.truncated = false;
  stream.text = () => Buffer.concat(chunks).toString('utf8');
  return stream;
}
export default ConsoleControlPlane;
