'use strict';

const dns = require('node:dns/promises');
const crypto = require('node:crypto');
const { normalizeRecipients } = require('./suppression_store');

const MARKETING_KINDS = new Set(['marketing', 'bulk', 'newsletter', 'campaign', 'promotion']);
const SECURITY_KINDS = new Set(['security', 'auth', 'password', 'mfa', '2fa']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function getHeaders(message) {
  if (!message.headers || typeof message.headers !== 'object') message.headers = Object.create(null);
  return message.headers;
}

function setHeader(message, name, value) {
  if (!value) return;
  const headers = getHeaders(message);
  headers[name] = String(value);
}

function getTenant(cfg = {}, message = {}) {
  return cfg.tenant || message.tenant || (message.metadata && message.metadata.tenant) || 'default';
}

function getKind(message = {}, cfg = {}) {
  const raw = cfg.kind || message.kind || message.category || message.type || (message.metadata && message.metadata.kind) || (Array.isArray(message.tags) && message.tags[0]) || 'transactional';
  return String(raw || 'transactional').toLowerCase();
}

function classifyMessage(message = {}, cfg = {}) {
  const kind = getKind(message, cfg);
  const priority = cfg.priority || message.priority || (SECURITY_KINDS.has(kind) ? 'critical' : MARKETING_KINDS.has(kind) ? 'low' : 'normal');
  const listId = cfg.listId || message.listId || (message.metadata && message.metadata.listId) || null;
  const campaignId = cfg.campaignId || message.campaignId || (message.metadata && message.metadata.campaignId) || null;
  const requiresUnsubscribe = cfg.requiresUnsubscribe === true || MARKETING_KINDS.has(kind) || !!listId || !!campaignId;
  const pii = cfg.pii === true || message.pii === true || true;

  return {
    kind,
    priority,
    tenant: getTenant(cfg, message),
    campaignId,
    listId,
    requiresUnsubscribe,
    pii,
  };
}

function createUnsubscribeToken({ secret, email, tenant, listId, campaignId }) {
  const body = [tenant || 'default', listId || '', campaignId || '', String(email || '').toLowerCase(), Date.now().toString(36)].join('|');
  if (!secret) return Buffer.from(body).toString('base64url');
  const sig = crypto.createHmac('sha256', String(secret)).update(body).digest('base64url');
  return Buffer.from(body).toString('base64url') + '.' + sig;
}

function appendQuery(base, params) {
  try {
    const u = new URL(base);
    for (const [k, v] of Object.entries(params || {})) if (v != null && v !== '') u.searchParams.set(k, String(v));
    return u.toString();
  } catch {
    const q = Object.entries(params || {})
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    return String(base || '') + (String(base || '').includes('?') ? '&' : '?') + q;
  }
}

class DeliverabilityError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'DeliverabilityError';
    this.code = details.code || 'MAIL_DELIVERABILITY_BLOCKED';
    this.status = details.status || 422;
    this.details = details;
    if (details.transient === true) this.transient = true;
  }
}

class DeliverabilityManager {
  constructor(options = {}) {
    this.options = options || {};
    this.suppression = options.suppression || null;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.unsubscribe = Object.assign({ oneClick: true, baseUrl: '', mailto: '', secret: '' }, options.unsubscribe || {});
    this.headers = Object.assign({ addClassification: true, feedbackId: true }, options.headers || {});
    this.dns = Object.assign({ enabled: false, timeoutMs: 1500, cacheTtlMs: 300000 }, options.dns || {});
    this._domainCache = new Map();
  }

  classify(message, cfg) {
    return classifyMessage(message, cfg);
  }

  async prepare(message = {}, cfg = {}) {
    const classification = this.classify(message, cfg);
    const warnings = [];
    const recipients = normalizeRecipients(message);

    if (recipients.length === 0) {
      throw new DeliverabilityError('Message has no valid recipients.', { code: 'MAIL_NO_RECIPIENTS' });
    }

    if (this.suppression && typeof this.suppression.check === 'function') {
      const check = await this.suppression.check(recipients, { message, cfg, classification });
      if (!check.ok) {
        throw new DeliverabilityError('Message recipient is suppressed.', {
          code: 'MAIL_RECIPIENT_SUPPRESSED',
          suppressed: check.suppressed.map((x) => ({ email: x.email, reason: x.reason, ts: x.ts })),
        });
      }
    }

    if (classification.requiresUnsubscribe) {
      this.applyUnsubscribeHeaders(message, classification, recipients, cfg);
    }

    this.applyClassificationHeaders(message, classification);

    if (this.dns.enabled === true) {
      const domains = Array.from(new Set(recipients.map((email) => email.split('@')[1]).filter(Boolean)));
      for (const domain of domains) {
        const res = await this.checkDomain(domain).catch((err) => ({ ok: false, error: err.message }));
        if (!res.ok) warnings.push({ code: 'MAIL_DOMAIN_DNS_WARNING', domain, result: res });
      }
    }

    await this.events?.dispatch?.('mail:deliverability:prepared', { classification, recipients: recipients.length, warnings });

    return { message, classification, recipients, warnings };
  }

