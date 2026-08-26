'use strict';

import { getPath } from './support.mjs';
import { RULE_CAPABILITY, RULE_PHASE, VALIDATION_TARGET } from './contracts.mjs';

export function empty(value) {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function sameValue(left, right) { return Object.is(left, right) || (Number.isNaN(left) && Number.isNaN(right)); }
function lengthOf(value) { return typeof value === 'string' || Array.isArray(value) || ArrayBuffer.isView(value) ? value.length ?? value.byteLength : value && typeof value === 'object' ? Object.keys(value).length : null; }
function outcome(ok, details = {}) { return ok ? true : { ok: false, ...details }; }
function type(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return 'buffer';
  return typeof value;
}

const portableTargets = [VALIDATION_TARGET.UNIVERSAL, VALIDATION_TARGET.NODE, VALIDATION_TARGET.BROWSER, VALIDATION_TARGET.WORKER];
function definition(input) { return { phase: RULE_PHASE.CONSTRAINT, kind: 'validator', workerSafe: true, deterministic: true, capabilities: [RULE_CAPABILITY.PORTABLE], targets: portableTargets, ...input }; }

export function registerUniversalBuiltins(registry) {
  const rules = {
    required: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED', message: 'The {attribute} field is required.', validate: (value, _args, context) => outcome(context.present === true && !empty(value)) }),
    present: definition({ phase: RULE_PHASE.PRESENCE, code: 'PRESENT', message: 'The {attribute} field must be present.', validate: (_value, _args, context) => outcome(context.present === true) }),
    filled: definition({ phase: RULE_PHASE.PRESENCE, code: 'FILLED', message: 'The {attribute} field must not be empty when present.', validate: (value, _args, context) => outcome(context.present !== true || !empty(value)) }),
    prohibited: definition({ phase: RULE_PHASE.PRESENCE, code: 'PROHIBITED', message: 'The {attribute} field is prohibited.', validate: (_value, _args, context) => outcome(context.present !== true) }),
    minLength: definition({ code: 'MIN_LENGTH', message: 'The {attribute} field must contain at least {0} items.', validate: (value, args) => outcome(lengthOf(value) != null && lengthOf(value) >= Number(args[0])) }),
    maxLength: definition({ code: 'MAX_LENGTH', message: 'The {attribute} field may not contain more than {0} items.', validate: (value, args) => outcome(lengthOf(value) != null && lengthOf(value) <= Number(args[0])) }),
    length: definition({ code: 'LENGTH', message: 'The {attribute} field must contain exactly {0} items.', validate: (value, args) => outcome(lengthOf(value) != null && lengthOf(value) === Number(args[0])) }),
    min: definition({ code: 'MIN_VALUE', message: 'The {attribute} field must be at least {0}.', validate: (value, args) => outcome(typeof value === 'number' && value >= Number(args[0])) }),
    max: definition({ code: 'MAX_VALUE', message: 'The {attribute} field may not be greater than {0}.', validate: (value, args) => outcome(typeof value === 'number' && value <= Number(args[0])) }),
    between: definition({ code: 'BETWEEN', message: 'The {attribute} field must be between {0} and {1}.', validate: (value, args) => outcome(typeof value === 'number' && value >= Number(args[0]) && value <= Number(args[1])) }),
    finite: definition({ code: 'FINITE', message: 'The {attribute} field must be finite.', validate: (value) => outcome(typeof value === 'number' && Number.isFinite(value)) }),
    multipleOf: definition({ code: 'MULTIPLE_OF', message: 'The {attribute} field must be a multiple of {0}.', validate: (value, args) => { const divisor = Number(args[0]); return outcome(typeof value === 'number' && Number.isFinite(divisor) && divisor !== 0 && Math.abs(value / divisor - Math.round(value / divisor)) < Number.EPSILON * 8); } }),
    literal: definition({ code: 'LITERAL', message: 'The {attribute} field must equal the configured literal value.', validate: (value, args) => outcome(sameValue(value, args[0])) }),
    distinct: definition({ code: 'DISTINCT', message: 'The {attribute} field contains duplicate values.', validate: (value, args) => { if (!Array.isArray(value)) return false; const key = args[0]; const seen = new Set(); for (const item of value) { const candidate = key == null ? item : getPath(item, key); const identity = candidate && typeof candidate === 'object' ? JSON.stringify(candidate) : `${typeof candidate}:${String(candidate)}`; if (seen.has(identity)) return false; seen.add(identity); } return true; } }),
    isJSON: definition({ aliases: ['json'], code: 'INVALID_JSON', message: 'The {attribute} field must contain valid JSON.', validate: (value) => { if (typeof value !== 'string') return false; try { JSON.parse(value); return true; } catch { return false; } } }),
    regex: definition({ code: 'PATTERN_MISMATCH', message: 'The {attribute} field format is invalid.', validate: (value, args) => { const pattern = args[0] instanceof RegExp ? args[0] : new RegExp(String(args[0] || '')); pattern.lastIndex = 0; return outcome(typeof value === 'string' && pattern.test(value)); }, native: { attribute: 'pattern' } }),
    in: definition({ code: 'INVALID_VALUE', message: 'The selected {attribute} is invalid.', validate: (value, args) => outcome(args.some((item) => sameValue(item, value))) }),
    notIn: definition({ code: 'INVALID_VALUE', message: 'The selected {attribute} is invalid.', validate: (value, args) => outcome(!args.some((item) => sameValue(item, value))) }),
    accepted: definition({ code: 'ACCEPTED', message: 'The {attribute} field must be accepted.', validate: (value) => outcome([true, 1, '1', 'yes', 'on', 'true', 'accepted'].includes(typeof value === 'string' ? value.toLowerCase() : value)) }),
    declined: definition({ code: 'DECLINED', message: 'The {attribute} field must be declined.', validate: (value) => outcome([false, 0, '0', 'no', 'off', 'false', 'declined'].includes(typeof value === 'string' ? value.toLowerCase() : value)) }),
    isEmail: definition({ aliases: ['email'], code: 'INVALID_EMAIL', message: 'The {attribute} field must be a valid email address.', validate: (value) => outcome(typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value) && value.length <= 320), native: { type: 'email' } }),
    isURL: definition({ aliases: ['url'], code: 'INVALID_URL', message: 'The {attribute} field must be a valid URL.', validate: (value, args) => { try { const parsed = new URL(String(value)); const allowed = args.length ? args.map(String) : ['http:', 'https:']; return outcome(allowed.includes(parsed.protocol)); } catch { return false; } }, native: { type: 'url' } }),
    isUUID: definition({ aliases: ['uuid'], code: 'INVALID_UUID', message: 'The {attribute} field must be a valid UUID.', validate: (value) => outcome(typeof value === 'string' && /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(value)) }),
    isULID: definition({ aliases: ['ulid'], code: 'INVALID_ULID', message: 'The {attribute} field must be a valid ULID.', validate: (value) => outcome(typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(value)) }),
    isIP: definition({ aliases: ['ip'], code: 'INVALID_IP', message: 'The {attribute} field must be a valid IP address.', validate: (value) => outcome(typeof value === 'string' && (isIPv4(value) || isIPv6(value))) }),
    startsWith: definition({ code: 'STARTS_WITH', message: 'The {attribute} field must start with {0}.', validate: (value, args) => outcome(typeof value === 'string' && value.startsWith(String(args[0] ?? ''))) }),
    endsWith: definition({ code: 'ENDS_WITH', message: 'The {attribute} field must end with {0}.', validate: (value, args) => outcome(typeof value === 'string' && value.endsWith(String(args[0] ?? ''))) }),
    contains: definition({ code: 'CONTAINS', message: 'The {attribute} field must contain {0}.', validate: (value, args) => outcome((typeof value === 'string' || Array.isArray(value)) && value.includes(args[0])) }),
    alpha: definition({ code: 'ALPHA', message: 'The {attribute} field may only contain letters.', validate: (value) => outcome(typeof value === 'string' && /^\p{L}+$/u.test(value)) }),
    alphaNumeric: definition({ aliases: ['alphanumeric'], code: 'ALPHA_NUMERIC', message: 'The {attribute} field may only contain letters and numbers.', validate: (value) => outcome(typeof value === 'string' && /^[\p{L}\p{N}]+$/u.test(value)) }),
    same: definition({ phase: RULE_PHASE.RELATIONAL, code: 'SAME', message: 'The {attribute} field must match {0}.', dependencies: ['$arg0'], validate: (value, args, context) => outcome(sameValue(value, getPath(context.data, args[0]))) }),
    different: definition({ phase: RULE_PHASE.RELATIONAL, code: 'DIFFERENT', message: 'The {attribute} field and {0} must be different.', dependencies: ['$arg0'], validate: (value, args, context) => outcome(!sameValue(value, getPath(context.data, args[0]))) }),
    requiredIf: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_IF', message: 'The {attribute} field is required.', dependencies: ['$arg0'], validate: (value, args, context) => outcome(!sameValue(getPath(context.data, args[0]), args[1]) || (context.present && !empty(value))) }),
    requiredUnless: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_UNLESS', message: 'The {attribute} field is required.', dependencies: ['$arg0'], validate: (value, args, context) => outcome(sameValue(getPath(context.data, args[0]), args[1]) || (context.present && !empty(value))) }),
    requiredWith: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_WITH', message: 'The {attribute} field is required.', dependencies: ['$args'], validate: (value, args, context) => outcome(!args.some((path) => !empty(getPath(context.data, path))) || (context.present && !empty(value))) }),
    requiredWithAll: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_WITH_ALL', message: 'The {attribute} field is required.', dependencies: ['$args'], validate: (value, args, context) => outcome(!args.length || !args.every((path) => !empty(getPath(context.data, path))) || (context.present && !empty(value))) }),
    requiredWithout: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_WITHOUT', message: 'The {attribute} field is required.', dependencies: ['$args'], validate: (value, args, context) => outcome(!args.some((path) => empty(getPath(context.data, path))) || (context.present && !empty(value))) }),
    requiredWithoutAll: definition({ phase: RULE_PHASE.PRESENCE, code: 'REQUIRED_WITHOUT_ALL', message: 'The {attribute} field is required.', dependencies: ['$args'], validate: (value, args, context) => outcome(!args.length || !args.every((path) => empty(getPath(context.data, path))) || (context.present && !empty(value))) }),
    prohibitedIf: definition({ phase: RULE_PHASE.PRESENCE, code: 'PROHIBITED_IF', message: 'The {attribute} field is prohibited.', dependencies: ['$arg0'], validate: (_value, args, context) => outcome(!sameValue(getPath(context.data, args[0]), args[1]) || context.present !== true) }),
    prohibitedUnless: definition({ phase: RULE_PHASE.PRESENCE, code: 'PROHIBITED_UNLESS', message: 'The {attribute} field is prohibited.', dependencies: ['$arg0'], validate: (_value, args, context) => outcome(sameValue(getPath(context.data, args[0]), args[1]) || context.present !== true) }),
    prohibitedWith: definition({ phase: RULE_PHASE.PRESENCE, code: 'PROHIBITED_WITH', message: 'The {attribute} field is prohibited.', dependencies: ['$args'], validate: (_value, args, context) => outcome(!args.some((path) => !empty(getPath(context.data, path))) || context.present !== true) }),
    prohibitedWithout: definition({ phase: RULE_PHASE.PRESENCE, code: 'PROHIBITED_WITHOUT', message: 'The {attribute} field is prohibited.', dependencies: ['$args'], validate: (_value, args, context) => outcome(!args.some((path) => empty(getPath(context.data, path))) || context.present !== true) }),
    trim: definition({ phase: RULE_PHASE.NORMALIZE, kind: 'normalizer', validate: undefined, transform: (value) => typeof value === 'string' ? value.trim() : value }),
    lower: definition({ aliases: ['lowercase'], phase: RULE_PHASE.NORMALIZE, kind: 'normalizer', validate: undefined, transform: (value) => typeof value === 'string' ? value.toLocaleLowerCase() : value }),
    upper: definition({ aliases: ['uppercase'], phase: RULE_PHASE.NORMALIZE, kind: 'normalizer', validate: undefined, transform: (value) => typeof value === 'string' ? value.toLocaleUpperCase() : value }),
    exists: definition({ phase: RULE_PHASE.ASYNC, async: true, workerSafe: false, deterministic: false, batchable: true, capabilities: [RULE_CAPABILITY.DATABASE, RULE_CAPABILITY.SERVER_AUTHORITATIVE], targets: [VALIDATION_TARGET.NODE, VALIDATION_TARGET.SERVER], code: 'EXISTS', message: 'The selected {attribute} is invalid.', validate: async (value, args, context) => { const adapter = context.adapters?.database || context.adapters?.db; if (!adapter?.exists) return { ok: true, deferred: true, authority: 'server' }; return outcome(await adapter.exists(args[0], args[1] || '_id', value, { context, options: args[2] || {} })); } }),
    unique: definition({ phase: RULE_PHASE.ASYNC, async: true, workerSafe: false, deterministic: false, batchable: true, capabilities: [RULE_CAPABILITY.DATABASE, RULE_CAPABILITY.SERVER_AUTHORITATIVE], targets: [VALIDATION_TARGET.NODE, VALIDATION_TARGET.SERVER], code: 'UNIQUE', message: 'The {attribute} field has already been taken.', validate: async (value, args, context) => { const adapter = context.adapters?.database || context.adapters?.db; if (!adapter?.unique) return { ok: true, deferred: true, authority: 'server' }; return outcome(await adapter.unique(args[0], args[1] || context.field, value, { ignore: args[2], context })); } }),
  };
  for (const [name, rule] of Object.entries(rules)) registry.register(name, rule, { duplicate: 'ignore' });
  return registry;
}

function isIPv4(value) {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255 && String(Number(part)) === part.replace(/^0+(?=\d)/, ''));
}
function isIPv6(value) {
  if (!value.includes(':') || !/^[0-9a-f:]+$/i.test(value)) return false;
  const chunks = value.split('::');
  if (chunks.length > 2) return false;
  const left = chunks[0] ? chunks[0].split(':') : [];
  const right = chunks[1] ? chunks[1].split(':') : [];
  return left.every(validHex) && right.every(validHex) && (chunks.length === 2 ? left.length + right.length < 8 : left.length === 8);
}
function validHex(value) { return /^[0-9a-f]{1,4}$/i.test(value); }

export default registerUniversalBuiltins;
