'use strict';

import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { verify } from '../verifier.js';
import { JWTError, InvalidTokenError } from '../utils/errors.js';
import { resolveProfileFromOptions } from '../compatibility/CompatibilityProfile.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

export function authenticate(options = {}) {
  const {
    secret,
    runtime,
    verifier,
    userProperty = 'user',
    authProperty = 'auth',
    credentialsRequired = true,
    headerName = 'authorization',
    cookieName,
    onError,
    verifyOptions: verifyOptionsInput,
    ...inlineVerifyOptions
  } = options;

  if (!secret && !runtime && typeof verifier !== 'function' && typeof verifyOptionsInput !== 'function' && !inlineVerifyOptions.keyResolver) {
    throw new Error('jwt.authenticate() requires options.secret, runtime, verifier, a dynamic secret, or keyResolver');
  }

  const compatibility = resolveProfileFromOptions(options);
  const invalidCredentials = options.invalidCredentials
    || (credentialsRequired ? 'reject' : compatibility.optionalInvalidCredentials)
    || 'reject';

  return async function jwtAuthMiddleware(req, res, next) {
    const credential = extractJwtCredential(req, {
      headerName,
      cookieName,
      conflict: options.credentialConflict || options.conflict || 'reject',
      maxHeaderBytes: options.maxHeaderBytes || 16 * 1024,
      maxTokenBytes: options.maxTokenBytes || compatibility.limits.maxTokenBytes,
    });

    if (!credential.present) {
      if (!credentialsRequired) return next();
      return handleError(new JWTError('Authorization token is required', { code: 'credentials_required', status: 401 }), req, res, next);
    }

    if (credential.error) {
      if (!credentialsRequired && invalidCredentials === 'ignore') return next();
      return handleError(credential.error, req, res, next);
    }

    try {
      await enforceCookieCsrf(req, credential, options);
      const dynamic = typeof verifyOptionsInput === 'function'
        ? await verifyOptionsInput(req, res, credential)
        : (verifyOptionsInput || {});
      const verifyOptions = { ...inlineVerifyOptions, ...dynamic, returnMetadata: true };
      const selectedSecret = dynamic?.secret ?? secret;
      delete verifyOptions.secret;
      const verifyOperation = typeof verifier === 'function'
        ? verifier
        : runtime && typeof runtime.verify === 'function'
          ? (value, keyValue, verifyConfig) => keyValue === undefined
            ? runtime.verify(value, verifyConfig)
            : runtime.verify(value, keyValue, verifyConfig)
          : verify;
      const result = await verifyOperation(credential.token, selectedSecret, verifyOptions);
      const metadata = result && result.payload !== undefined
        ? result
        : { header: undefined, payload: result, algorithm: undefined, kid: undefined, verifiedAt: undefined };
      req[userProperty] = metadata.payload;
      req[authProperty] = {
        ...metadata,
        source: credential.source,
        token: options.attachToken === true ? credential.token : undefined,
      };
      return next();
    } catch (error) {
      if (!credentialsRequired && invalidCredentials === 'ignore') return next();
      return handleError(error, req, res, next);
    }
  };

  function handleError(error, req, res, next) {
    if (typeof onError === 'function') return onError(error, req, res, next);
    return unauthorized(res, error, options);
  }
}

