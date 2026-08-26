'use strict';

// app/Http/Controllers/Auth/PasswordResetController.js

import { createHash, randomBytes } from 'node:crypto';
import { AuthCrypto } from '#auth';
import { User } from '#models/User.js';
import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const PASSWORD_RESET_TTL_MINUTES = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 60);
const PASSWORD_MIN_LENGTH = Number(process.env.AUTH_PASSWORD_MIN_LENGTH || 8);
const RESET_SUCCESS_REDIRECT = process.env.AUTH_RESET_SUCCESS_REDIRECT || '/auth-login-cover?reset=1';

function now() {
  return new Date();
}

function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

function clean(value) {
  return String(value || '').trim();
}

function normalizeEmail(value) {
  return User.normalizeEmail(value);
}

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function queryValue(req, key, fallback = '') {
  if (req?.query && req.query[key] !== undefined) return req.query[key];

  try {
    const host = req?.headers?.host || 'localhost';
    const url = new URL(req?.url || '/', `http://${host}`);
    return url.searchParams.get(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function appBaseUrl(req) {
  const configured = process.env.APP_URL || process.env.RAWNODE_APP_URL;
  if (configured) return configured.replace(/\/+$/, '');

  const proto = String(
    req?.header?.('x-forwarded-proto') ||
    req?.headers?.['x-forwarded-proto'] ||
    req?.protocol ||
    'http'
  ).split(',')[0].trim() || 'http';

  const host = req?.header?.('host') || req?.headers?.host || 'localhost:3000';
  return `${proto}://${host}`;
}

function passwordResetUrl(req, token, email) {
  const url = new URL('/auth-reset-password-cover', appBaseUrl(req));
  url.searchParams.set('token', token);
  if (email) url.searchParams.set('email', email);
  return url.toString();
}

function resetExpired(expiresAt, sentAt) {
  if (expiresAt) {
    const t = new Date(expiresAt).getTime();
    return !Number.isFinite(t) || t <= Date.now();
  }

  if (!sentAt) return true;
  const t = new Date(sentAt).getTime();
  if (!Number.isFinite(t)) return true;

  return Date.now() - t > PASSWORD_RESET_TTL_MINUTES * 60 * 1000;
}

function appSecret() {
  return process.env.APP_KEY || process.env.RAWNODE_APP_KEY || 'rawnode_secret_change_me';
}

function passwordPepper() {
  return process.env.AUTH_PASSWORD_PEPPER || process.env.HASH_PEPPER || '';
}

function makePasswordHasher() {
  return new AuthCrypto({
    secret: appSecret(),
    pepper: passwordPepper(),
  });
}

function appName() {
  return process.env.APP_NAME || process.env.RAWNODE_APP_NAME || 'RawNode';
}

function mailgunDomain() {
  return clean(process.env.MAILGUN_DOMAIN || process.env.MG_DOMAIN || '');
}

function mailFromAddress() {
  const domain = mailgunDomain();
  return clean(
    process.env.AUTH_MAIL_FROM ||
    process.env.MAIL_FROM_ADDRESS ||
    process.env.MAIL_FROM ||
    (domain ? `no-reply@${domain}` : 'no-reply@localhost')
  );
}

function mailFromName() {
  return clean(
    process.env.AUTH_MAIL_FROM_NAME ||
    process.env.MAIL_FROM_NAME ||
    appName()
  );
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function userDisplayName(user) {
  const direct = user?.get?.('name');
  if (direct) return direct;

  return [user?.get?.('first_name'), user?.get?.('last_name')]
    .map((part) => clean(part))
    .filter(Boolean)
    .join(' ') || user?.get?.('email') || 'there';
}

function resetEmailHtml({ user, url }) {
  const name = userDisplayName(user);
  const ttl = PASSWORD_RESET_TTL_MINUTES;

  return `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#2f3349;max-width:620px;margin:auto;padding:24px">
      <h2 style="margin:0 0 12px">Reset your ${escapeHtml(appName())} password</h2>
      <p>Hi ${escapeHtml(name)},</p>
      <p>We received a request to reset your password. Click the button below to choose a new one.</p>
      <p style="margin:28px 0">
        <a href="${escapeHtml(url)}" style="background:#7367f0;color:white;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block">Reset password</a>
      </p>
      <p>This link expires in ${ttl} minutes.</p>
      <p>If you did not request this, you can ignore this email.</p>
      <p>If the button does not work, copy and paste this URL into your browser:</p>
      <p style="word-break:break-all"><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
    </div>`;
}

function resetEmailText({ user, url }) {
  const name = userDisplayName(user);
  return `Hi ${name},\n\nWe received a request to reset your ${appName()} password.\n\nReset your password here:\n${url}\n\nThis link expires in ${PASSWORD_RESET_TTL_MINUTES} minutes.\n\nIf you did not request this, you can ignore this email.`;
}

let rawNodeMailPromise = null;
let mailgunProviderEventsAttached = false;

async function rawNodeEmail() {
  if (!rawNodeMailPromise) {
    rawNodeMailPromise = import('#mail').then((mod) => {
      const api = mod.default || mod;
      if (!api?.Email) throw new Error('RawNode #mail did not export Email.');
      return api.Email;
    });
  }

  return rawNodeMailPromise;
}

async function rawNodeMailgunProvider() {
  const Email = await rawNodeEmail();
  const provider = Email.providers?.mailgun;

  if (!provider) {
    throw new Error('Mailgun provider is not available from #mail. Check MAILGUN_DOMAIN and MAILGUN_API_KEY.');
  }

  if (!mailgunProviderEventsAttached && typeof provider.on === 'function') {
    mailgunProviderEventsAttached = true;

    provider.on('error', (err) => {
      console.error('[mailgun provider event]', {
        message: err?.message,
        name: err?.name,
        code: err?.code,
        endpoint: err?.endpoint,
        providerMessage: err?.providerMessage,
        body: err?.body,
      });
    });
  }

  return { Email, provider };
}

function safeMailgunDiagnostics(provider) {
  try {
    if (typeof provider?.diagnostics === 'function') return provider.diagnostics();
    return {
      domain: provider?._domain,
      base: provider?._base,
      region: provider?._region,
      apiKeyLoaded: Boolean(provider?._apiKey),
      endpoint: provider?._base && provider?._domain
        ? `${provider._base}/${encodeURIComponent(provider._domain)}/messages`
        : undefined,
    };
  } catch {
    return null;
  }
}

function shouldExposeDevResetUrl() {
  const env = clean(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  return env !== 'production' && process.env.AUTH_EXPOSE_DEV_RESET_URL !== 'false';
}

function shouldFailLoudOnMailFailure() {
  const explicit = clean(process.env.PASSWORD_RESET_FAIL_LOUD || '').toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(explicit)) return true;
  if (['0', 'false', 'no', 'off'].includes(explicit)) return false;

  const env = clean(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  return env !== 'production';
}

function genericForgotMessage() {
  return 'If an account exists for that email, a password reset link has been sent.';
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function resetFieldErrors(payload) {
  const token = clean(bodyValue(payload, 'token'));
  const email = normalizeEmail(bodyValue(payload, 'email'));
  const password = String(bodyValue(payload, 'password') || '');
  const passwordConfirmation = String(bodyValue(payload, 'password_confirmation', 'passwordConfirmation', 'confirm-password') || '');

  const errors = {};
  if (!token) errors.token = 'The reset token is missing.';
  if (email && !validateEmail(email)) errors.email = 'Please enter a valid email address.';
  if (!password || password.length < PASSWORD_MIN_LENGTH) errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (password !== passwordConfirmation) errors.password_confirmation = 'Password confirmation does not match.';

  return { errors, values: { token, email, password } };
}

export default class PasswordResetController {
  static properties = ['auth.hasher'];

  constructor(hasher = null) {
    // Use the exact same app-level hasher as login/AuthServiceProvider.
    // Fallback keeps standalone/controller tests working.
    this.crypto = hasher || makePasswordHasher();
  }

  async create(req, res) {
    return res.render('auth-forgot-password-cover');
  }

  async edit(req, res) {
    return res.render('auth-reset-password-cover');
  }

  async sendResetLink(req, res) {
    try {
      const email = normalizeEmail(bodyValue(req.body || {}, 'email') || queryValue(req, 'email'));

      if (!email || !validateEmail(email)) {
        return res.status(422).json({
          ok: false,
          message: 'Please enter a valid email address.',
          errors: { email: 'Please enter a valid email address.' },
        });
      }

      const user = await User.byEmail(email);

      // Do not reveal whether the account exists.
      if (!user) {
        return res.json({ ok: true, message: genericForgotMessage() });
      }

      const token = randomToken(32);
      const url = passwordResetUrl(req, token, email);
      const sentAt = now();
      const expiresAt = new Date(sentAt.getTime() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

      user
        .set('password_reset_token_hash', sha256(token))
        .set('password_reset_sent_at', sentAt)
        .set('password_reset_expires_at', expiresAt)
        .set('password_reset_used_at', null);

      await user.save();

      const mailResult = await this.sendPasswordResetEmail(user, url);

      if (!mailResult.sent && shouldFailLoudOnMailFailure()) {
        return res.status(502).json({
          ok: false,
          message: 'Password reset token was created, but Mailgun did not send the reset email.',
          mailProvider: 'mailgun',
          mailReason: mailResult.reason,
          mailDiagnostics: mailResult.diagnostics,
          devResetUrl: shouldExposeDevResetUrl() ? url : undefined,
        });
      }

      return res.json({
        ok: true,
        message: genericForgotMessage(),
        mailProvider: 'mailgun',
        resetEmailSent: mailResult.sent,
        devResetUrl: shouldExposeDevResetUrl() ? url : undefined,
      });
    } catch (err) {
      return res.status(Number(err?.statusCode) || 500).json({
        ok: false,
        message: err?.message || 'Could not send password reset link.',
      });
    }
  }

  async reset(req, res) {
    try {
      const { errors, values } = resetFieldErrors(req.body || {});

      if (Object.keys(errors).length > 0) {
        return res.status(422).json({
          ok: false,
          message: 'Please fix the highlighted fields.',
          errors,
        });
      }

      const tokenHash = sha256(values.token);
      let user = await User.query().where('password_reset_token_hash', tokenHash).first();

      if (!user) {
        return res.status(422).json({
          ok: false,
          code: 'INVALID_RESET_TOKEN',
          message: 'This password reset link is invalid or has already been used.',
        });
      }

      if (values.email && user.get('email') !== values.email) {
        return res.status(422).json({
          ok: false,
          code: 'INVALID_RESET_EMAIL',
          message: 'This password reset link does not match that email address.',
          errors: { email: 'This email does not match the reset token.' },
        });
      }

      if (resetExpired(user.get('password_reset_expires_at'), user.get('password_reset_sent_at'))) {
        return res.status(410).json({
          ok: false,
          code: 'RESET_TOKEN_EXPIRED',
          message: 'This password reset link has expired. Please request a new one.',
          redirect: '/auth-forgot-password-cover',
        });
      }

      const passwordHash = await this.crypto.hash(values.password);

      user
        .set('password_hash', passwordHash)
        .set('password_reset_token_hash', null)
        .set('password_reset_sent_at', null)
        .set('password_reset_expires_at', null)
        .set('password_reset_used_at', now())
        .set('remember_token', null);

      await user.save();

      return res.json({
        ok: true,
        message: 'Your password has been reset. You can now sign in.',
        redirect: RESET_SUCCESS_REDIRECT,
      });
    } catch (err) {
      return res.status(Number(err?.statusCode) || 500).json({
        ok: false,
        message: err?.message || 'Could not reset password.',
      });
    }
  }

  async sendPasswordResetEmail(user, url) {
    try {
      const { Email, provider } = await rawNodeMailgunProvider();
      const diagnostics = safeMailgunDiagnostics(provider);

      console.log('[PasswordResetController] Sending password reset email via Mailgun:', {
        to: user.get('email'),
        from: mailFromAddress(),
        domain: diagnostics?.domain,
        region: diagnostics?.region,
        endpoint: diagnostics?.endpoint,
        apiKeyLoaded: diagnostics?.apiKeyLoaded,
      });

      const result = await Email
        .using('mailgun')
        .from(mailFromAddress(), mailFromName())
        .to(user.get('email'), { name: userDisplayName(user) })
        .subject(`Reset your ${appName()} password`)
        .html(resetEmailHtml({ user, url }))
        .text(resetEmailText({ user, url }))
        .send({ provider: 'mailgun' });

      console.log('[PasswordResetController] Mailgun password reset email sent:', result);

      return { sent: true, provider: 'mailgun', result, diagnostics };
    } catch (err) {
      console.error('[PasswordResetController] Mailgun password reset email failed:', {
        message: err?.message,
        name: err?.name,
        code: err?.code,
        transient: err?.transient,
        endpoint: err?.endpoint,
        domain: err?.domain,
        region: err?.region,
        base: err?.base,
        providerMessage: err?.providerMessage,
        body: err?.body,
      });

      return {
        sent: false,
        provider: 'mailgun',
        reason: err?.message || String(err),
        transient: !!err?.transient,
        diagnostics: null,
      };
    }
  }
}

export { PasswordResetController };