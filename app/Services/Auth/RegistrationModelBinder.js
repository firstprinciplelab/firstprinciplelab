'use strict';

export class RegistrationModelBinder {
  bind(data, passwordHash, options = {}) {
    const now = options.now instanceof Date ? options.now : new Date();
    return {
      first_name: String(data.first_name || '').trim(),
      last_name: String(data.last_name || '').trim(),
      name: [data.first_name, data.last_name].map((value) => String(value || '').trim()).filter(Boolean).join(' '),
      username: String(data.username || '').trim().toLowerCase(),
      email: String(data.email || '').trim().toLowerCase(),
      phone: String(data.phone || '').trim(),
      country: String(data.country || '').trim(),
      password_hash: String(passwordHash || ''),
      role: 'customer',
      status: 'active',

      // No verification workflow is required for this example. Marking the
      // address verified immediately keeps User.isEmailVerified and any
      // verified-account policies internally consistent.
      email_verified_at: now,
      email_verification_token_hash: null,
      email_verification_sent_at: null,
      password_reset_token_hash: null,
      password_reset_sent_at: null,
      password_reset_expires_at: null,
      password_reset_used_at: null,
      remember_token: null,
      last_login_at: null,
    };
  }
}

export default RegistrationModelBinder;
