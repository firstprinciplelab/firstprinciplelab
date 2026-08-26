'use strict';

const { SecretRedactor, looksSecretKey, isPlainObject } = require('./redaction');

const DEFAULT_PLACEHOLDERS = new Set([
  '',
  'changeme',
  'change-me',
  'change_me',
  'example',
  'example.com',
  'rawnode-dev-secret',
  '<set in env>',
  'set-me',
  'todo',
]);

function envName() {
  return process.env.APP_ENV || process.env.NODE_ENV || 'development';
}

function isProduction() {
  const e = envName().toLowerCase();
  return e === 'production' || e === 'prod';
}

function pathOf(parts) {
  return parts.map(String).join('.');
}

function isPlaceholder(value) {
  const s = String(value == null ? '' : value).trim().toLowerCase();
  return DEFAULT_PLACEHOLDERS.has(s) || /^<.+>$/.test(s);
}

function looksLikeHardcodedSecret(path, value) {
  if (!looksSecretKey(path[path.length - 1])) return false;
  const s = String(value == null ? '' : value).trim();
  if (!s || isPlaceholder(s)) return false;
  if (s.startsWith('process.env.')) return false;
  if (/\$\{?[A-Z0-9_]+\}?/.test(s)) return false;
  return s.length >= 12;
}

function walk(obj, visit, path = [], seen = new WeakSet()) {
  if (obj == null || typeof obj !== 'object') return;
  if (seen.has(obj)) return;
  seen.add(obj);

  if (Array.isArray(obj)) {
    obj.forEach((entry, i) => walk(entry, visit, path.concat(i), seen));
    return;
  }

  for (const key of Object.keys(obj)) {
    const value = obj[key];
    const p = path.concat(key);
    visit(p, value);
    if (value && typeof value === 'object') walk(value, visit, p, seen);
  }
}

function validateMailConfig(config = {}, options = {}) {
  const errors = [];
  const warnings = [];
  const redactor = new SecretRedactor(options.redaction || {});
  const cfg = config || {};
  const prod = options.production == null ? isProduction() : options.production === true;

  if (!isPlainObject(cfg) && typeof cfg !== 'object') {
    errors.push({ code: 'MAIL_CONFIG_INVALID', path: '', message: 'Mail config must be an object.' });
    return { ok: false, errors, warnings, safeConfig: {} };
  }

  walk(cfg, (path, value) => {
    if (typeof value !== 'string') return;
    if (looksLikeHardcodedSecret(path, value)) {
      const code = prod ? 'MAIL_SECRET_HARDCODED' : 'MAIL_SECRET_LITERAL';
      const entry = {
        code,
        path: pathOf(path),
        message: `Secret-like value is configured directly at ${pathOf(path)}. Read it from environment or a secret provider instead.`,
      };
      if (prod) errors.push(entry);
      else warnings.push(entry);
    }
  });

  const dkim = cfg.dkim || {};
  if (prod && dkim.privateKeyPem && String(dkim.privateKeyPem).includes('BEGIN')) {
    warnings.push({
      code: 'MAIL_DKIM_KEY_INLINE',
      path: 'dkim.privateKeyPem',
      message: 'Inline DKIM keys work, but production should prefer an async secret/key resolver to avoid committed keys and sync disk reads.',
    });
  }

  const webhooks = cfg.webhooks || {};
  for (const provider of Object.keys(webhooks)) {
    const wh = webhooks[provider] || {};
    if (prod && provider === 'mailgun' && !wh.signingKey) {
      errors.push({ code: 'MAIL_WEBHOOK_KEY_MISSING', path: `webhooks.${provider}.signingKey`, message: 'Mailgun webhook signing key is required in production.' });
    }
    if (prod && provider === 'sendgrid' && !wh.publicKey) {
      warnings.push({ code: 'MAIL_WEBHOOK_KEY_MISSING', path: `webhooks.${provider}.publicKey`, message: 'SendGrid signed webhook public key is not configured.' });
    }
  }

  if (cfg.events && cfg.events.fs && cfg.events.fs.enabled && !cfg.events.fs.dir) {
    warnings.push({ code: 'MAIL_EVENT_LOG_DIR_MISSING', path: 'events.fs.dir', message: 'FS event logging is enabled without an explicit directory.' });
  }

  if (cfg.queue && cfg.queue.store && cfg.queue.store.type === 'memory' && prod) {
    warnings.push({ code: 'MAIL_QUEUE_MEMORY_IN_PROD', path: 'queue.store.type', message: 'Production queue should use fs, redis, or rawmongo durability; memory queues lose jobs on restart.' });
  }

  const secrets = redactor.findSecrets(cfg);
  for (const hit of secrets) {
    if (!warnings.some((w) => w.path === hit.path)) {
      warnings.push({ code: 'MAIL_CONFIG_SECRET_FIELD', path: hit.path, message: `Secret-like config path detected at ${hit.path}.` });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    safeConfig: redactor.redact(cfg),
  };
}

module.exports = {
  validateMailConfig,
  isProduction,
  isPlaceholder,
};
