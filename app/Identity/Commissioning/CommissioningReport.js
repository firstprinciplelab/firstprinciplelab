'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  COMMISSIONING_STATUS,
  TERMINAL_FAILURE_STATUSES,
  normalizeStatus,
} from './CommissioningStatus.js';

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])]),
  );
}

function canonicalJson(value) {
  return JSON.stringify(stable(value));
}

async function atomicWrite(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, content, { mode: 0o600 });
  await fs.rename(temporary, file);
}

export default class CommissioningReport {
  constructor({
    id = crypto.randomUUID(),
    release = '0.7.1',
    environment = process.env.NODE_ENV || 'development',
    startedAt = new Date().toISOString(),
    root = process.cwd(),
  } = {}) {
    this.id = id;
    this.release = release;
    this.environment = environment;
    this.startedAt = startedAt;
    this.completedAt = null;
    this.root = path.resolve(root);
    this.checks = [];
    this.evidence = {};
    this.accepted = false;
    this.fingerprint = null;
  }

  add({
    id,
    title,
    status,
    message = '',
    evidence = null,
    required = true,
    durationMs = null,
  }) {
    if (!id) throw new TypeError('Commissioning check id is required.');
    if (this.checks.some((check) => check.id === id)) {
      throw new Error(`Duplicate commissioning check id: ${id}`);
    }

    const check = Object.freeze({
      id: String(id),
      title: String(title || id),
      status: normalizeStatus(status),
      message: String(message || ''),
      required: Boolean(required),
      durationMs: Number.isFinite(durationMs) ? durationMs : null,
      evidence: evidence == null ? null : stable(evidence),
      recordedAt: new Date().toISOString(),
    });

    this.checks.push(check);
    return check;
  }

  pass(id, title, message, evidence = null, required = true, durationMs = null) {
    return this.add({
      id,
      title,
      status: COMMISSIONING_STATUS.PASS,
      message,
      evidence,
      required,
      durationMs,
    });
  }

  fail(id, title, message, evidence = null, required = true, durationMs = null) {
    return this.add({
      id,
      title,
      status: COMMISSIONING_STATUS.FAIL,
      message,
      evidence,
      required,
      durationMs,
    });
  }

  blocked(id, title, message, evidence = null, required = true, durationMs = null) {
    return this.add({
      id,
      title,
      status: COMMISSIONING_STATUS.BLOCKED,
      message,
      evidence,
      required,
      durationMs,
    });
  }

  warn(id, title, message, evidence = null, required = false, durationMs = null) {
    return this.add({
      id,
      title,
      status: COMMISSIONING_STATUS.WARN,
      message,
      evidence,
      required,
      durationMs,
    });
  }

  skipped(id, title, message, evidence = null, required = false, durationMs = null) {
    return this.add({
      id,
      title,
      status: COMMISSIONING_STATUS.SKIPPED,
      message,
      evidence,
      required,
      durationMs,
    });
  }

  setEvidence(key, value) {
    this.evidence[String(key)] = stable(value);
    return this;
  }

  summary() {
    const counts = Object.fromEntries(
      Object.values(COMMISSIONING_STATUS).map((status) => [status, 0]),
    );

    for (const check of this.checks) counts[check.status] += 1;

    const requiredFailures = this.checks.filter(
      (check) => check.required && TERMINAL_FAILURE_STATUSES.has(check.status),
    );

    return Object.freeze({
      total: this.checks.length,
      counts: Object.freeze(counts),
      requiredFailures: Object.freeze(requiredFailures.map((check) => check.id)),
      accepted: requiredFailures.length === 0,
    });
  }

  complete() {
    this.completedAt = new Date().toISOString();
    const summary = this.summary();
    this.accepted = summary.accepted;

    const unsigned = this.toJSON({ includeFingerprint: false });
    this.fingerprint = crypto
      .createHash('sha256')
      .update(canonicalJson(unsigned))
      .digest('hex');

    return this;
  }

  toJSON({ includeFingerprint = true } = {}) {
    const result = {
      schema: 'fpl.institutional-commissioning-report.v1',
      id: this.id,
      release: this.release,
      environment: this.environment,
      root: this.root,
      startedAt: this.startedAt,
      completedAt: this.completedAt,
      accepted: this.accepted,
      summary: this.summary(),
      checks: this.checks,
      evidence: stable(this.evidence),
    };

    if (includeFingerprint) result.fingerprint = this.fingerprint;
    return stable(result);
  }

  async write(directory) {
    if (!this.completedAt) this.complete();

    const body = `${JSON.stringify(this.toJSON(), null, 2)}\n`;
    const file = path.resolve(directory, `${this.startedAt.replace(/[:.]/g, '-')}-${this.id}.json`);
    const latest = path.resolve(directory, 'latest.json');

    await atomicWrite(file, body);
    await atomicWrite(latest, body);

    return Object.freeze({ file, latest, fingerprint: this.fingerprint });
  }
}
