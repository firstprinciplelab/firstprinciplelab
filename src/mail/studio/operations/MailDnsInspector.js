'use strict';

const dns = require('node:dns/promises');
const { generateKeyPair } = require('node:crypto');
const { promisify } = require('node:util');
const { atomicWrite, ensureInside } = require('../support');
const path = require('node:path');

const generateKeyPairAsync = promisify(generateKeyPair);

class MailDnsInspector {
  constructor(options = {}) { this.timeoutMs = Number(options.timeoutMs) || 3_000; this.root = path.resolve(options.root || process.cwd()); }

  async check(domain, options = {}) {
    const normalized = normalizeDomain(domain);
    const selector = options.selector || process.env.MAIL_DKIM_SELECTOR || 'rn1';
    const [mx, spf, dmarc, dkim] = await Promise.all([
      this.mx(normalized), this.spf(normalized), this.dmarc(normalized), this.dkim(normalized, selector),
    ]);
    return { ok: mx.ok && spf.ok && dmarc.ok, domain: normalized, mx, spf, dmarc, dkim, checkedAt: new Date().toISOString() };
  }

  async mx(domain) { return await this._run('mx', domain, () => dns.resolveMx(normalizeDomain(domain))); }
  async spf(domain) { return await this._txt('spf', normalizeDomain(domain), /^v=spf1\b/i); }
  async dmarc(domain) { return await this._txt('dmarc', `_dmarc.${normalizeDomain(domain)}`, /^v=DMARC1\b/i); }
  async dkim(domain, selector = 'rn1') { return await this._txt('dkim', `${selector}._domainkey.${normalizeDomain(domain)}`, /^v=DKIM1\b/i); }

  async makeDkim(options = {}) {
    const domain = normalizeDomain(options.domain || process.env.MAIL_DKIM_DOMAIN || process.env.MAILGUN_DOMAIN);
    const selector = String(options.selector || process.env.MAIL_DKIM_SELECTOR || 'rn1').replace(/[^A-Za-z0-9_-]/g, '');
    const modulusLength = Math.max(2048, Number(options.bits) || 2048);
    const { publicKey, privateKey } = await generateKeyPairAsync('rsa', {
      modulusLength,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const publicRecord = publicKey.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s+/g, '');
    const dnsName = `${selector}._domainkey.${domain}`;
    const record = `v=DKIM1; k=rsa; p=${publicRecord}`;

    // Private material is file-only by default. This avoids accidentally
    // printing a newly generated key through a Console JSON/plain formatter.
    // Callers must opt in explicitly with includePrivateKey=true to receive it.
    const requestedOutput = options.output
      || path.join('storage/app/private/mail/dkim', `${domain}.${selector}.private.pem`);
    const target = ensureInside(
      this.root,
      path.resolve(this.root, requestedOutput),
      'DKIM private key output',
    );
    await atomicWrite(target, privateKey, { mode: 0o600, directoryMode: 0o700 });

    const result = {
      ok: true,
      domain,
      selector,
      bits: modulusLength,
      dnsName,
      record,
      publicKey,
      publicKeyPem: publicKey,
      privateKeyPath: path.relative(this.root, target).split(path.sep).join('/'),
    };

    if (options.includePrivateKey === true) {
      result.privateKey = privateKey;
      result.privateKeyPem = privateKey;
    }

    return result;
  }

  async _txt(kind, name, pattern) {
    return await this._run(kind, name, async () => {
      const rows = await dns.resolveTxt(name);
      const records = rows.map((parts) => parts.join(''));
      return { records, matching: records.filter((record) => pattern.test(record)) };
    }, (value) => value.matching.length > 0);
  }

  async _run(kind, name, callback, predicate = (value) => Array.isArray(value) ? value.length > 0 : true) {
    try {
      const value = await timeout(callback(), this.timeoutMs);
      return { ok: predicate(value), kind, name, value };
    } catch (error) {
      return { ok: false, kind, name, error: error.code || error.message };
    }
  }
}

function normalizeDomain(value) { const domain = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, ''); if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) throw new TypeError(`Invalid mail domain: ${value}`); return domain; }
function timeout(promise, ms) { if (!ms) return promise; let timer; return Promise.race([Promise.resolve(promise).finally(() => clearTimeout(timer)), new Promise((_, reject) => { timer = setTimeout(() => { const error = new Error(`DNS lookup timed out after ${ms}ms.`); error.code = 'ETIMEOUT'; reject(error); }, ms); timer.unref?.(); })]); }

module.exports = MailDnsInspector;
module.exports.MailDnsInspector = MailDnsInspector;
