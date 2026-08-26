'use strict';

import validatorApi from '#validator';

const {
  Rule,
  Schema,
  ValidatorManager,
} = validatorApi;

const USERNAME_PATTERN = /^[a-z0-9_][a-z0-9_.-]*$/;
const PHONE_PATTERN = /^\+?[0-9().\-\s]{7,32}$/;

export const RegistrationSchema = Schema.object({
  first_name: Rule.string()
    .required()
    .trim()
    .minLength(2)
    .maxLength(80)
    .label('first name'),

  last_name: Rule.string()
    .required()
    .trim()
    .minLength(2)
    .maxLength(80)
    .label('last name'),

  username: Rule.string()
    .required()
    .trim()
    .lowercase()
    .minLength(3)
    .maxLength(40)
    .regex(USERNAME_PATTERN)
    .message('regex', 'The username may contain lowercase letters, numbers, dots, hyphens, and underscores.'),

  email: Rule.email()
    .required()
    .trim()
    .normalizeEmail()
    .maxLength(190),

  phone: Rule.string()
    .optional()
    .trim()
    .maxLength(32)
    .custom((value) => value === '' || PHONE_PATTERN.test(String(value)))
    .message('custom', 'The phone number format is invalid.'),

  country: Rule.string()
    .optional()
    .trim()
    .maxLength(80),

  password: Rule.string()
    .required()
    .minLength(12)
    .maxLength(128)
    .confirmed()
    .custom((value) => {
      const text = String(value || '');
      return /[a-z]/.test(text) && /[A-Z]/.test(text) && /[0-9]/.test(text);
    })
    .message('custom', 'The password must contain an uppercase letter, a lowercase letter, and a number.')
    .sensitive('credential'),

  password_confirmation: Rule.string()
    .required()
    .maxLength(128)
    .sensitive('credential'),

  terms: Rule.boolean()
    .required()
    .custom((value) => value === true)
    .message('custom', 'You must accept the terms to create an account.'),
})
  .stripUnknown()
  .id('rawnode.live.auth.registration.v1');

export class RegistrationValidator {
  constructor(options = {}) {
    this.app = options.app || null;
    this.manager = options.manager || safeResolve(this.app, 'validator.manager') || new ValidatorManager({
      profile: 'enterprise',
      unknownKeys: 'strip',
      observability: { enabled: false, emitEvents: false, redact: true },
      worker: { enabled: false },
    });
    this.ownsManager = !options.manager && !safeResolve(this.app, 'validator.manager');
  }

  async validate(input, context = {}) {
    const payload = normalizeRegistrationInput(input);
    const result = await this.manager.validateAsync(
      RegistrationSchema,
      payload,
      { ...context, source: 'rawnode-live-registration' },
      { sanitize: true },
    );

    return {
      ok: result.passes(),
      data: result.passes() ? result.validated() : payload,
      errors: normalizeErrors(result.errors),
      result,
    };
  }

  async close() {
    if (this.ownsManager && typeof this.manager?.close === 'function') await this.manager.close();
  }
}

export function normalizeRegistrationInput(input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return {
    first_name: clean(source.first_name, 80),
    last_name: clean(source.last_name, 80),
    username: normalizeUsername(source.username),
    email: normalizeEmail(source.email),
    phone: normalizePhone(source.phone),
    country: clean(source.country, 80),
    password: typeof source.password === 'string' ? source.password.slice(0, 128) : '',
    password_confirmation: typeof source.password_confirmation === 'string'
      ? source.password_confirmation.slice(0, 128)
      : '',
    terms: source.terms === true || source.terms === 'true' || source.terms === 1 || source.terms === '1',
  };
}

export function normalizeErrors(errors = {}) {
  const output = Object.create(null);
  for (const [field, messages] of Object.entries(errors || {})) {
    const first = Array.isArray(messages) ? messages[0] : messages;
    if (first == null) continue;
    if (typeof first === 'object' && first.message) output[field] = String(first.message);
    else output[field] = String(first);
  }
  return output;
}

function clean(value, max) {
  return String(value || '').trim().slice(0, max);
}

function normalizeEmail(value) {
  return clean(value, 190).toLowerCase();
}

function normalizeUsername(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_.-]+/g, '')
    .replace(/^[^a-z0-9_]+/, '')
    .slice(0, 40);
}

function normalizePhone(value) {
  return String(value || '')
    .trim()
    .replace(/[^+0-9().\-\s]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 32);
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

export default RegistrationValidator;
