'use strict';

import { Buffer } from 'node:buffer';
import { InvalidClaimError, TokenExpiredError, NotBeforeError } from '../utils/errors.js';
import { parseTimespan, secondsNow } from '../utils/timespan.js';
import { resolveProfileFromOptions } from '../compatibility/CompatibilityProfile.js';
import { assertConfirmationBinding } from '../oauth/confirmation.js';

function asArray(value) { return Array.isArray(value) ? value : [value]; }

function numericDate(payload, name, options, profile) {
  const value = payload[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(Math.trunc(value))) {
    throw new InvalidClaimError(`Invalid "${name}" claim type`);
  }
  if (profile.strictClaimTypes && !Number.isInteger(value)) throw new InvalidClaimError(`"${name}" must be an integer NumericDate`);
  return value;
}

function assertStringClaim(payload, name, options = {}) {
  if (payload[name] === undefined) return;
  if (typeof payload[name] !== 'string' || (options.nonEmpty !== false && payload[name].length === 0)) {
    throw new InvalidClaimError(`Invalid "${name}" claim type`);
  }
  if (Number.isFinite(options.maxBytes) && Buffer.byteLength(payload[name], 'utf8') > options.maxBytes) {
    throw new InvalidClaimError(`"${name}" exceeds ${options.maxBytes} bytes`);
  }
}

function validateAudience(payload, expected, profile) {
  if (payload.aud === undefined) throw new InvalidClaimError('Token is missing the "aud" claim');
  const tokenValues = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (profile.strictClaimTypes && tokenValues.some((entry) => typeof entry !== 'string' || !entry)) {
    throw new InvalidClaimError('Invalid "aud" claim type');
  }
  const expectedValues = asArray(expected);
  const matched = expectedValues.some((wanted) => tokenValues.some((actual) => matchExpected(actual, wanted)));
  if (!matched) throw new InvalidClaimError(`Audience mismatch. Expected ${expectedValues.map(String).join(' or ')}`);
}

function matchExpected(actual, expected) {
  if (expected instanceof RegExp) return typeof actual === 'string' && expected.test(actual);
  if (typeof expected === 'function') return expected(actual) === true;
  return actual === expected;
}

