'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { FileValidationError } from '../Errors/FileErrors.js';

function encode(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
function decode(value) { return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); }

export class FileCsrf {
  constructor(secret, options = {}) {
    this.secret = String(secret || '');
    this.ttlMs = Math.max(10_000, Number(options.ttlMs || 30 * 60 * 1000));
    if (this.secret.length < 16) throw new FileValidationError('A file CSRF secret is required.');
  }

  issue(context = {}) {
    const now = Date.now();
    const payload = {
      purpose: String(context.purpose || ''),
      actorId: String(context.actorId || ''),
      sessionId: String(context.sessionId || ''),
      organizationId: String(context.organizationId || ''),
      resourceId: String(context.resourceId || ''),
      version: Number(context.version || 0),
      iat: now,
      exp: now + this.ttlMs,
    };
    const body = encode(payload);
    const signature = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${signature}`;
  }

  verify(token, expected = {}) {
    const [body, signature] = String(token || '').split('.');
    if (!body || !signature) throw new FileValidationError('Invalid file CSRF proof.');
    const actual = createHmac('sha256', this.secret).update(body).digest('base64url');
    const left = Buffer.from(signature);
    const right = Buffer.from(actual);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new FileValidationError('Invalid file CSRF proof.');
    }
    const payload = decode(body);
    if (payload.exp <= Date.now()) throw new FileValidationError('Expired file CSRF proof.');
    for (const key of ['purpose', 'actorId', 'sessionId', 'organizationId', 'resourceId']) {
      if (expected[key] != null && String(payload[key]) !== String(expected[key])) {
        throw new FileValidationError('File CSRF proof does not match this operation.');
      }
    }
    if (expected.version != null && Number(payload.version) !== Number(expected.version)) {
      throw new FileValidationError('File CSRF proof is stale.');
    }
    return Object.freeze(payload);
  }
}

export default FileCsrf;
