'use strict';

import { createHash, X509Certificate } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { InvalidClaimError } from '../utils/errors.js';

function normalize(value) {
  if (value == null) return undefined;
  return String(value).replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function certificateThumbprint(certificate) {
  const cert = certificate instanceof X509Certificate ? certificate : new X509Certificate(certificate);
  return createHash('sha256').update(cert.raw).digest('base64url');
}

export function confirmationClaim(input = {}) {
  const claim = Object.create(null);
  if (input.jkt) claim.jkt = normalize(input.jkt);
  if (input.x5tS256 || input['x5t#S256']) claim['x5t#S256'] = normalize(input.x5tS256 || input['x5t#S256']);
  if (!Object.keys(claim).length) throw new InvalidClaimError('At least one confirmation key binding is required');
  return claim;
}

export function assertConfirmationBinding(payload, expected = {}, options = {}) {
  const required = options.required === true || expected.required === true;
  const cnf = payload?.cnf;
  if (cnf === undefined) {
    if (required || expected.jkt || expected.x5tS256 || expected['x5t#S256']) throw new InvalidClaimError('Token is missing the "cnf" confirmation claim');
    return false;
  }
  if (!cnf || typeof cnf !== 'object' || Array.isArray(cnf)) throw new InvalidClaimError('Token "cnf" claim must be an object');
  const jkt = normalize(expected.jkt);
  const x5t = normalize(expected.x5tS256 || expected['x5t#S256']);
  if (jkt && normalize(cnf.jkt) !== jkt) throw new InvalidClaimError('Token confirmation key thumbprint mismatch');
  if (x5t && normalize(cnf['x5t#S256']) !== x5t) throw new InvalidClaimError('Token certificate thumbprint mismatch');
  if (options.requireSingleMethod === true) {
    const supported = ['jkt', 'x5t#S256'].filter((name) => cnf[name] !== undefined);
    if (supported.length !== 1) throw new InvalidClaimError('Token must contain exactly one supported confirmation method');
  }
  return true;
}

export function accessTokenHash(token) {
  return createHash('sha256').update(Buffer.from(String(token), 'utf8')).digest('base64url');
}

export default Object.freeze({ confirmationClaim, assertConfirmationBinding, certificateThumbprint, accessTokenHash });
