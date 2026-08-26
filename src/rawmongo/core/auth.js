'use strict';

import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { Deadline } from './deadline.js';
import {
  RawMongoAuthenticationError,
  RawMongoConfigurationError,
} from '../errors.js';

const DEFAULT_LIMITS = Object.freeze({
  maxPayloadBytes: 64 * 1024,
  maxSaltBytes: 1024,
  minIterations: 4096,
  maxIterations: 10_000_000,
});

function escapeUsername(value) {
  return String(value).replace(/=/g, '=3D').replace(/,/g, '=2C');
}

function zeroize(...values) {
  for (const value of values) if (Buffer.isBuffer(value)) value.fill(0);
}

function normalizeMechanism(value) {
  return String(value || 'SCRAM-SHA-256').trim().toUpperCase();
}

/** Shared bounded SCRAM implementation for SHA-256 and legacy SHA-1. */
class ScramMechanism {
  constructor(options = {}, definition = {}) {
    this.options = options;
    this.mechanism = definition.mechanism;
    this.digest = definition.digest;
    this.keyLength = definition.keyLength;
    this.passwordDigest = definition.passwordDigest || null;
    this.limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
    this.nonce = options.nonce || crypto.randomBytes(24).toString('base64');
  }

  async execute(connection, credentials, options = {}) {
    const rawUsername = credentials?.username ?? '';
    const username = escapeUsername(rawUsername);
    const password = credentials?.password;
    const db = credentials?.db || credentials?.authSource || 'admin';
    if (!username || password == null) {
      throw new RawMongoConfigurationError(`${this.mechanism} requires username and password.`);
    }

    const deadline = Deadline.from(options, options.authTimeoutMS || 15_000);
    const bare = `n=${username},r=${this.nonce}`;
    const first = `n,,${bare}`;
    let passwordInput;
    let saltedPassword;
    let clientKey;
    let storedKey;
    let serverKey;
    let clientSignature;
    let proof;
    let serverSignature;

    try {
      const res1 = await connection.command({
        saslStart: 1,
        mechanism: this.mechanism,
        payload: Buffer.from(first).toString('base64'),
        autoAuthorize: 1,
        $db: db,
      }, deadline.phaseOptions('authentication', { allowBeforeReady: true }));
      this._assertOk(res1, 'SCRAM saslStart');
      if (res1.done) return true;

      const serverFirst = this._decodePayload(res1.payload);
      const parsed = this._parsePayload(serverFirst);
      const serverNonce = parsed.r;
      const salt = this._decodeBase64(parsed.s, 'salt');
      const iterations = Number(parsed.i);

      if (!serverNonce || !serverNonce.startsWith(this.nonce) || serverNonce.length <= this.nonce.length) {
        throw new RawMongoAuthenticationError('SCRAM server nonce is invalid.');
      }
      if (!Number.isSafeInteger(iterations)
        || iterations < this.limits.minIterations
        || iterations > this.limits.maxIterations) {
        throw new RawMongoAuthenticationError(`SCRAM iteration count ${iterations} is outside the accepted range.`);
      }
      if (salt.length < 8 || salt.length > this.limits.maxSaltBytes) {
        throw new RawMongoAuthenticationError('SCRAM salt length is outside the accepted range.');
      }

      passwordInput = this.passwordDigest
        ? Buffer.from(this.passwordDigest(String(rawUsername), String(password)), 'utf8')
        : Buffer.from(String(password), 'utf8');
      saltedPassword = await this._hi(passwordInput, salt, iterations);
      clientKey = this._hmac(saltedPassword, 'Client Key');
      storedKey = this._h(clientKey);
      serverKey = this._hmac(saltedPassword, 'Server Key');

      const finalBare = `c=biws,r=${serverNonce}`;
      const authMessage = `${bare},${serverFirst},${finalBare}`;
      clientSignature = this._hmac(storedKey, authMessage);
      proof = this._xor(clientKey, clientSignature);
      serverSignature = this._hmac(serverKey, authMessage);
      const finalMessage = `${finalBare},p=${proof.toString('base64')}`;

      const res2 = await connection.command({
        saslContinue: 1,
        conversationId: res1.conversationId,
        payload: Buffer.from(finalMessage).toString('base64'),
        $db: db,
      }, deadline.phaseOptions('authentication', { allowBeforeReady: true }));
      this._assertOk(res2, 'SCRAM saslContinue');

      let finalPayload = this._decodePayload(res2.payload, true);
      if (!res2.done) {
        const res3 = await connection.command({
          saslContinue: 1,
          conversationId: res2.conversationId,
          payload: Buffer.alloc(0),
          $db: db,
        }, deadline.phaseOptions('authentication', { allowBeforeReady: true }));
        this._assertOk(res3, 'SCRAM finalize');
        if (!res3.done) throw new RawMongoAuthenticationError('SCRAM conversation did not complete.');
        if (res3.payload) finalPayload = this._decodePayload(res3.payload, true);
      }

      const verification = this._parsePayload(finalPayload).v;
      if (verification) {
        const actual = this._decodeBase64(verification, 'server signature');
        if (actual.length !== serverSignature.length || !crypto.timingSafeEqual(actual, serverSignature)) {
          throw new RawMongoAuthenticationError('SCRAM server signature verification failed.');
        }
        zeroize(actual);
      }
      return true;
    } catch (error) {
      if (error instanceof RawMongoAuthenticationError || error instanceof RawMongoConfigurationError) throw error;
      throw new RawMongoAuthenticationError(error?.message || `${this.mechanism} authentication failed`, { cause: error });
    } finally {
      zeroize(passwordInput, saltedPassword, clientKey, storedKey, serverKey, clientSignature, proof, serverSignature);
      deadline.close?.();
    }
  }

