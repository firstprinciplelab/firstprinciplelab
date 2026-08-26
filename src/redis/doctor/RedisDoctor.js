'use strict';
// src/redis/doctor/RedisDoctor.js
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { normalizeRedisOptions, safeRedisOptions, validateRedisOptions } from '../config/options.js';
import { RedisDoctorError } from '../public/errors.js';

const STATUS_RANK = Object.freeze({ pass: 0, skip: 0, warn: 1, fail: 2 });

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function parseInfo(value) {
  const out = Object.create(null);
  let section = 'default';
  out[section] = Object.create(null);
  for (const raw of text(value).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      section = line.slice(1).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'default';
      out[section] ||= Object.create(null);
      continue;
    }
    const index = line.indexOf(':');
    if (index === -1) continue;
    out[section][line.slice(0, index)] = line.slice(index + 1);
  }
  return out;
}

function normalizeRole(reply) {
  if (!Array.isArray(reply) || !reply.length) return { role: text(reply) || 'unknown', raw: reply };
  const role = text(reply[0]).toLowerCase();
  return {
    role,
    replicationOffset: Number(text(reply[1])) || 0,
    replicas: Array.isArray(reply[2]) ? reply[2].length : undefined,
  };
}

function errorDetails(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code,
    message: error?.message || String(error),
    delivery: error?.delivery,
    ambiguous: error?.ambiguous === true,
  };
}

function sanitizeCheck(check) {
  const out = { ...check };
  if (out.error instanceof Error) out.error = errorDetails(out.error);
  return out;
}

function aclRecommendations(options) {
  const commands = new Set(['PING', 'INFO', 'ROLE', 'COMMAND']);
  const categories = new Set(['@connection']);
  if (options.database > 0) commands.add('SELECT');
  if (options.bootstrap?.setInfo) commands.add('CLIENT');
  if (options.tracking?.enabled) commands.add('CLIENT');
  if (options.publisher?.enabled) commands.add('PUBLISH');
  if (options.pubsub !== false) {
    for (const command of ['SUBSCRIBE', 'UNSUBSCRIBE', 'PSUBSCRIBE', 'PUNSUBSCRIBE', 'SSUBSCRIBE', 'SUNSUBSCRIBE']) commands.add(command);
  }
  if (options.scripts !== false) {
    for (const command of ['EVAL', 'EVALSHA', 'SCRIPT']) commands.add(command);
    categories.add('@scripting');
  }
  if (options.functions !== false) {
    for (const command of ['FCALL', 'FCALL_RO', 'FUNCTION']) commands.add(command);
  }
  if (options.streams !== false) {
    for (const command of ['XADD', 'XREAD', 'XREADGROUP', 'XACK', 'XAUTOCLAIM', 'XGROUP', 'XINFO', 'XPENDING']) commands.add(command);
    categories.add('@stream');
  }
  if (options.driver === 'cluster') {
    for (const command of ['CLUSTER', 'READONLY', 'ASKING']) commands.add(command);
  }
  return { commands: Array.from(commands).sort(), categories: Array.from(categories).sort() };
}

