
'use strict';

// app/Http/Controllers/Auth/RegisterController.js


import { createHash, randomBytes } from 'node:crypto';
import { AuthCrypto } from '#auth';
import { User } from '#models/User.js';

const EMAIL_VERIFICATION_TTL_HOURS = Number(process.env.EMAIL_VERIFICATION_TTL_HOURS || 24);
const PASSWORD_MIN_LENGTH = Number(process.env.AUTH_PASSWORD_MIN_LENGTH || 8);

function now() {
  return new Date();
}

function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

function normalizeEmail(value) {
  return User.normalizeEmail(value);
}

function cleanString(value) {
  return String(value || '').trim();
}

function bool(value) {
  if (value === true || value === false) return value;
  return ['1', 'true', 'yes', 'on', 'checked'].includes(String(value || '').trim().toLowerCase());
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

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function isJsonRequest(req) {
  const accept = String(req?.header?.('accept') || req?.headers?.accept || '');
  const requestedWith = String(req?.header?.('x-requested-with') || req?.headers?.['x-requested-with'] || '');
  return accept.includes('application/json') || requestedWith.toLowerCase() === 'xmlhttprequest';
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

function verifyUrl(req, token) {
  return `${appBaseUrl(req)}/auth/email/verify?token=${encodeURIComponent(token)}`;
}

function verificationExpired(sentAt) {
  if (!sentAt) return true;
  const time = new Date(sentAt).getTime();
  if (!Number.isFinite(time)) return true;
  return Date.now() - time > EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
}

function fieldErrors(payload) {
  const errors = {};
  const firstName = cleanString(bodyValue(payload, 'first_name', 'firstName'));
  const lastName = cleanString(bodyValue(payload, 'last_name', 'lastName'));
  const username = User.normalizeUsername(bodyValue(payload, 'username'));
  const email = normalizeEmail(bodyValue(payload, 'email'));
  const phone = User.normalizePhone(bodyValue(payload, 'phone', 'phone_number', 'phoneNumber'));
  const password = String(bodyValue(payload, 'password') || '');
  const passwordConfirmation = String(bodyValue(payload, 'password_confirmation', 'passwordConfirmation', 'confirm-password') || '');
  const terms = bool(bodyValue(payload, 'terms', 'termsAccepted'));

  if (!firstName || firstName.length < 2) errors.first_name = 'First name must be at least 2 characters.';
  if (!lastName || lastName.length < 2) errors.last_name = 'Last name must be at least 2 characters.';
  if (!username || username.length < 3) errors.username = 'Username must be at least 3 characters.';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Please enter a valid email address.';
  if (phone && phone.replace(/\D/g, '').length < 7) errors.phone = 'Please enter a valid phone number.';
  if (!password || password.length < PASSWORD_MIN_LENGTH) errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (password !== passwordConfirmation) errors.password_confirmation = 'Password confirmation does not match.';
  if (!terms) errors.terms = 'Please agree to the privacy policy and terms.';

  return { errors, values: { firstName, lastName, username, email, phone, password, terms } };
}

function verificationEmailHtml({ user, url }) {
  const name = user.get?.('first_name') || 'there';
  return `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#2f3349;max-width:620px;margin:auto;padding:24px">
      <h2 style="margin:0 0 12px">Verify your email address</h2>
      <p>Hi ${escapeHtml(name)},</p>
      <p>Thanks for creating your account. Please verify your email address to activate your account.</p>
      <p style="margin:28px 0">
        <a href="${escapeHtml(url)}" style="background:#7367f0;color:white;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block">Verify email</a>
      </p>
      <p>This link expires in ${EMAIL_VERIFICATION_TTL_HOURS} hours.</p>
      <p>If the button does not work, copy and paste this URL into your browser:</p>
      <p style="word-break:break-all"><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
    </div>`;
}

function verificationEmailText({ user, url }) {
  const name = user.get?.('first_name') || 'there';
  return `Hi ${name},\n\nThanks for creating your account. Verify your email address here:\n${url}\n\nThis link expires in ${EMAIL_VERIFICATION_TTL_HOURS} hours.`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function safePublicUser(user) {
  const json = user?.toJSON?.() || {};
  delete json.password_hash;
  delete json.email_verification_token_hash;
  delete json.remember_token;
  return json;
}

function appSecret() {
  return process.env.APP_KEY || process.env.RAWNODE_APP_KEY || 'rawnode_secret';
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

export class AuthRegisterController {
  static properties = ['mail', 'auth.hasher'];

  constructor(mail = null, hasher = null) {
    this.mail = mail;

    // Use the same app-level hasher as login/reset.
    this.crypto = hasher || makePasswordHasher();
  }

  async create(req, res) {
    return res.render('auth-register-cover');
  }

  async store(req, res) {
    try {
      const body = req.body || Object.create(null);
      const { errors, values } = fieldErrors(body);

      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ ok: false, message: 'Please fix the highlighted fields.', errors });
      }

      const [existingEmail, existingUsername] = await Promise.all([
        User.byEmail(values.email),
        User.byUsername(values.username),
      ]);

      if (existingEmail) errors.email = 'An account with this email already exists.';
      if (existingUsername) errors.username = 'This username is already taken.';

      if (Object.keys(errors).length > 0) {
        return res.status(409).json({ ok: false, message: 'Account already exists.', errors });
      }

      const token = randomToken(32);
      const tokenHash = sha256(token);
      const verificationUrl = verifyUrl(req, token);
      const passwordHash = await this.crypto.hash(values.password);

      const user = await User.create({
        first_name: values.firstName,
        last_name: values.lastName,
        username: values.username,
        email: values.email,
        phone: values.phone,
        password_hash: passwordHash,
        role: 'customer',
        status: 'pending',
        email_verified_at: null,
        email_verification_token_hash: tokenHash,
        email_verification_sent_at: now(),
      });

      const mailResult = await this.sendVerificationEmail(req, user, verificationUrl);

      return res.status(201).json({
        ok: true,
        message: mailResult.sent
          ? 'Account created. Please check your email to verify your account.'
          : 'Account created. We could not send the verification email yet; please use resend verification.',
        user: safePublicUser(user),
        verificationEmailSent: mailResult.sent,
        redirect: `/auth-verify-email-cover?email=${encodeURIComponent(values.email)}`,
        devVerificationUrl: this.shouldExposeDevVerificationUrl() ? verificationUrl : undefined,
      });
    } catch (err) {
      return res.status(Number(err?.statusCode) || 500).json({
        ok: false,
        message: err?.message || 'Could not create account.',
      });
    }
  }

  async verifyEmail(req, res) {
    try {
      const token = cleanString(queryValue(req, 'token'));

      if (!token) {
        return this.verificationResponse(req, res, 422, 'Invalid verification link.', false);
      }

      const tokenHash = sha256(token);
      const user = await User.query().where('email_verification_token_hash', tokenHash).first();

      if (!user) {
        return this.verificationResponse(req, res, 404, 'This verification link is invalid or has already been used.', false);
      }

      if (verificationExpired(user.get('email_verification_sent_at'))) {
        return this.verificationResponse(req, res, 410, 'This verification link has expired. Please request a new verification email.', false, user);
      }

      user.markEmailVerified();
      await user.save();

      return this.verificationResponse(req, res, 200, 'Email verified successfully. You can now sign in.', true, user);
    } catch (err) {
      return this.verificationResponse(req, res, Number(err?.statusCode) || 500, err?.message || 'Email verification failed.', false);
    }
  }

  async resendVerification(req, res) {
    try {
      const email = normalizeEmail(bodyValue(req.body || {}, 'email') || queryValue(req, 'email'));

      if (!email) return res.status(422).json({ ok: false, message: 'Email is required.', errors: { email: 'Email is required.' } });

      const user = await User.byEmail(email);

      if (!user) return res.status(404).json({ ok: false, message: 'No account was found for that email.' });
      if (user.get('email_verified_at')) return res.json({ ok: true, message: 'This email address is already verified.' });

      const token = randomToken(32);
      const verificationUrl = verifyUrl(req, token);

      user
        .set('email_verification_token_hash', sha256(token))
        .set('email_verification_sent_at', now());

      await user.save();

      const mailResult = await this.sendVerificationEmail(req, user, verificationUrl);

      return res.json({
        ok: true,
        message: mailResult.sent ? 'Verification email sent.' : 'Verification email could not be sent yet.',
        verificationEmailSent: mailResult.sent,
        devVerificationUrl: this.shouldExposeDevVerificationUrl() ? verificationUrl : undefined,
      });
    } catch (err) {
      return res.status(Number(err?.statusCode) || 500).json({
        ok: false,
        message: err?.message || 'Could not resend verification email.',
      });
    }
  }

  async sendVerificationEmail(req, user, url) {
    if (!this.mail || typeof this.mail.send !== 'function') {
      return { sent: false, reason: 'mail manager unavailable' };
    }

    try {
      await this.mail.send({
        to: user.get('email'),
        subject: 'Verify your email address',
        html: verificationEmailHtml({ user, url }),
        text: verificationEmailText({ user, url }),
        metadata: {
          type: 'email-verification',
          userId: String(user.get('_id')),
        },
      });

      return { sent: true };
    } catch (err) {
      console.warn('[AuthRegisterController] Verification email failed:', err?.message || err);
      return { sent: false, reason: err?.message || String(err) };
    }
  }

  verificationResponse(req, res, status, message, verified, user = null) {
    if (isJsonRequest(req)) {
      return res.status(status).json({
        ok: status >= 200 && status < 300,
        verified,
        message,
        user: user ? safePublicUser(user) : null,
      });
    }

    if (verified) {
      const redirectUrl = `/auth-login-cover?verified=1&message=${encodeURIComponent(message)}`;
      if (typeof res.redirect === 'function') return res.redirect(redirectUrl);
      res.status(302);
      res.header('Location', redirectUrl);
      return res.send('Redirecting...');
    }

    return res.status(status).render('auth-verify-email-cover', {
      status: verified ? 'success' : 'error',
      message,
      email: user?.get?.('email') || '',
    });
  }

  shouldExposeDevVerificationUrl() {
    const env = String(process.env.NODE_ENV || process.env.APP_ENV || 'development').toLowerCase();
    return env !== 'production' || String(process.env.MAIL_PROVIDER || '').toLowerCase() === 'debug';
  }
}

export default AuthRegisterController;