  _assertOk(result, phase) {
    if (!result || result.ok === 0) {
      throw new RawMongoAuthenticationError(
        `${phase} failed: ${result?.errmsg || result?.codeName || 'unknown error'}`,
        { mongoCode: result?.code, labels: result?.errorLabels },
      );
    }
  }

  _decodePayload(payload, allowEmpty = false) {
    if (payload == null || payload === '') {
      if (allowEmpty) return '';
      throw new RawMongoAuthenticationError('SCRAM response payload is missing.');
    }
    const buffer = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'base64');
    if (buffer.length > this.limits.maxPayloadBytes) {
      throw new RawMongoAuthenticationError('SCRAM response payload exceeds the configured limit.');
    }
    return buffer.toString('utf8');
  }

  _decodeBase64(value, label) {
    if (typeof value !== 'string' || value.length > this.limits.maxPayloadBytes * 2) {
      throw new RawMongoAuthenticationError(`SCRAM ${label} is invalid.`);
    }
    return Buffer.from(value, 'base64');
  }

  _hi(password, salt, iterations) {
    return new Promise((resolve, reject) => {
      crypto.pbkdf2(password, salt, iterations, this.keyLength, this.digest,
        (error, key) => (error ? reject(error) : resolve(key)));
    });
  }

  _hmac(key, data) { return crypto.createHmac(this.digest, key).update(data).digest(); }
  _h(data) { return crypto.createHash(this.digest).update(data).digest(); }
  _xor(a, b) {
    const output = Buffer.allocUnsafe(a.length);
    for (let index = 0; index < a.length; index++) output[index] = a[index] ^ b[index];
    return output;
  }
  _parsePayload(value) {
    const output = Object.create(null);
    if (!value) return output;
    for (const part of String(value).split(',')) {
      const index = part.indexOf('=');
      if (index > 0) output[part.slice(0, index)] = part.slice(index + 1);
    }
    return output;
  }
}

/** Pure Node.js SCRAM-SHA-256 with mutual-auth verification and bounded inputs. */
export class ScramSHA256 extends ScramMechanism {
  constructor(options = {}) {
    super(options, { mechanism: 'SCRAM-SHA-256', digest: 'sha256', keyLength: 32 });
  }
}

/** Legacy MongoDB SCRAM-SHA-1 compatibility mechanism. Disabled unless selected. */
export class ScramSHA1 extends ScramMechanism {
  constructor(options = {}) {
    super(options, {
      mechanism: 'SCRAM-SHA-1',
      digest: 'sha1',
      keyLength: 20,
      passwordDigest: (username, password) => crypto
        .createHash('md5')
        .update(`${username}:mongo:${password}`, 'utf8')
        .digest('hex'),
    });
  }
}

