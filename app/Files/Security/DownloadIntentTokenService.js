'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256 } from '../Support/canonical.js';
import { FileTokenError } from '../Errors/FileErrors.js';

function encode(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
function decode(value) { return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); }

export class DownloadIntentTokenService {
  constructor(secret, options = {}) {
    this.secret = String(secret || '');
    this.ttlMs = Math.max(10_000, Number(options.ttlMs || 5 * 60 * 1000));
    if (this.secret.length < 16) throw new FileTokenError('A download-token secret is required.');
  }

  issue(context = {}) {
    const now = Date.now();
    const payload = {
      intentId: String(context.intentId || ''),
      assetId: String(context.assetId || ''),
      versionId: String(context.versionId || ''),
      actorId: String(context.actorId || ''),
      organizationId: String(context.organizationId || ''),
      sessionId: String(context.sessionId || ''),
      nonce: randomBytes(18).toString('base64url'),
      iat: now,
      exp: now + this.ttlMs,
    };
    const body = encode(payload);
    const signature = createHmac('sha256', this.secret).update(body).digest('base64url');
    const token = `${body}.${signature}`;
    return Object.freeze({ token, digest: sha256(token), expiresAt: new Date(payload.exp).toISOString() });
  }

  verify(token, expected = {}) {
    const [body, signature] = String(token || '').split('.');
    if (!body || !signature) throw new FileTokenError();
    const actual = createHmac('sha256', this.secret).update(body).digest('base64url');
    const left = Buffer.from(signature);
    const right = Buffer.from(actual);
    if (left.length !== right.length || !timingSafeEqual(left, right)) throw new FileTokenError();
    const payload = decode(body);
    if (payload.exp <= Date.now()) throw new FileTokenError('The download token expired.');
    for (const key of ['intentId', 'assetId', 'versionId', 'actorId', 'organizationId', 'sessionId']) {
      if (expected[key] != null && String(payload[key]) !== String(expected[key])) {
        throw new FileTokenError('The download token does not match this request.');
      }
    }
    return Object.freeze({ ...payload, digest: sha256(token) });
  }
}

export default DownloadIntentTokenService;
