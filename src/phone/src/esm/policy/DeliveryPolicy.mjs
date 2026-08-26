
'use strict';

import { SuppressedRecipientError, PhoneValidationError, TenantQuotaExceededError } from '../errors/PhoneError.mjs';

export class MemorySuppressionStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000)); this.entries = new Map(); }
  async suppress(recipient, metadata = {}) {
    if (this.entries.size >= this.maxEntries && !this.entries.has(recipient)) this.entries.delete(this.entries.keys().next().value);
    this.entries.set(String(recipient), { recipient: String(recipient), reason: metadata.reason || 'suppressed', tenantId: metadata.tenantId || null, createdAt: new Date().toISOString(), ...metadata });
  }
  async release(recipient) { return this.entries.delete(String(recipient)); }
  async get(recipient) { return this.entries.get(String(recipient)) || null; }
  async has(recipient) { return this.entries.has(String(recipient)); }
  snapshot() { return { type: 'memory', entries: this.entries.size, maxEntries: this.maxEntries }; }
}

export class SuppressionManager {
  constructor(options = {}) { this.enabled = options.enabled === true; this.store = options.store || new MemorySuppressionStore(options); }
  suppress(recipient, metadata) { return this.store.suppress(recipient, metadata); }
  release(recipient) { return this.store.release(recipient); }
  get(recipient) { return this.enabled ? this.store.get(recipient) : null; }
  has(recipient) { return this.enabled ? this.store.has(recipient) : false; }
  snapshot() { return { enabled: this.enabled, store: this.store.snapshot?.() || null }; }
}

export class QuietHoursPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.startHour = Number(options.startHour ?? 21);
    this.endHour = Number(options.endHour ?? 8);
    this.timezoneOffsetMinutes = Number(options.timezoneOffsetMinutes || 0);
    this.action = options.action || 'reject';
  }
  evaluate(now = new Date(), context = {}) {
    if (!this.enabled) return { allowed: true };
    const offset = Number(context.timezoneOffsetMinutes ?? this.timezoneOffsetMinutes);
    const shifted = new Date(now.getTime() + offset * 60_000);
    const hour = shifted.getUTCHours() + shifted.getUTCMinutes() / 60;
    const quiet = this.startHour > this.endHour ? (hour >= this.startHour || hour < this.endHour) : (hour >= this.startHour && hour < this.endHour);
    if (!quiet) return { allowed: true };
    const target = new Date(shifted); target.setUTCMinutes(0, 0, 0);
    if (hour < this.endHour) target.setUTCHours(this.endHour);
    else { target.setUTCDate(target.getUTCDate() + 1); target.setUTCHours(this.endHour); }
    return { allowed: false, action: this.action, resumeAt: new Date(target.getTime() - offset * 60_000) };
  }
}

export class DestinationPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.allowPrefixes = (options.allowPrefixes || []).map(String);
    this.denyPrefixes = (options.denyPrefixes || []).map(String);
  }
  evaluate(recipient) {
    if (!this.enabled) return { allowed: true };
    const value = String(recipient);
    if (this.denyPrefixes.some((prefix) => value.startsWith(prefix))) return { allowed: false, reason: 'destination_denied' };
    if (this.allowPrefixes.length && !this.allowPrefixes.some((prefix) => value.startsWith(prefix))) return { allowed: false, reason: 'destination_not_allowed' };
    return { allowed: true };
  }
}

export class MemoryTenantQuotaStore {
  constructor(options = {}) { this.maxTenants = Math.max(1, Number(options.maxTenants || 100_000)); this.entries = new Map(); }
  async consume(tenantId, amount, limits) {
    const now = Date.now(); const key = String(tenantId); let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) entry = { tenantId: key, messages: 0, segments: 0, resetAt: now + limits.intervalMs };
    const nextMessages = entry.messages + Number(amount.messages || 0); const nextSegments = entry.segments + Number(amount.segments || 0);
    if (nextMessages > limits.maxMessages || nextSegments > limits.maxSegments) return { allowed: false, ...entry, requested: amount, limits };
    entry.messages = nextMessages; entry.segments = nextSegments;
    if (this.entries.size >= this.maxTenants && !this.entries.has(key)) this.entries.delete(this.entries.keys().next().value);
    this.entries.set(key, entry); return { allowed: true, ...entry, limits };
  }
  snapshot() { return { type: 'memory', tenants: this.entries.size, maxTenants: this.maxTenants }; }
}

export class TenantQuotaPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.maxMessages = Math.max(1, Number(options.maxMessages || 100_000));
    this.maxSegments = Math.max(1, Number(options.maxSegments || 1_000_000));
    this.intervalMs = Math.max(1000, Number(options.intervalMs || 24 * 60 * 60 * 1000));
    this.store = options.store || new MemoryTenantQuotaStore(options);
  }
  async consume(message) {
    if (!this.enabled || !message.tenantId) return { allowed: true, skipped: true };
    const result = await this.store.consume(message.tenantId, { messages: message.to.length, segments: message.segments * message.to.length }, { maxMessages: this.maxMessages, maxSegments: this.maxSegments, intervalMs: this.intervalMs });
    if (!result.allowed) throw new TenantQuotaExceededError(message.tenantId, { details: { resetAt: new Date(result.resetAt), messages: result.messages, segments: result.segments, limits: result.limits } });
    return result;
  }
  snapshot() { return { enabled: this.enabled, maxMessages: this.maxMessages, maxSegments: this.maxSegments, intervalMs: this.intervalMs, store: this.store.snapshot?.() || null }; }
}

export class DeliveryPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.suppressions = options.suppressions || new SuppressionManager(options.suppression || {});
    this.quietHours = options.quietHours instanceof QuietHoursPolicy ? options.quietHours : new QuietHoursPolicy(options.quietHours || {});
    this.destinations = options.destinations instanceof DestinationPolicy ? options.destinations : new DestinationPolicy(options.destinations || {});
    this.tenantQuota = options.tenantQuota instanceof TenantQuotaPolicy ? options.tenantQuota : new TenantQuotaPolicy(options.tenantQuota || {});
    this.consent = typeof options.consent === 'function' ? options.consent : null;
  }

  async evaluate(message, context = {}) {
    if (!this.enabled) return { allowed: true };
    for (const recipient of message.to) {
      const suppression = await this.suppressions.get(recipient);
      if (suppression) throw new SuppressedRecipientError(recipient, { details: { reason: suppression.reason } });
      const destination = this.destinations.evaluate(recipient);
      if (!destination.allowed) throw new PhoneValidationError('Phone destination is not permitted', { code: 'PHONE_DESTINATION_DENIED', details: destination });
      if (this.consent && await this.consent({ message, recipient, context }) !== true) throw new PhoneValidationError('Phone recipient has not granted consent', { code: 'PHONE_CONSENT_REQUIRED' });
    }
    await this.tenantQuota.consume(message);
    const quiet = this.quietHours.evaluate(context.now || new Date(), context);
    if (!quiet.allowed && quiet.action === 'reject') throw new PhoneValidationError('Phone delivery is blocked during quiet hours', { code: 'PHONE_QUIET_HOURS', details: { resumeAt: quiet.resumeAt } });
    return quiet.allowed ? { allowed: true } : { allowed: true, scheduleAt: quiet.resumeAt };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      suppressions: this.suppressions.snapshot(),
      quietHours: { enabled: this.quietHours.enabled, startHour: this.quietHours.startHour, endHour: this.quietHours.endHour },
      destinations: { enabled: this.destinations.enabled },
      tenantQuota: this.tenantQuota.snapshot(),
    };
  }
}

export default DeliveryPolicy;
