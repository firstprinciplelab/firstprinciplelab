'use strict';

class DeliveryStatusTracker {
  constructor(opts = {}) {
    this.ttlMs = Number.isFinite(opts.ttlMs) ? opts.ttlMs : 7 * 24 * 60 * 60 * 1000; // 7 days
    this.maxHistory = Number.isFinite(opts.maxHistory) ? opts.maxHistory : 20;
    this.map = new Map(); // messageId (angle brackets removed) -> status
  }

  static _normalizeId(id) {
    return String(id || '').replace(/[<>]/g, '');
  }

  static _normalizeTs(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n)) return Date.now();
    // treat numbers <= 1e12 as seconds, else milliseconds
    return n <= 1e12 ? n * 1000 : n;
  }

  static _normalizeEmail(email) {
    if (!email) return '';
    return String(email).trim().toLowerCase();
  }

  _deriveState(prev, type) {
    switch (type) {
      case 'sent':        return prev && prev.startsWith('bounce') ? prev : 'sent';
      case 'delivered':   return 'delivered';
      case 'opened':
      case 'clicked':
      case 'processed':   return prev || 'processed';
      case 'deferred':    return 'deferred';
      case 'dropped':     return 'dropped';
      case 'bounced':     return 'bounced';
      case 'complained':  return 'complained';
      case 'spamreport':  return 'spamreport';
      case 'unsubscribed':return 'unsubscribed';
      default:            return prev || 'unknown';
    }
  }

  _ensure(messageId) {
    const norm = DeliveryStatusTracker._normalizeId(messageId);
    let s = this.map.get(norm);
    if (!s) {
      s = {
        id: norm,
        state: 'unknown',
        lastEvent: null,
        lastTs: 0,
        provider: undefined,
        recipient: undefined, // kept for backward compatibility (single recipient convenience)
        recipients: [],       // NEW: unique list of all recipients seen
        perRecipient: Object.create(null), // email -> { email, state, lastEvent, lastTs, smtp?, history[] }
        smtp: undefined,
        tags: undefined,
        history: []
      };
      this.map.set(norm, s);
    }
    return s;
  }

  _ensureRecipientState(s, email) {
    const e = DeliveryStatusTracker._normalizeEmail(email);
    if (!e) return null;
    let r = s.perRecipient[e];
    if (!r) {
      r = { email: e, state: 'unknown', lastEvent: null, lastTs: 0, smtp: undefined, history: [] };
      s.perRecipient[e] = r;
      if (!s.recipients.includes(e)) s.recipients.push(e);
    }
    return r;
  }

  _record(ev) {
    const id = ev && (ev.messageId || ev.id);
    if (!id) return null;

    const s = this._ensure(id);
    const tsMs = DeliveryStatusTracker._normalizeTs(ev.ts || ev.timestamp || Date.now());
    const type = ev.type || 'unknown';

    // --- update overall message status ---
    s.state = this._deriveState(s.state, type);
    s.lastEvent = type;
    s.lastTs = tsMs;
    if (ev.provider) s.provider = ev.provider;
    if (ev.smtp) s.smtp = ev.smtp;
    if (ev.tags) s.tags = ev.tags;

    s.history.push({ type, ts: tsMs, provider: s.provider, raw: ev.raw || ev });
    if (s.history.length > this.maxHistory) s.history.shift();

    // --- update per-recipient if present ---
    const rec = ev.recipient ? DeliveryStatusTracker._normalizeEmail(ev.recipient) : '';
    if (rec) {
      const rs = this._ensureRecipientState(s, rec);
      if (rs) {
        rs.state = this._deriveState(rs.state, type);
        rs.lastEvent = type;
        rs.lastTs = tsMs;
        if (ev.smtp) rs.smtp = ev.smtp;
        rs.history.push({ type, ts: tsMs, raw: ev.raw || ev });
        if (rs.history.length > this.maxHistory) rs.history.shift();

        // Back-compat single recipient convenience:
        // if only one recipient, mirror into s.recipient
        if (s.recipients.length === 1) s.recipient = rec;
      }
    }

    return s;
  }

  // Record "sent" from Mailer 'sent' event metadata
  recordSent(messageId, meta) {
    const now = Date.now();
    const base = {
      type: 'sent',
      messageId,
      ts: now,
      provider: meta && meta.driver,
      raw: meta || {}
    };
    const s = this._record(base);

    // Initialize per-recipient states if the 'sent' meta included "to"
    if (meta && Array.isArray(meta.to) && meta.to.length > 0) {
      for (const addr of meta.to) {
        const e = DeliveryStatusTracker._normalizeEmail(addr);
        if (!e) continue;
        const rs = this._ensureRecipientState(s, e);
        if (rs) {
          rs.state = this._deriveState(rs.state, 'sent');
          rs.lastEvent = 'sent';
          rs.lastTs = now;
          rs.history.push({ type: 'sent', ts: now, raw: meta });
          if (rs.history.length > this.maxHistory) rs.history.shift();
        }
      }
      // Back-compat single-recipient mirror
      if (s.recipients.length === 1) s.recipient = s.recipients[0];
    }

    return s;
  }

  // Record a normalized webhook event (already verified)
  recordWebhookEvent(ev) {
    // ev: { provider, type, ts, recipient, messageId, ... }
    return this._record(ev);
  }

  // ----- Public getters -----
  get(messageId) {
    return this.map.get(DeliveryStatusTracker._normalizeId(messageId)) || null;
  }

  getAll() {
    return Array.from(this.map.values()).sort((a, b) => b.lastTs - a.lastTs);
  }

  getRecipient(messageId, email) {
    const s = this.get(messageId);
    if (!s) return null;
    const e = DeliveryStatusTracker._normalizeEmail(email);
    return s.perRecipient[e] || null;
  }

  getAllRecipients(messageId) {
    const s = this.get(messageId);
    if (!s) return [];
    // Return a stable array snapshot
    return s.recipients.map(e => s.perRecipient[e]).filter(Boolean).sort((a, b) => b.lastTs - a.lastTs);
  }

  // ----- Maintenance -----
  prune() {
    const now = Date.now();
    let removed = 0;
    for (const [id, s] of this.map.entries()) {
      if (this.ttlMs > 0 && (now - s.lastTs) > this.ttlMs) {
        this.map.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  clear() { this.map.clear(); }
}

module.exports = { DeliveryStatusTracker };