/** TLS certificate authentication using MongoDB's $external database. */
export class MongoX509Auth {
  async execute(connection, credentials = {}, options = {}) {
    if (options.tls !== true && connection?.tls !== true) {
      throw new RawMongoConfigurationError('MONGODB-X509 authentication requires TLS.');
    }
    const command = {
      authenticate: 1,
      mechanism: 'MONGODB-X509',
      $db: '$external',
    };
    if (credentials.username) command.user = String(credentials.username);
    const result = await connection.command(command, Deadline.from(options, options.authTimeoutMS || 15_000)
      .phaseOptions('authentication', { allowBeforeReady: true }));
    if (!result || result.ok === 0) {
      throw new RawMongoAuthenticationError(result?.errmsg || 'MONGODB-X509 authentication failed', {
        mongoCode: result?.code,
        labels: result?.errorLabels,
      });
    }
    return true;
  }
}

/** SASL PLAIN for explicitly configured TLS-protected deployments. */
export class PlainAuth {
  async execute(connection, credentials = {}, options = {}) {
    if (options.tls !== true && connection?.tls !== true) {
      throw new RawMongoConfigurationError('PLAIN authentication is rejected without TLS.');
    }
    const username = String(credentials.username || '');
    const password = credentials.password;
    if (!username || password == null) throw new RawMongoConfigurationError('PLAIN requires username and password.');
    const source = credentials.db || credentials.authSource || '$external';
    const payload = Buffer.from(`\0${username}\0${String(password)}`, 'utf8');
    try {
      const result = await connection.command({
        saslStart: 1,
        mechanism: 'PLAIN',
        payload: payload.toString('base64'),
        autoAuthorize: 1,
        $db: source,
      }, Deadline.from(options, options.authTimeoutMS || 15_000)
        .phaseOptions('authentication', { allowBeforeReady: true }));
      if (!result || result.ok === 0 || result.done === false) {
        throw new RawMongoAuthenticationError(result?.errmsg || 'PLAIN authentication failed', {
          mongoCode: result?.code,
          labels: result?.errorLabels,
        });
      }
      return true;
    } finally {
      zeroize(payload);
    }
  }
}

/** Bounded, freezeable first-party mechanism registry. */
export class AuthMechanismRegistry {
  constructor(options = {}) {
    this._mechanisms = new Map();
    this._frozen = false;
    this.register('SCRAM-SHA-256', (mechanismOptions) => new ScramSHA256(mechanismOptions));
    this.register('SCRAM-SHA-1', (mechanismOptions) => new ScramSHA1(mechanismOptions));
    this.register('MONGODB-X509', () => new MongoX509Auth());
    this.register('PLAIN', () => new PlainAuth());
    for (const [name, factory] of Object.entries(options.mechanisms || {})) {
      this.register(name, factory, { replace: true });
    }
    if (options.freeze === true) this.freeze();
  }

  register(name, factory, options = {}) {
    if (this._frozen) throw new RawMongoConfigurationError('Authentication mechanism registry is frozen.');
    const normalized = normalizeMechanism(name);
    if (typeof factory !== 'function') throw new TypeError('Authentication mechanism factory must be a function.');
    if (this._mechanisms.has(normalized) && options.replace !== true) {
      throw new RawMongoConfigurationError(`Authentication mechanism already registered: ${normalized}`);
    }
    this._mechanisms.set(normalized, factory);
    return this;
  }

  has(name) { return this._mechanisms.has(normalizeMechanism(name)); }
  names() { return Object.freeze(Array.from(this._mechanisms.keys())); }
  freeze() { this._frozen = true; return this; }
  create(name, options = {}) {
    const normalized = normalizeMechanism(name);
    const factory = this._mechanisms.get(normalized);
    if (!factory) throw new RawMongoConfigurationError(`Unsupported MongoDB authentication mechanism: ${normalized}`);
    const value = factory(options);
    if (!value || typeof value.execute !== 'function') {
      throw new RawMongoConfigurationError(`Authentication mechanism factory '${normalized}' did not return an execute-capable mechanism.`);
    }
    return value;
  }
}

export const defaultAuthMechanisms = new AuthMechanismRegistry({ freeze: true });

export function createAuthMechanism(name, options = {}, registry = defaultAuthMechanisms) {
  return registry.create(name, options);
}

export async function authenticateConnection(connection, credentials = {}, options = {}) {
  const registry = options.registry || options.authRegistry || defaultAuthMechanisms;
  const name = credentials.mechanism || options.authMechanism || 'SCRAM-SHA-256';
  const mechanism = registry.create(name, options.authOptions || options);
  return mechanism.execute(connection, credentials, {
    ...options,
    tls: options.tls === true || connection?.tls === true,
  });
}

export { escapeUsername as escapeScramUsername, normalizeMechanism as normalizeAuthMechanism };
