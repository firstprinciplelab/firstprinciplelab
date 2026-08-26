
'use strict';

// src/rawmongo/utils/redact.js

const DEFAULT_REDACT_FIELDS = Object.freeze([
  'password', 'pass', 'pwd', 'secret', 'token', 'accessToken', 'refreshToken',
  'authorization', 'auth', 'apiKey', 'api_key', 'key', 'certificate', 'privateKey',
]);

const DEFAULT_REDACT_COMMANDS = Object.freeze(new Set([
  'authenticate', 'saslStart', 'saslContinue', 'createUser', 'updateUser', 'copydbgetnonce',
]));

function lowerSet(list) {
  return new Set((Array.isArray(list) ? list : DEFAULT_REDACT_FIELDS).map((v) => String(v).toLowerCase()));
}

export function shouldRedactKey(key, fields = DEFAULT_REDACT_FIELDS) {
  const k = String(key || '').toLowerCase();
  if (!k) return false;
  if (lowerSet(fields).has(k)) return true;
  return /password|secret|token|authorization|credential|private.?key|api.?key/i.test(k);
}

export function redactValue(value = '[redacted]') {
  return value;
}

export function redactObject(input, options = {}, depth = 0, seen = new WeakSet()) {
  const fields = options.fields || DEFAULT_REDACT_FIELDS;
  const replacement = options.replacement || '[redacted]';
  const maxDepth = options.maxDepth ?? 8;

  if (input == null || typeof input !== 'object') return input;
  if (depth >= maxDepth) return '[max-depth]';
  if (seen.has(input)) return '[circular]';
  seen.add(input);

  if (Buffer.isBuffer(input)) return `[Buffer:${input.length}]`;
  if (input instanceof Date) return input.toISOString();
  if (Array.isArray(input)) {
    const out = new Array(input.length);
    for (let i = 0; i < input.length; i++) out[i] = redactObject(input[i], options, depth + 1, seen);
    return out;
  }

  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (shouldRedactKey(key, fields)) {
      out[key] = replacement;
    } else {
      out[key] = redactObject(value, options, depth + 1, seen);
    }
  }
  return out;
}

export function commandName(command) {
  if (!command || typeof command !== 'object') return null;
  for (const key of Object.keys(command)) {
    if (key[0] !== '$') return key;
  }
  return null;
}

export function redactCommand(command, options = {}) {
  const name = commandName(command);
  if (name && DEFAULT_REDACT_COMMANDS.has(name)) {
    return { [name]: '[redacted]', $db: command?.$db };
  }
  return redactObject(command, options);
}

export function redactUri(uri) {
  if (!uri) return '';
  try {
    const parsed = new URL(String(uri));
    if (parsed.password) parsed.password = '[redacted]';
    if (parsed.username) parsed.username = parsed.username ? '[redacted]' : '';
    return parsed.toString();
  } catch {
    return String(uri).replace(/(mongodb(?:\+srv)?:\/\/)([^:@/]+):([^@/]+)@/i, '$1[redacted]:[redacted]@');
  }
}

export { DEFAULT_REDACT_FIELDS };