export function extractJwtCredential(req, options = {}) {
  const headers = req?.headers || {};
  const name = String(options.headerName || 'authorization').toLowerCase();
  const rawHeader = headers[name] ?? headers[options.headerName] ?? headers[name.toUpperCase()];
  const maxHeaderBytes = Number(options.maxHeaderBytes) || 16 * 1024;
  const maxTokenBytes = Number(options.maxTokenBytes) || 128 * 1024;

  let bearer = null;
  let headerPresent = rawHeader !== undefined && rawHeader !== null;
  let headerError = null;
  if (headerPresent) {
    const value = Array.isArray(rawHeader) ? rawHeader.join(',') : String(rawHeader);
    if (Buffer.byteLength(value, 'utf8') > maxHeaderBytes) headerError = new InvalidTokenError('Authorization header is too large', { status: 413 });
    else {
      const match = /^\s*Bearer\s+([^\s,]+)\s*$/i.exec(value);
      if (!match) headerError = new InvalidTokenError('Invalid Authorization format. Expected "Bearer <token>"');
      else bearer = match[1];
    }
  }

  let cookie = null;
  let cookiePresent = false;
  let cookieError = null;
  if (options.cookieName) {
    const rawCookie = headers.cookie;
    if (typeof rawCookie === 'string') {
      const parsed = parseCookies(rawCookie);
      if (Object.prototype.hasOwnProperty.call(parsed, options.cookieName)) {
        cookiePresent = true;
        try { cookie = decodeURIComponent(parsed[options.cookieName]); }
        catch (cause) { cookieError = new InvalidTokenError('JWT cookie is malformed', { cause }); }
      }
    }
  }

  if (bearer && cookie && bearer !== cookie) {
    const conflict = options.conflict || 'reject';
    if (conflict === 'header') cookie = null;
    else if (conflict === 'cookie') bearer = null;
    else return { present: true, token: null, source: 'conflict', error: new InvalidTokenError('Conflicting JWT credentials were presented') };
  }

  const token = bearer || cookie;
  const source = bearer ? 'header' : cookie ? 'cookie' : headerPresent ? 'header' : cookiePresent ? 'cookie' : null;
  const error = bearer ? null : cookie ? null : headerError || cookieError;
  if (token && Buffer.byteLength(token, 'utf8') > maxTokenBytes) {
    return { present: true, token: null, source, error: new InvalidTokenError('JWT credential is too large', { status: 413 }) };
  }
  return { present: headerPresent || cookiePresent, token, source, error };
}

export function parseCookies(cookieHeader) {
  const output = Object.create(null);
  for (const part of String(cookieHeader || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    output[key] = part.slice(index + 1).trim();
  }
  return output;
}

async function enforceCookieCsrf(req, credential, options) {
  if (credential.source !== 'cookie' || SAFE_METHODS.has(String(req?.method || 'GET').toUpperCase())) return;
  const compatibility = resolveProfileFromOptions(options);
  const required = options.csrfRequired === true || (compatibility.name === 'production' && options.csrfRequired !== false);
  if (!required && !options.csrf) return;
  if (typeof options.csrf === 'function') {
    const allowed = await options.csrf(req, credential);
    if (allowed !== true) throw new JWTError('CSRF validation failed', { code: 'csrf_failed', status: 403 });
    return;
  }
  const config = options.csrf && typeof options.csrf === 'object' ? options.csrf : {};
  const headerName = String(config.header || 'x-csrf-token').toLowerCase();
  const cookieName = config.cookie || `${options.cookieName}_csrf`;
  const cookies = parseCookies(req?.headers?.cookie || '');
  const expected = cookies[cookieName];
  const presented = req?.headers?.[headerName];
  if (!expected || !presented || !safeEqual(String(expected), String(presented))) {
    throw new JWTError('CSRF validation failed', { code: 'csrf_failed', status: 403 });
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function unauthorized(res, error, options = {}) {
  const status = Number.isInteger(error?.status) ? error.status : 401;
  const expose = options.exposeErrors === true || error?.expose === true;
  const body = {
    error: expose ? (error?.publicMessage || error?.message || 'Unauthorized') : 'Unauthorized',
    code: error?.code || 'unauthorized',
  };
  const raw = res?.raw || res;
  if (status === 401) {
    const code = body.code === 'credentials_required' ? 'invalid_request' : 'invalid_token';
    raw?.setHeader?.('www-authenticate', `Bearer error="${code}"`);
  }
  if (res && typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
  if (raw) {
    raw.statusCode = status;
    raw.setHeader?.('content-type', 'application/json; charset=utf-8');
    raw.end?.(JSON.stringify(body));
  }
}
