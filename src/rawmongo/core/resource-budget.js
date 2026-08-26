'use strict';

import { RawMongoBackpressureError, RawMongoConfigurationError } from '../errors.js';

function nonNegativeInteger(value, name) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new RawMongoConfigurationError(`${name} must be a non-negative safe integer.`, {
      code: 'RAWMONGO_RESOURCE_BUDGET_INVALID',
      details: { name, value },
    });
  }
  return number;
}

function positiveInteger(value, name) {
  const number = nonNegativeInteger(value, name);
  if (number < 1) {
    throw new RawMongoConfigurationError(`${name} must be a positive safe integer.`, {
      code: 'RAWMONGO_RESOURCE_BUDGET_INVALID',
      details: { name, value },
    });
  }
  return number;
}

/**
 * Idempotent byte reservation returned by ResourceBudget.reserve().
 * A reservation may own a parent reservation, allowing hierarchical budgets
 * to release every level exactly once without callers coordinating cleanup.
 */
export class ResourceReservation {
  constructor(budget, bytes, label, parent = null, metadata = null) {
    this.budget = budget;
    this.bytes = bytes;
    this.label = label;
    this.parent = parent;
    this.metadata = metadata && typeof metadata === 'object' ? Object.freeze({ ...metadata }) : null;
    this.released = false;
    this.createdAt = Date.now();
  }

  release() {
    if (this.released) return false;
    this.released = true;
    this.budget?._release?.(this.bytes, this.label);
    this.parent?.release?.();
    return true;
  }

  snapshot() {
    return Object.freeze({
      bytes: this.bytes,
      label: this.label,
      released: this.released,
      createdAt: this.createdAt,
      metadata: this.metadata,
    });
  }

  [Symbol.dispose]() { this.release(); }
  async [Symbol.asyncDispose]() { this.release(); }
}

/**
 * Bounded byte accounting primitive. It performs admission before an allocation
 * or frame is accepted, records high-water usage, and returns idempotent leases.
 */
export class ResourceBudget {
  constructor(options = {}) {
    const limit = typeof options === 'number' ? options : options.limitBytes ?? options.limit;
    this.name = String(typeof options === 'object' ? options.name || 'rawmongo' : 'rawmongo');
    this.limit = positiveInteger(limit, `${this.name}.limitBytes`);
    this.parent = typeof options === 'object' ? options.parent || null : null;
    this.used = 0;
    this.highWater = 0;
    this.reservations = 0;
    this.releases = 0;
    this.rejected = 0;
    this.leakWarnings = 0;
    this.byLabel = new Map();
    this.closed = false;
  }

  get available() { return Math.max(0, this.limit - this.used); }

  tryReserve(bytes, label = 'anonymous', metadata = null) {
    const amount = nonNegativeInteger(bytes, 'reservation.bytes');
    const normalizedLabel = String(label || 'anonymous');
    if (this.closed) {
      this.rejected++;
      return Object.freeze({
        accepted: false,
        reason: 'closed',
        bytes: amount,
        label: normalizedLabel,
        budget: this.snapshot(),
        release: () => false,
      });
    }

    let parentReservation = null;
    if (this.parent) {
      const parentResult = this.parent.tryReserve(amount, `${this.name}:${normalizedLabel}`, metadata);
      if (!parentResult.accepted) {
        this.rejected++;
        return Object.freeze({
          accepted: false,
          reason: 'parent-capacity',
          bytes: amount,
          label: normalizedLabel,
          budget: this.snapshot(),
          parent: parentResult,
          release: () => false,
        });
      }
      parentReservation = parentResult.reservation;
    }

    if (this.used + amount > this.limit) {
      parentReservation?.release?.();
      this.rejected++;
      return Object.freeze({
        accepted: false,
        reason: 'capacity',
        bytes: amount,
        label: normalizedLabel,
        budget: this.snapshot(),
        release: () => false,
      });
    }

    this.used += amount;
    this.highWater = Math.max(this.highWater, this.used);
    this.reservations++;
    const current = this.byLabel.get(normalizedLabel) || { used: 0, highWater: 0, reservations: 0, releases: 0 };
    current.used += amount;
    current.highWater = Math.max(current.highWater, current.used);
    current.reservations++;
    this.byLabel.set(normalizedLabel, current);

    const reservation = new ResourceReservation(this, amount, normalizedLabel, parentReservation, metadata);
    return Object.freeze({
      accepted: true,
      bytes: amount,
      label: normalizedLabel,
      reservation,
      release: () => reservation.release(),
    });
  }