  applyClassificationHeaders(message, classification) {
    if (this.headers.addClassification !== false) {
      setHeader(message, 'X-RawNode-Mail-Kind', classification.kind);
      setHeader(message, 'X-RawNode-Mail-Priority', classification.priority);
      setHeader(message, 'X-RawNode-Tenant', classification.tenant);
    }

    if (this.headers.feedbackId !== false) {
      const parts = [classification.campaignId || classification.kind, classification.listId || 'default', classification.tenant, 'rawnode'].map((x) => String(x || 'na').replace(/[^A-Za-z0-9_-]/g, '_'));
      setHeader(message, 'Feedback-ID', parts.join(':'));
    }
  }

  applyUnsubscribeHeaders(message, classification, recipients, cfg = {}) {
    const explicit = cfg.unsubscribe || message.unsubscribe || {};
    if (explicit === false) return;

    const first = recipients[0] || '';
    const token = explicit.token || createUnsubscribeToken({
      secret: explicit.secret || this.unsubscribe.secret || process.env.MAIL_UNSUBSCRIBE_SECRET || process.env.APP_KEY || '',
      email: first,
      tenant: classification.tenant,
      listId: classification.listId,
      campaignId: classification.campaignId,
    });

    const baseUrl = explicit.url || explicit.baseUrl || this.unsubscribe.baseUrl || process.env.MAIL_UNSUBSCRIBE_URL || '';
    const mailto = explicit.mailto || this.unsubscribe.mailto || process.env.MAIL_UNSUBSCRIBE_MAILTO || '';
    const headers = [];

    if (mailto) headers.push(`<mailto:${String(mailto).replace(/^mailto:/i, '')}>`);
    if (baseUrl) {
      headers.push(`<${appendQuery(baseUrl, {
        token,
        tenant: classification.tenant,
        list: classification.listId,
        campaign: classification.campaignId,
      })}>`);
    }

    if (headers.length === 0) {
      throw new DeliverabilityError('Marketing/bulk mail requires List-Unsubscribe configuration.', {
        code: 'MAIL_UNSUBSCRIBE_REQUIRED',
        classification,
      });
    }

    setHeader(message, 'List-Unsubscribe', headers.join(', '));

    const oneClick = explicit.oneClick == null ? this.unsubscribe.oneClick : explicit.oneClick;
    if (oneClick !== false && baseUrl) {
      setHeader(message, 'List-Unsubscribe-Post', 'List-Unsubscribe=One-Click');
    }

    if (classification.listId) {
      const domain = (explicit.listDomain || this.unsubscribe.listDomain || process.env.MAIL_LIST_DOMAIN || '').replace(/^@/, '');
      if (domain) setHeader(message, 'List-ID', `<${String(classification.listId).replace(/[^A-Za-z0-9_.-]/g, '-')}.${domain}>`);
    }
  }

  async checkDomain(domain) {
    const d = String(domain || '').toLowerCase();
    if (!d) return { ok: false, reason: 'empty-domain' };
    const now = Date.now();
    const cached = this._domainCache.get(d);
    if (cached && cached.expiresAt > now) return cached.value;

    const run = async () => {
      const [spf, dmarc] = await Promise.all([
        resolveTxtContains(d, /^v=spf1\b/i),
        resolveTxtContains(`_dmarc.${d}`, /^v=DMARC1\b/i),
      ]);
      return {
        ok: spf.ok && dmarc.ok,
        domain: d,
        spf,
        dmarc,
      };
    };

    const result = await withTimeout(run(), this.dns.timeoutMs, { ok: false, domain: d, reason: 'timeout' });
    this._domainCache.set(d, { expiresAt: now + (this.dns.cacheTtlMs | 0 || 300000), value: result });
    return result;
  }
}

async function resolveTxtContains(name, pattern) {
  try {
    const rows = await dns.resolveTxt(name);
    const records = rows.map((parts) => parts.join(''));
    const found = records.find((row) => pattern.test(row));
    return { ok: !!found, name, record: found || null };
  } catch (err) {
    return { ok: false, name, error: err.code || err.message };
  }
}

function withTimeout(promise, ms, fallback) {
  if (!ms || ms <= 0) return promise;
  let timer = null;
  return Promise.race([
    promise.finally(() => timer && clearTimeout(timer)),
    new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms); if (timer.unref) timer.unref(); }),
  ]);
}

module.exports = {
  MARKETING_KINDS,
  SECURITY_KINDS,
  DeliverabilityError,
  DeliverabilityManager,
  classifyMessage,
};