async function withTimeout(task, timeoutMs, label, signal) {
  if (signal?.aborted) throw Object.assign(new Error(`${label} aborted.`), { code: 'REDIS_DOCTOR_ABORTED' });
  let timer = null;
  let abortHandler = null;
  const timeout = new Promise((_, reject) => {
    if (timeoutMs > 0) {
      timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms.`), {
        code: 'REDIS_DOCTOR_TIMEOUT',
      })), timeoutMs);
      timer.unref?.();
    }
    if (signal) {
      abortHandler = () => reject(Object.assign(new Error(`${label} aborted.`), { code: 'REDIS_DOCTOR_ABORTED' }));
      signal.addEventListener('abort', abortHandler, { once: true });
    }
  });
  try { return await Promise.race([Promise.resolve().then(task), timeout]); }
  finally {
    if (timer) clearTimeout(timer);
    if (abortHandler) signal?.removeEventListener?.('abort', abortHandler);
  }
}

export class RedisDoctor {
  constructor(options = {}) {
    this.options = options;
    this.timeoutMs = Math.max(100, Number(options.timeoutMs) || 5_000);
    this.signal = options.signal;
    this.client = options.client || null;
    this.ownsClient = !this.client;
    this.checks = [];
    this.startedAt = 0;
    this.safeConfig = null;
    this.normalized = null;
  }

  async run(input = this.options.redis || this.options.options || {}) {
    this.startedAt = Date.now();
    const started = performance.now();
    this.checks = [];

    const validation = validateRedisOptions(input);
    if (!validation.ok) {
      for (const item of validation.errors) this._push('configuration', 'fail', item.message, { code: item.code });
      return this._report(started, null);
    }

    this.normalized = normalizeRedisOptions(input);
    this.safeConfig = safeRedisOptions(this.normalized);
    this._push('configuration', 'pass', 'Configuration normalized successfully.', {
      profile: this.normalized.profile,
      driver: this.normalized.driver,
      endpoint: this._safeEndpoint(),
    });
    this._securityChecks();
    await this._dnsChecks();

    try {
      if (!this.client) {
        const { createClient } = await import('../index.js');
        this.client = createClient({ ...this.normalized, autoConnect: false, lazyConnect: true });
      }

      await this._check('connect', async () => {
        if (typeof this.client.connectAsync === 'function') {
          await this.client.connectAsync({ timeoutMs: this.timeoutMs, signal: this.signal });
        } else {
          await this.client.connect();
        }
        return {
          summary: 'Redis connection and bootstrap completed.',
          details: { status: this.client.status, endpoint: this.client.connection?.endpoint?.() || this._safeEndpoint() },
        };
      });

      if (!this._failed('connect')) {
        await this._check('ping', async () => {
          const reply = await this.client.sendCommand(['PING'], { timeoutMs: this.timeoutMs, signal: this.signal });
          const pong = text(reply);
          if (pong.toUpperCase() !== 'PONG') throw Object.assign(new Error(`Unexpected PING response: ${pong}`), { code: 'REDIS_DOCTOR_PING_INVALID' });
          return { summary: 'PING returned PONG.', details: { reply: pong } };
        });

        await this._check('server-info', async () => {
          const reply = await this.client.sendCommand(['INFO', 'SERVER'], { timeoutMs: this.timeoutMs, signal: this.signal });
          const info = parseInfo(reply);
          const server = info.server || info.default || {};
          return {
            summary: server.redis_version ? `Redis server ${server.redis_version} reported successfully.` : 'INFO SERVER completed.',
            details: {
              redisVersion: server.redis_version,
              redisMode: server.redis_mode,
              processId: server.process_id,
              runId: server.run_id ? '[redacted]' : undefined,
            },
          };
        }, { optional: true });

        await this._check('role', async () => {
          const role = normalizeRole(await this.client.sendCommand(['ROLE'], { timeoutMs: this.timeoutMs, signal: this.signal }));
          return { summary: `Redis node role is ${role.role}.`, details: role };
        }, { optional: true });

        await this._topologyCheck();
        await this._writeProbe();
        this._runtimeChecks();
      }
    } finally {
      if (this.ownsClient && this.client) {
        try { await this.client.close?.({ drain: false, timeoutMs: Math.min(this.timeoutMs, 2_000) }); }
        catch { try { this.client.disconnect?.(); } catch {} }
      }
    }

    return this._report(started, this.client);
  }

  _securityChecks() {
    const options = this.normalized;
    if (options.password && !options.tls && !options.path) {
      this._push('security.transport', 'warn', 'Password authentication is configured without TLS.', {
        recommendation: 'Use rediss:// or tls.enabled=true outside a trusted private network.',
      });
    } else {
      this._push('security.transport', 'pass', options.tls ? 'TLS is enabled.' : 'No password-over-plaintext condition detected.');
    }

    if (options.tls?.rejectUnauthorized === false) {
      this._push('security.certificate', 'warn', 'TLS certificate verification is disabled.', {
        recommendation: 'Enable rejectUnauthorized and configure the expected CA/server name in production.',
      });
    } else if (options.tls) {
      this._push('security.certificate', 'pass', 'TLS certificate verification remains enabled.');
    } else {
      this._push('security.certificate', 'skip', 'TLS certificate checks do not apply to this configuration.');
    }

    if (options.profile === 'enterprise' && options.commandPolicy?.dangerous !== 'deny') {
      this._push('security.command-policy', 'warn', 'Enterprise profile is not denying dangerous administrative commands.');
    } else {
      this._push('security.command-policy', 'pass', `Dangerous-command policy is ${options.commandPolicy?.dangerous || 'allow'}.`);
    }

    this._push('security.acl-plan', 'pass', 'Computed a least-privilege ACL command plan.', aclRecommendations(options));
  }

  async _dnsChecks() {
    const endpoints = [];
    const add = (host, port, source) => {
      if (host && !endpoints.some((entry) => entry.host === host && entry.port === port && entry.source === source)) endpoints.push({ host, port, source });
    };

    if (!this.normalized.path) add(this.normalized.host, this.normalized.port, 'primary');
    for (const node of this.normalized.nodes || this.normalized.startupNodes || this.normalized.cluster?.nodes || []) {
      if (typeof node === 'string') add(node.replace(/^\[|\](?=:|$)/g, '').split(':')[0], 6379, 'cluster');
      else add(node.host || node.hostname, node.port || 6379, 'cluster');
    }
    for (const node of this.normalized.sentinels || this.normalized.sentinel?.sentinels || []) {
      if (typeof node === 'string') add(node.replace(/^\[|\](?=:|$)/g, '').split(':')[0], 26379, 'sentinel');
      else add(node.host || node.hostname, node.port || 26379, 'sentinel');
    }

    if (!endpoints.length && this.normalized.path) {
      this._push('dns', 'skip', 'Unix-domain socket configuration does not require DNS.');
      return;
    }

    for (const endpoint of endpoints) {
      const id = `dns.${endpoint.source}.${endpoint.host}`;
      if (isIP(endpoint.host)) {
        this._push(id, 'pass', `${endpoint.host} is already an IP address.`, { port: endpoint.port });
        continue;
      }
      await this._check(id, async () => {
        const result = await lookup(endpoint.host, { all: true, verbatim: true });
        return {
          summary: `${endpoint.host} resolved to ${result.length} address${result.length === 1 ? '' : 'es'}.`,
          details: { addresses: result.map((entry) => ({ address: entry.address, family: entry.family })), port: endpoint.port },
        };
      });
    }
  }

  async _topologyCheck() {
    const capabilities = this.client.capabilities?.() || {};
    if (capabilities.cluster) {
      const snapshot = this.client.snapshot?.();
      const topology = snapshot?.topology;
      const complete = topology?.complete === true;
      this._push('topology.cluster', complete ? 'pass' : 'warn', complete
        ? 'Redis Cluster topology covers all 16,384 slots.'
        : 'Redis Cluster topology is incomplete or could not be confirmed.', {
        generation: topology?.generation,
        slotCoverage: topology?.slotCoverage,
        nodeCount: topology?.nodes?.length,
      });
      return;
    }
    if (capabilities.sentinel) {
      const snapshot = this.client.snapshot?.()?.sentinel;
      this._push('topology.sentinel', snapshot?.current ? 'pass' : 'warn', snapshot?.current
        ? 'Redis Sentinel has a verified current master.'
        : 'Redis Sentinel current master is not verified.', {
        masterName: snapshot?.masterName,
        generation: snapshot?.generation,
        current: snapshot?.current,
      });
      return;
    }
    this._push('topology', 'pass', 'Standalone Redis topology selected.');
  }

  async _writeProbe() {
    if (this.options.writeProbe !== true) {
      this._push('write-probe', 'skip', 'Write probe disabled; no data was modified.');
      return;
    }
    const key = `${this.options.writeProbePrefix || '__rawnode:doctor'}:${process.pid}:${Date.now()}`;
    await this._check('write-probe', async () => {
      await this.client.sendCommand(['SET', key, 'ok', 'PX', Math.max(1_000, this.timeoutMs * 2)], { timeoutMs: this.timeoutMs });
      const value = text(await this.client.sendCommand(['GET', key], { timeoutMs: this.timeoutMs }));
      await this.client.sendCommand(['DEL', key], { timeoutMs: this.timeoutMs }).catch(() => {});
      if (value !== 'ok') throw Object.assign(new Error('Redis write/read probe returned an unexpected value.'), { code: 'REDIS_DOCTOR_WRITE_INVALID' });
      return { summary: 'Ephemeral SET/GET/DEL write probe succeeded.' };
    });
  }

  _runtimeChecks() {
    const capabilities = this.client.capabilities?.() || null;
    this._push('capabilities', 'pass', 'Client capability surface inspected.', capabilities);
    const health = this.client.health?.() || null;
    const unhealthy = health && ['destroyed', 'closed', 'not_ready'].includes(health.status);
    this._push('runtime-health', unhealthy ? 'warn' : 'pass', unhealthy
      ? `Client health is ${health.status}.`
      : 'Client health and pressure are within configured limits.', health);
  }

  async _check(id, fn, options = {}) {
    const started = performance.now();
    try {
      const result = await withTimeout(fn, options.timeoutMs || this.timeoutMs, id, this.signal);
      this._push(id, 'pass', result?.summary || `${id} passed.`, result?.details, performance.now() - started);
    } catch (error) {
      this._push(id, options.optional ? 'warn' : 'fail', error?.message || `${id} failed.`, undefined, performance.now() - started, error);
    }
  }

  _failed(id) {
    return this.checks.some((check) => check.id === id && check.status === 'fail');
  }

  _push(id, status, summary, details = undefined, durationMs = 0, error = undefined) {
    this.checks.push(sanitizeCheck({ id, status, summary, details, durationMs: Math.round(durationMs * 1000) / 1000, error }));
  }

  _safeEndpoint() {
    if (!this.normalized) return null;
    if (this.normalized.path) return { path: this.normalized.path };
    return { host: this.normalized.host, port: this.normalized.port, tls: !!this.normalized.tls, database: this.normalized.database };
  }

  _report(started, client) {
    const rank = this.checks.reduce((max, check) => Math.max(max, STATUS_RANK[check.status] ?? 0), 0);
    const status = rank >= 2 ? 'fail' : (rank === 1 ? 'warn' : 'pass');
    return {
      schemaVersion: 1,
      ok: status !== 'fail',
      status,
      startedAt: new Date(this.startedAt).toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      profile: this.normalized?.profile,
      driver: this.normalized?.driver,
      configuration: this.safeConfig,
      checks: this.checks.map(sanitizeCheck),
      summary: {
        passed: this.checks.filter((check) => check.status === 'pass').length,
        warnings: this.checks.filter((check) => check.status === 'warn').length,
        failed: this.checks.filter((check) => check.status === 'fail').length,
        skipped: this.checks.filter((check) => check.status === 'skip').length,
      },
      capabilities: client?.capabilities?.() || null,
      health: client?.health?.() || null,
    };
  }
}

export function formatDoctorReport(report, options = {}) {
  if (!report || typeof report !== 'object') throw new RedisDoctorError('Invalid Redis doctor report.');
  if (options.json) return `${JSON.stringify(report, null, 2)}\n`;
  const icon = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', skip: 'SKIP' };
  const lines = [
    `RawNode Redis Doctor: ${String(report.status || 'unknown').toUpperCase()}`,
    `Driver: ${report.driver || 'unknown'} | Profile: ${report.profile || 'unknown'} | Duration: ${report.durationMs || 0}ms`,
    '',
  ];
  for (const check of report.checks || []) {
    lines.push(`[${icon[check.status] || check.status}] ${check.id}: ${check.summary}`);
    if (check.error?.code) lines.push(`       code=${check.error.code}`);
  }
  lines.push('', `Passed ${report.summary?.passed || 0}, warned ${report.summary?.warnings || 0}, failed ${report.summary?.failed || 0}, skipped ${report.summary?.skipped || 0}.`);
  return `${lines.join('\n')}\n`;
}

export async function runRedisDoctor(input = {}, options = {}) {
  return new RedisDoctor(options).run(input);
}

export default RedisDoctor;
