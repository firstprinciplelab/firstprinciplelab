'use strict';

import { generateKeyPair, randomBytes, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, open, rename, unlink, chmod, lstat } from 'node:fs/promises';
import path from 'node:path';
import { classifyKey } from '../security/KeyClassifier.js';
import { JWTConfigurationError } from '../utils/errors.js';

const generateKeyPairAsync = promisify(generateKeyPair);
const randomBytesAsync = promisify(randomBytes);
const SECRET_ENCODINGS = new Set(['base64', 'base64url', 'hex']);
const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLACEHOLDER_SECRET = /(?:change[_-]?me|changeme|replace[_-]?me|replace[_-]?with|default(?:[_-]?secret)?|password|insecure|example|sample|development[_-]?secret|paste[_-]?the|random[_-]?base64[_-]?value)/i;

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

export function printResult(value, options = {}) {
  if (options.silent) return value;
  const output = options.json === false && typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  (options.stdout || process.stdout).write(`${output}\n`);
  return value;
}

export async function readKeyInput(input) {
  if (input == null) throw new JWTConfigurationError('Key input is required');
  if (typeof input !== 'string') return input;
  if (input.startsWith('env:')) {
    const name = input.slice(4);
    if (!process.env[name]) throw new JWTConfigurationError(`Environment key '${name}' is not set`);
    return process.env[name];
  }
  if (input.startsWith('file:')) return await readFile(path.resolve(process.cwd(), input.slice(5)), 'utf8');
  try {
    const statPath = path.resolve(process.cwd(), input);
    return await readFile(statPath, 'utf8');
  } catch {
    return input;
  }
}

function normalizeSecretBytes(value, fallback = 32) {
  const bytes = value == null || value === '' ? fallback : Number(value);
  if (!Number.isSafeInteger(bytes) || bytes < 32 || bytes > 4096) {
    throw new JWTConfigurationError('Secret length must be a safe integer between 32 and 4096 bytes', {
      code: 'jwt_secret_bytes_invalid',
      details: { bytes: value, minimum: 32, maximum: 4096 },
    });
  }
  return bytes;
}

function normalizeSecretEncoding(value = 'base64') {
  const encoding = String(value || 'base64').trim().toLowerCase();
  if (!SECRET_ENCODINGS.has(encoding)) {
    throw new JWTConfigurationError(`Unsupported secret encoding: ${encoding}`, {
      code: 'jwt_secret_encoding_invalid',
      details: { encoding, supported: Array.from(SECRET_ENCODINGS) },
    });
  }
  return encoding;
}