  reserve(bytes, label = 'anonymous', metadata = null, options = {}) {
    const result = this.tryReserve(bytes, label, metadata);
    if (result.accepted) return result.reservation;
    throw new RawMongoBackpressureError(
      options.message || `RawMongo resource budget [${this.name}] cannot admit ${result.bytes} bytes for [${result.label}].`,
      {
        code: options.code || 'RAWMONGO_RESOURCE_BUDGET_EXCEEDED',
        phase: options.phase || 'admission',
        delivery: options.delivery || 'notAdmitted',
        retryable: options.retryable !== false,
        details: {
          budget: this.snapshot(),
          requestedBytes: result.bytes,
          label: result.label,
          reason: result.reason,
          ...(options.details || {}),
        },
      },
    );
  }

  child(name, limitBytes) {
    return new ResourceBudget({ name, limitBytes, parent: this });
  }

  _release(bytes, label) {
    const amount = nonNegativeInteger(bytes, 'release.bytes');
    if (amount > this.used) {
      this.leakWarnings++;
      this.used = 0;
    } else this.used -= amount;
    this.releases++;
    const current = this.byLabel.get(label);
    if (current) {
      current.used = Math.max(0, current.used - amount);
      current.releases++;
    }
  }

  assertDrained(options = {}) {
    if (this.used === 0) return true;
    const details = this.snapshot();
    if (options.throw !== false) {
      throw new RawMongoBackpressureError(`RawMongo resource budget [${this.name}] closed with ${this.used} bytes still reserved.`, {
        code: 'RAWMONGO_RESOURCE_BUDGET_LEAK',
        phase: 'shutdown',
        delivery: 'notAdmitted',
        retryable: false,
        details,
      });
    }
    this.leakWarnings++;
    return false;
  }

  close(options = {}) {
    this.closed = true;
    if (options.assertDrained === true) this.assertDrained(options);
    return this.snapshot();
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      limit: this.limit,
      used: this.used,
      available: this.available,
      highWater: this.highWater,
      reservations: this.reservations,
      releases: this.releases,
      rejected: this.rejected,
      leakWarnings: this.leakWarnings,
      closed: this.closed,
      labels: Object.freeze(Object.fromEntries(
        Array.from(this.byLabel.entries(), ([label, value]) => [label, Object.freeze({ ...value })]),
      )),
    });
  }
}

/**
 * Creates the canonical hierarchy used by a MongoClient. Child budgets share
 * the parent ceiling while retaining independent diagnostics.
 */
export class RawMongoResourceBudgets {
  constructor(options = {}) {
    const total = positiveInteger(options.totalBytes ?? options.clientMemoryLimitBytes ?? 512 * 1024 * 1024, 'clientMemoryLimitBytes');
    this.client = options.client instanceof ResourceBudget
      ? options.client
      : new ResourceBudget({ name: options.name || 'rawmongo-client', limitBytes: total });
    this.children = new Map();
    this.defaultChildLimit = positiveInteger(options.defaultChildLimitBytes ?? Math.min(total, 128 * 1024 * 1024), 'defaultChildLimitBytes');
  }

  child(name, limitBytes = this.defaultChildLimit) {
    const key = String(name);
    let budget = this.children.get(key);
    if (!budget) {
      budget = this.client.child(key, Math.min(this.client.limit, positiveInteger(limitBytes, `${key}.limitBytes`)));
      this.children.set(key, budget);
    }
    return budget;
  }

  snapshot() {
    return Object.freeze({
      client: this.client.snapshot(),
      children: Object.freeze(Object.fromEntries(
        Array.from(this.children.entries(), ([name, budget]) => [name, budget.snapshot()]),
      )),
    });
  }

  close(options = {}) {
    for (const budget of this.children.values()) budget.close(options);
    this.client.close(options);
    return this.snapshot();
  }
}

export default ResourceBudget;