export async function validateClaims(payload, options = {}, context = {}) {
  const profile = resolveProfileFromOptions(options);
  const now = secondsNow(options.clockTimestamp ?? context.clockTimestamp);
  const tolerance = Number.isFinite(options.clockTolerance) ? Math.max(0, options.clockTolerance) : 0;

  const required = new Set([...(options.requiredClaims || []), ...(context.requiredClaims || [])]);
  for (const claim of required) {
    if (payload[claim] === undefined || (options.requireNonEmptyClaims && payload[claim] === '')) {
      throw new InvalidClaimError(`Missing required claim: ${claim}`);
    }
  }
  for (const claim of options.forbiddenClaims || []) {
    if (payload[claim] !== undefined) throw new InvalidClaimError(`Forbidden claim is present: ${claim}`);
  }

  const nbf = numericDate(payload, 'nbf', options, profile);
  const exp = numericDate(payload, 'exp', options, profile);
  const iat = numericDate(payload, 'iat', options, profile);
  const authTime = numericDate(payload, 'auth_time', options, profile);

  if (!options.ignoreNotBefore && nbf !== undefined && nbf > now + tolerance) {
    throw new NotBeforeError('Token not yet active', new Date(nbf * 1000));
  }

  if (!options.ignoreExpiration && exp !== undefined) {
    const expired = profile.strictExpirationBoundary ? now - tolerance >= exp : now - tolerance > exp;
    if (expired) throw new TokenExpiredError('Token expired', new Date(exp * 1000));
  }

  if (iat !== undefined) {
    const allowedFuture = options.maxIssuedAtFuture === undefined ? tolerance : parseTimespan(options.maxIssuedAtFuture, { name: 'maxIssuedAtFuture' }) + tolerance;
    if ((profile.strictClaimTypes || options.rejectFutureIssuedAt) && iat > now + allowedFuture) {
      throw new InvalidClaimError('Token "iat" is in the future');
    }
  }

  if (options.maxAge !== undefined) {
    if (iat === undefined) throw new InvalidClaimError('maxAge requires a numeric "iat" claim');
    const maxAge = parseTimespan(options.maxAge, { name: 'maxAge' });
    if (now - iat > maxAge + tolerance) {
      throw new TokenExpiredError('Token is too old', new Date((iat + maxAge) * 1000));
    }
  }

  if (options.maxLifetime !== undefined) {
    if (iat === undefined || exp === undefined) throw new InvalidClaimError('maxLifetime requires numeric "iat" and "exp" claims');
    const maxLifetime = parseTimespan(options.maxLifetime, { name: 'maxLifetime' });
    if (exp - iat > maxLifetime) throw new InvalidClaimError(`Token lifetime exceeds ${maxLifetime} seconds`);
    if (exp < iat) throw new InvalidClaimError('Token "exp" must be after "iat"');
  }

  if (options.maxFutureExpiration !== undefined && exp !== undefined) {
    const maximum = parseTimespan(options.maxFutureExpiration, { name: 'maxFutureExpiration' });
    if (exp > now + maximum + tolerance) throw new InvalidClaimError('Token expiration is too far in the future');
  }

  if (options.maxAuthAge !== undefined) {
    if (authTime === undefined) throw new InvalidClaimError('maxAuthAge requires a numeric "auth_time" claim');
    const maximum = parseTimespan(options.maxAuthAge, { name: 'maxAuthAge' });
    if (now - authTime > maximum + tolerance) throw new InvalidClaimError('Authentication is too old');
  }

  if (options.audience !== undefined) validateAudience(payload, options.audience, profile);
  else if (profile.strictClaimTypes && payload.aud !== undefined) validateAudience(payload, payload.aud, profile);

  if (options.issuer !== undefined) {
    const expected = asArray(options.issuer);
    if (!expected.some((entry) => matchExpected(payload.iss, entry))) {
      throw new InvalidClaimError(`Issuer mismatch. Expected ${expected.map(String).join(' or ')}`);
    }
  }
  if (options.subject !== undefined && !matchExpected(payload.sub, options.subject)) {
    throw new InvalidClaimError(`Subject mismatch. Expected ${String(options.subject)}`);
  }
  if (options.jwtid !== undefined && !matchExpected(payload.jti, options.jwtid)) {
    throw new InvalidClaimError(`JWT ID mismatch. Expected ${String(options.jwtid)}`);
  }
  if (options.nonce !== undefined && !matchExpected(payload.nonce, options.nonce)) throw new InvalidClaimError('Nonce mismatch');
  if (options.authorizedParty !== undefined && !matchExpected(payload.azp, options.authorizedParty)) throw new InvalidClaimError('Authorized party mismatch');
  if (options.clientId !== undefined && !matchExpected(payload.client_id, options.clientId)) throw new InvalidClaimError('Client ID mismatch');
  if (options.sessionId !== undefined && !matchExpected(payload.sid, options.sessionId)) throw new InvalidClaimError('Session ID mismatch');

  const stringClaims = ['iss', 'sub', 'jti', 'nonce', 'azp', 'client_id', 'sid'];
  if (profile.strictClaimTypes) for (const name of stringClaims) assertStringClaim(payload, name, { maxBytes: options.maxClaimStringBytes || 8192 });
  if (options.requireJti && (typeof payload.jti !== 'string' || !payload.jti)) throw new InvalidClaimError('A non-empty "jti" claim is required');

  if (options.requireAzpForMultipleAudiences && Array.isArray(payload.aud) && payload.aud.length > 1) {
    if (typeof payload.azp !== 'string' || !payload.azp) throw new InvalidClaimError('"azp" is required when "aud" has multiple values');
  }

  if (options.confirmation || options.confirmationJkt || options.confirmationX5tS256 || options.requireConfirmation) {
    assertConfirmationBinding(payload, {
      ...(options.confirmation || {}),
      ...(options.confirmationJkt ? { jkt: options.confirmationJkt } : {}),
      ...(options.confirmationX5tS256 ? { x5tS256: options.confirmationX5tS256 } : {}),
      required: options.requireConfirmation === true,
    }, {
      required: options.requireConfirmation === true,
      requireSingleMethod: options.requireSingleConfirmationMethod === true,
    });
  }

  validateClaimSchema(payload, options.claimSchema || options.schema);

  const validators = options.claimValidators || options.validators;
  if (validators && typeof validators === 'object') {
    for (const [claim, validator] of Object.entries(validators)) {
      if (typeof validator !== 'function') continue;
      const result = await validator(payload[claim], payload, context);
      if (result === false) throw new InvalidClaimError(`Custom validation failed for claim: ${claim}`);
      if (typeof result === 'string') throw new InvalidClaimError(result);
    }
  }
  if (typeof options.validateClaims === 'function') {
    const result = await options.validateClaims(payload, context);
    if (result === false) throw new InvalidClaimError('Custom claim validation failed');
    if (typeof result === 'string') throw new InvalidClaimError(result);
  }
  return payload;
}

export function validateClaimSchema(payload, schema) {
  if (!schema || typeof schema !== 'object') return;
  for (const [name, ruleInput] of Object.entries(schema)) {
    const rule = typeof ruleInput === 'string' ? { type: ruleInput } : ruleInput || {};
    const value = payload[name];
    if (rule.required && value === undefined) throw new InvalidClaimError(`Missing required claim: ${name}`);
    if (value === undefined) continue;
    if (rule.type) {
      const valid = rule.type === 'array' ? Array.isArray(value)
        : rule.type === 'integer' ? Number.isSafeInteger(value)
          : rule.type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
            : typeof value === rule.type;
      if (!valid) throw new InvalidClaimError(`Claim "${name}" must be ${rule.type}`);
    }
    if (Array.isArray(rule.enum) && !rule.enum.includes(value)) throw new InvalidClaimError(`Claim "${name}" is not an allowed value`);
    if (Number.isFinite(rule.min) && value < rule.min) throw new InvalidClaimError(`Claim "${name}" is below its minimum`);
    if (Number.isFinite(rule.max) && value > rule.max) throw new InvalidClaimError(`Claim "${name}" exceeds its maximum`);
    if (rule.pattern instanceof RegExp && (typeof value !== 'string' || !rule.pattern.test(value))) throw new InvalidClaimError(`Claim "${name}" has an invalid format`);
    if (typeof rule.validate === 'function' && rule.validate(value, payload) !== true) throw new InvalidClaimError(`Claim "${name}" failed validation`);
  }
}
