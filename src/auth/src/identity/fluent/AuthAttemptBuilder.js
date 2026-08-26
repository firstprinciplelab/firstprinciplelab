'use strict';

import { AuthenticationResult } from '../results/AuthenticationResult.js';
import { AuthenticationStatus } from '../results/AuthenticationStatus.js';

export class AuthAttemptBuilder {
  constructor(auth, credentials = {}) {
    if (!auth) throw new TypeError('AuthAttemptBuilder requires an AuthManager.');
    this.auth = auth;
    this.credentials = credentials || {};
    this.options = { guard: null, remember: false, throttleKey: null, context: {}, throw: false, condition: null };
  }
  via(guard) { this.options.guard = guard; return this; }
  remember(value = true) { this.options.remember = value !== false; return this; }
  throttle(key) { this.options.throttleKey = key; return this; }
  in(context) { this.options.context = context || {}; return this; }
  when(condition) { this.options.condition = condition; return this; }
  orThrow(value = true) { this.options.throw = value !== false; return this; }
  async result() {
    try {
      const user = this.options.condition
        ? await this.auth.attemptWhen(this.options.context, this.credentials, this.options.condition, this.options)
        : await this.auth.attempt(this.options.context, this.credentials, this.options);
      if (user === true) {
        const principal = await this.auth.principal(this.options.context, this.options.guard);
        return principal ? AuthenticationResult.authenticated(principal) : AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID);
      }
      if (!user) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { guard: this.options.guard });
      const principal = await this.auth.principal(this.options.context, this.options.guard);
      return AuthenticationResult.authenticated(principal || { user, guard: this.options.guard || this.auth.getDefaultDriver(), mechanism: 'password', methods: ['password'], assurance: 'single-factor' });
    } catch (error) {
      if (this.options.throw) throw error;
      return AuthenticationResult.failure(statusFromError(error), { guard: this.options.guard, error, code: error.code, statusCode: error.status, retryAfterMs: Number(error.retryAfter || 0) * 1000 });
    }
  }
  async run() { const result = await this.result(); if (this.options.throw && !result.authenticated) throw Object.assign(new Error(result.message), { code: result.code, status: result.statusCode, result }); return result.legacyUser(); }
  async user() { return await this.run(); }
  async ok() { return (await this.result()).authenticated; }
}
function statusFromError(error) { if (error?.status === 429 || error?.code === 'AUTH_TOO_MANY_ATTEMPTS') return AuthenticationStatus.RATE_LIMITED; if (error?.code === 'AUTH_MFA_REQUIRED') return AuthenticationStatus.MFA_REQUIRED; if (error?.code === 'AUTH_DEADLINE_EXCEEDED' || error?.code === 'AUTH_RESOLUTION_TIMEOUT') return AuthenticationStatus.TIMEOUT; return AuthenticationStatus.CREDENTIALS_INVALID; }
export default AuthAttemptBuilder;