function optionEnabled(value, fallback = true) {
  if (value == null || value === '') return fallback;
  if (value === true || value === false) return value;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

function encodingPrefix(encoding) {
  return `${encoding}:`;
}

/**
 * Generate environment-safe cryptographic secret material.
 *
 * The returned `value` includes an explicit encoding prefix by default, for
 * example `base64:...`. JwtServiceProvider decodes that representation back to
 * the exact random bytes instead of treating the encoded text as the key.
 */
export async function generateJwtSecret(options = {}) {
  const bytes = normalizeSecretBytes(options.bytes, 32);
  const encoding = normalizeSecretEncoding(options.encoding || 'base64');
  const material = await randomBytesAsync(bytes);
  const encoded = material.toString(encoding);
  const prefixed = optionEnabled(options.prefix, true);

  return {
    type: 'secret',
    bytes,
    encoding,
    prefix: prefixed ? encodingPrefix(encoding) : '',
    value: prefixed ? `${encodingPrefix(encoding)}${encoded}` : encoded,
    encoded,
    fingerprint: createHash('sha256').update(material).digest('base64url'),
  };
}

export async function generateJwtKey(algorithm = 'HS256', options = {}) {
  const alg = String(algorithm || 'HS256');
  const kid = options.kid || `${alg.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;
  if (alg.startsWith('HS')) {
    const bytes = normalizeSecretBytes(options.bytes, Number(alg.slice(2)) / 8 || 32);
    const encoding = normalizeSecretEncoding(options.encoding || 'base64url');
    const secret = await randomBytesAsync(bytes);
    const encoded = secret.toString(encoding);
    return {
      algorithm: alg,
      kid,
      type: 'secret',
      secret: optionEnabled(options.prefix, false) ? `${encodingPrefix(encoding)}${encoded}` : encoded,
      encoding,
      fingerprint: createHash('sha256').update(secret).digest('base64url'),
      bytes,
    };
  }

  let type;
  let config;
  if (alg.startsWith('RS') || alg.startsWith('PS')) {
    type = 'rsa';
    config = { modulusLength: Math.max(2048, Number(options.modulusLength) || 3072), publicExponent: 0x10001 };
  } else if (alg === 'ES256') { type = 'ec'; config = { namedCurve: 'P-256' }; }
  else if (alg === 'ES384') { type = 'ec'; config = { namedCurve: 'P-384' }; }
  else if (alg === 'ES512') { type = 'ec'; config = { namedCurve: 'P-521' }; }
  else if (alg === 'Ed25519' || alg === 'EdDSA') { type = 'ed25519'; config = {}; }
  else if (alg === 'Ed448') { type = 'ed448'; config = {}; }
  else throw new JWTConfigurationError(`Unsupported key-generation algorithm: ${alg}`);

  const { publicKey, privateKey } = await generateKeyPairAsync(type, {
    ...config,
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: options.passphrase
      ? { format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase: options.passphrase }
      : { format: 'pem', type: 'pkcs8' },
  });
  return {
    algorithm: alg,
    kid,
    type,
    publicKey,
    privateKey,
    publicFingerprint: createHash('sha256').update(publicKey).digest('base64url'),
  };
}

export async function persistGeneratedKey(result, directory, options = {}) {
  const root = path.resolve(process.cwd(), directory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  if (result.type === 'secret') {
    const file = path.join(root, `${result.kid}.secret`);
    await writeFile(file, `${result.secret}\n`, { mode: 0o600, flag: options.force ? 'w' : 'wx' });
    return { ...result, secret: options.reveal === true ? result.secret : '[REDACTED]', files: { secret: file } };
  }
  const publicFile = path.join(root, `${result.kid}.public.pem`);
  const privateFile = path.join(root, `${result.kid}.private.pem`);
  await Promise.all([
    writeFile(publicFile, result.publicKey, { mode: 0o644, flag: options.force ? 'w' : 'wx' }),
    writeFile(privateFile, result.privateKey, { mode: 0o600, flag: options.force ? 'w' : 'wx' }),
  ]);
  return {
    ...result,
    privateKey: options.reveal === true ? result.privateKey : '[REDACTED]',
    files: { public: publicFile, private: privateFile },
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function unquoteEnvValue(value) {
  const input = String(value || '').trim();
  if (input.length >= 2 && ((input[0] === '"' && input.at(-1) === '"') || (input[0] === "'" && input.at(-1) === "'"))) {
    return input.slice(1, -1);
  }
  return input;
}

function isReplaceableSecret(value) {
  const input = unquoteEnvValue(value);
  return !input || PLACEHOLDER_SECRET.test(input);
}

function validateEnvironmentName(name) {
  const normalized = String(name || '').trim();
  if (!ENV_NAME_PATTERN.test(normalized)) {
    throw new JWTConfigurationError(`Invalid environment variable name: ${normalized || '(empty)'}`, {
      code: 'jwt_secret_env_name_invalid',
    });
  }
  return normalized;
}

/**
 * Atomically create or replace one secret in an env file.
 *
 * Existing non-placeholder values are never overwritten unless `force: true`.
 * The destination is written with mode 0600 and symbolic-link targets are
 * rejected to avoid redirecting secret writes outside the intended project.
 */
export async function persistEnvironmentSecret(secret, file = '.env', options = {}) {
  const value = typeof secret === 'string' ? secret : secret?.value;
  if (typeof value !== 'string' || !value) {
    throw new JWTConfigurationError('A generated secret value is required', {
      code: 'jwt_secret_value_missing',
    });
  }

  const name = validateEnvironmentName(options.name || options.env || 'JWT_SECRET');
  const target = path.resolve(process.cwd(), file || '.env');
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true });

  let source = '';
  let existed = false;
  try {
    const information = await lstat(target);
    if (information.isSymbolicLink()) {
      throw new JWTConfigurationError(`Refusing to write secret through a symbolic link: ${target}`, {
        code: 'jwt_secret_env_symlink',
      });
    }
    if (!information.isFile()) {
      throw new JWTConfigurationError(`Environment path is not a file: ${target}`, {
        code: 'jwt_secret_env_not_file',
      });
    }
    source = await readFile(target, 'utf8');
    existed = true;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const lineEnding = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source ? source.split(/\r?\n/) : [];
  if (lines.length && lines.at(-1) === '') lines.pop();

  const pattern = new RegExp(`^(\\s*(?:export\\s+)?${escapeRegExp(name)}\\s*=)(.*)$`);
  const matches = [];
  for (let index = 0; index < lines.length; index++) {
    const match = pattern.exec(lines[index]);
    if (match) matches.push({ index, prefix: match[1], current: match[2] });
  }

  if (matches.length > 1) {
    throw new JWTConfigurationError(`Environment variable '${name}' is declared more than once in ${target}`, {
      code: 'jwt_secret_env_duplicate',
      details: { name, file: target, occurrences: matches.length },
    });
  }

  let replaced = false;
  if (matches.length === 1) {
    const match = matches[0];
    if (!isReplaceableSecret(match.current) && options.force !== true) {
      throw new JWTConfigurationError(`Environment variable '${name}' already has a non-placeholder value; use --force to replace it`, {
        code: 'jwt_secret_env_exists',
        details: { name, file: target },
      });
    }
    lines[match.index] = `${match.prefix}${value}`;
    replaced = true;
  } else {
    lines.push(`${name}=${value}`);
  }

  const contents = `${lines.join(lineEnding)}${lineEnding}`;
  const temporary = `${target}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  let handle;
  try {
    handle = await open(temporary, 'wx', 0o600);
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporary, target);
    await chmod(target, 0o600);
  } catch (error) {
    try { await handle?.close(); } catch {}
    try { await unlink(temporary); } catch {}
    throw error;
  }

  return {
    name,
    file: target,
    created: !existed,
    replaced,
    bytes: typeof secret === 'object' && Number.isSafeInteger(secret.bytes) ? secret.bytes : undefined,
    encoding: typeof secret === 'object' ? secret.encoding : undefined,
    fingerprint: typeof secret === 'object' ? secret.fingerprint : createHash('sha256').update(value).digest('base64url'),
  };
}

export function safeKeyDescription(input) {
  const info = classifyKey(input);
  return {
    kind: info.kind,
    family: info.family,
    symmetry: info.symmetry,
    type: info.type,
    format: info.format,
    curve: info.curve,
    bits: info.bits,
    bytes: info.bytes,
    alg: info.alg,
    use: info.use,
    usages: info.usages,
  };
}
