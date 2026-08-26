'use strict';

import RegistrationValidator from '../../Validators/Auth/RegistrationValidator.js';
import RegistrationRateLimiter from './RegistrationRateLimiter.js';
import RegistrationModelBinder from './RegistrationModelBinder.js';

export class RegistrationError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'Registration failed.'));
    this.name = options.name || 'RegistrationError';
    this.code = options.code || 'REGISTRATION_FAILED';
    this.status = Number(options.status) || 422;
    this.fieldErrors = { ...(options.fieldErrors || {}) };
    this.cause = options.cause;
  }
}

export class RegistrationService {
  constructor(options = {}) {
    this.app = options.app || null;
    this.UserModel = options.UserModel || null;
    this.hasher = options.hasher || resolveFirst(this.app, ['hash.manager', 'hash', 'auth.hasher']);
    this.validator = options.validator || new RegistrationValidator({ app: this.app, manager: options.validatorManager });
    this.rateLimiter = options.rateLimiter || new RegistrationRateLimiter({
      app: this.app,
      redis: options.redis,
      limit: options.rateLimit,
      windowMs: options.rateWindowMs,
    });
    this.modelBinder = options.modelBinder || new RegistrationModelBinder();
    this.events = options.events || resolveFirst(this.app, ['events', 'event.dispatcher']);
    this.logger = options.logger || resolveFirst(this.app, ['logger']) || console;
  }

  async register(input, context = {}) {
    await this.rateLimiter.consume(context.subject || 'anonymous');

    const validation = await this.validator.validate(input, {
      requestId: context.requestId || null,
      tenantId: context.tenantId || null,
      userHash: context.userHash || null,
    });
    if (!validation.ok) {
      throw new RegistrationError('The registration form contains invalid fields.', {
        code: 'REGISTRATION_VALIDATION_FAILED',
        status: 422,
        fieldErrors: validation.errors,
      });
    }

    const data = validation.data;
    const User = await this._resolveUserModel();
    await this._assertUnique(User, data);

    const passwordHash = await this._hash(data.password);
    const attributes = this.modelBinder.bind(data, passwordHash, { now: context.now });

    let user;
    try {
      user = await User.create(attributes);
    } catch (error) {
      throw this._mapPersistenceError(error);
    }

    const dto = userDto(user);
    await this._dispatch('auth:user-registered', {
      user: dto,
      source: 'rawnode-live',
      requestId: context.requestId || null,
      tenantId: context.tenantId || null,
      registeredAt: new Date().toISOString(),
    });

    return Object.freeze({ ok: true, user: Object.freeze(dto) });
  }

  async _resolveUserModel() {
    if (this.UserModel) return this.UserModel;
    const module = await import('../../Models/User.js');
    const User = module.User || module.default;
    if (!User || typeof User.create !== 'function') {
      throw new RegistrationError('The application User model is unavailable.', {
        code: 'REGISTRATION_USER_MODEL_UNAVAILABLE',
        status: 500,
      });
    }
    this.UserModel = User;
    return User;
  }

  async _assertUnique(User, data) {
    const [emailUser, usernameUser] = await Promise.all([
      typeof User.byEmail === 'function'
        ? User.byEmail(data.email)
        : User.query().where('email', data.email).first(),
      typeof User.byUsername === 'function'
        ? User.byUsername(data.username)
        : User.query().where('username', data.username).first(),
    ]);

    const errors = Object.create(null);
    if (emailUser) errors.email = 'An account already exists for this email address.';
    if (usernameUser) errors.username = 'This username is already in use.';
    if (Object.keys(errors).length) {
      throw new RegistrationError('The account already exists.', {
        code: 'REGISTRATION_DUPLICATE',
        status: 409,
        fieldErrors: errors,
      });
    }
  }

  async _hash(password) {
    if (!this.hasher) {
      throw new RegistrationError('The canonical RawNode Hash service is unavailable.', {
        code: 'REGISTRATION_HASHER_UNAVAILABLE',
        status: 500,
      });
    }
    if (typeof this.hasher.make === 'function') return await this.hasher.make(password);
    if (typeof this.hasher.hash === 'function') return await this.hasher.hash(password);
    throw new RegistrationError('The configured Hash service cannot hash passwords.', {
      code: 'REGISTRATION_HASHER_INVALID',
      status: 500,
    });
  }

  _mapPersistenceError(error) {
    const code = Number(error?.mongoCode ?? error?.code);
    if (code === 11000 || /duplicate key/i.test(String(error?.message || ''))) {
      const key = Object.keys(error?.keyPattern || error?.keyValue || {})[0];
      const fieldErrors = key === 'username'
        ? { username: 'This username is already in use.' }
        : key === 'email'
          ? { email: 'An account already exists for this email address.' }
          : { registration: 'An account with these details already exists.' };
      return new RegistrationError('The account already exists.', {
        code: 'REGISTRATION_DUPLICATE',
        status: 409,
        fieldErrors,
        cause: error,
      });
    }

    const fieldErrors = normalizeModelErrors(error);
    if (Object.keys(fieldErrors).length) {
      return new RegistrationError('The user model rejected the registration data.', {
        code: 'REGISTRATION_MODEL_VALIDATION_FAILED',
        status: 422,
        fieldErrors,
        cause: error,
      });
    }

    this.logger?.error?.('[Live Registration] User creation failed', {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
    });
    return new RegistrationError('The account could not be created. Please try again.', {
      code: 'REGISTRATION_PERSISTENCE_FAILED',
      status: 500,
      fieldErrors: { registration: 'The account could not be created. Please try again.' },
      cause: error,
    });
  }

  async _dispatch(event, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') return await this.events.dispatch(event, payload);
      if (typeof this.events?.emit === 'function') return this.events.emit(event, payload);
    } catch (error) {
      this.logger?.warn?.('[Live Registration] Registration event dispatch failed', {
        event,
        code: error?.code || null,
        message: error?.message || String(error),
      });
    }
    return false;
  }

  async close() {
    await this.validator?.close?.();
  }
}

export function userDto(user) {
  return {
    id: stringValue(modelValue(user, '_id', modelValue(user, 'id', null))),
    first_name: stringValue(modelValue(user, 'first_name', '')),
    last_name: stringValue(modelValue(user, 'last_name', '')),
    name: stringValue(modelValue(user, 'name', '')),
    username: stringValue(modelValue(user, 'username', '')),
    email: stringValue(modelValue(user, 'email', '')),
    phone: stringValue(modelValue(user, 'phone', '')),
    country: stringValue(modelValue(user, 'country', '')),
    role: stringValue(modelValue(user, 'role', 'customer')),
    status: stringValue(modelValue(user, 'status', 'active')),
    email_verified_at: dateValue(modelValue(user, 'email_verified_at', null)),
  };
}

function modelValue(model, key, fallback = null) {
  try {
    if (typeof model?.get === 'function') {
      const value = model.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  const value = model?.[key];
  return value === undefined ? fallback : value;
}

function normalizeModelErrors(error) {
  const output = Object.create(null);
  const errors = error?.errors || error?.details?.errors || null;
  if (!errors || typeof errors !== 'object') return output;
  for (const [field, value] of Object.entries(errors)) {
    const message = Array.isArray(value) ? value[0] : value?.message || value;
    if (message != null) output[field] = String(message);
  }
  return output;
}

function stringValue(value) {
  if (value == null) return '';
  try { return String(value); } catch { return ''; }
}

function dateValue(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function resolveFirst(app, keys) {
  for (const key of keys) {
    try {
      const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
      if (value) return value;
    } catch {}
  }
  return null;
}

export default RegistrationService;
