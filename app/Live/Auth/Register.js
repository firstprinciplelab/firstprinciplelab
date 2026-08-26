'use strict';

import { LiveComponent, action, form } from '#live';
import RegistrationService from '../../Services/Auth/RegistrationService.js';

const INITIAL_DATA = Object.freeze({
  first_name: '',
  last_name: '',
  username: '',
  email: '',
  phone: '',
  country: '',
  password: '',
  password_confirmation: '',
  terms: false,
});

export default class Register extends LiveComponent {
  static key = 'auth-register';
  static view = 'live.auth.register';
  static explicitActions = true;
  static syncAllow = [
    'form.data.first_name',
    'form.data.last_name',
    'form.data.username',
    'form.data.email',
    'form.data.phone',
    'form.data.country',
    'form.data.password',
    'form.data.password_confirmation',
    'form.data.terms',
  ];
  static syncMaxFields = 16;
  static syncMaxDepth = 4;
  static syncMaxValueBytes = 512;
  static actions = {
    register: action().validate((_params, context) => {
      const data = context?.component?.state?.form?.data;
      return data && typeof data === 'object' && !Array.isArray(data);
    }),
    reset: action(),
  };

  async mount(props = {}) {
    await super.mount({
      form: createForm(),
      registered: null,
      completed: false,
      loginUrl: safeLocalPath(props.loginUrl || '/login'),
    });
  }

  async register() {
    this.clearErrors();
    this.state.completed = false;
    this.state.registered = null;
    this.state.form.errors = Object.create(null);

    try {
      const result = await this.registrationService().register(this.state.form.data || {}, {
        subject: this.registrationSubject(),
        requestId: this.ctx?.operationId || null,
        tenantId: this.tenantId || null,
        userHash: this.userHash || null,
      });

      this.state.completed = true;
      this.state.registered = result.user;
      this.state.form = createForm();
      this.dispatchBrowserEvent('auth:registered', {
        user: result.user,
        loginUrl: this.state.loginUrl,
      });
      return true;
    } catch (error) {
      const errors = normalizeFieldErrors(error);
      this.state.form.errors = errors;
      for (const [field, message] of Object.entries(errors)) this.error(field, message);
      return false;
    } finally {
      // Passwords are transport-only input. Never return them in snapshots,
      // rendered values, operation results, or browser events.
      this.clearSensitiveInput();
    }
  }

  reset() {
    this.clearErrors();
    this.state.form = createForm();
    this.state.registered = null;
    this.state.completed = false;
    return true;
  }

  registrationService() {
    if (this._registrationService) return this._registrationService;

    const existing = safeResolve(this.app, 'registration.service');
    this._registrationService = existing || new RegistrationService({ app: this.app, logger: this.logger });

    if (!existing) {
      this.onDispose(async () => {
        await this._registrationService?.close?.();
        this._registrationService = null;
      });
    }

    return this._registrationService;
  }

  registrationSubject() {
    const socket = this.connection?.socket;
    const address = socket?.handshake?.address
      || socket?.request?.socket?.remoteAddress
      || socket?.conn?.remoteAddress
      || this.userHash
      || 'anonymous';
    return `${address}|${String(this.state.form?.data?.email || '').trim().toLowerCase()}`;
  }

  clearSensitiveInput() {
    if (!this.state.form?.data) return;
    this.state.form.data.password = '';
    this.state.form.data.password_confirmation = '';
  }
}

function createForm() {
  return form({ ...INITIAL_DATA })
    .rules({
      first_name: 'required|string|min:2|max:80',
      last_name: 'required|string|min:2|max:80',
      username: 'required|string|min:3|max:40',
      email: 'required|email|max:190',
      phone: 'string|max:32',
      country: 'string|max:80',
      password: 'required|string|min:12|max:128',
      password_confirmation: 'required|string|min:12|max:128',
    })
    .submit('register')
    .toJSON();
}

function normalizeFieldErrors(error) {
  const source = error?.fieldErrors && typeof error.fieldErrors === 'object'
    ? error.fieldErrors
    : { registration: publicMessage(error) };
  const output = Object.create(null);
  for (const [field, value] of Object.entries(source)) {
    const message = Array.isArray(value) ? value[0] : value;
    if (message != null) output[field] = String(message);
  }
  return output;
}

function publicMessage(error) {
  if (error?.code === 'REGISTRATION_RATE_LIMITED') return 'Too many registration attempts. Please try again later.';
  if (Number(error?.status) >= 500) return 'The account could not be created. Please try again.';
  return error?.message || 'The registration could not be completed.';
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

function safeLocalPath(value) {
  const text = String(value || '/login').trim();
  return text.startsWith('/') && !text.startsWith('//') ? text : '/login';
}
