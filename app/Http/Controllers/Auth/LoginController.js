'use strict';

// app/Http/Controllers/Auth/LoginController.js

import { AuthCrypto } from '#auth';
import { User } from '#models/User.js';
import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const LOGIN_SESSION_KEY = process.env.AUTH_SESSION_KEY || 'login_web';
// const HOME_URL = process.env.AUTH_HOME_ROUTE || process.env.AUTH_REDIRECT_AFTER_LOGIN || '/app-ecommerce-dashboard';
const HOME_URL = process.env.AUTH_HOME_ROUTE || process.env.AUTH_REDIRECT_AFTER_LOGIN || '/';
const LOGIN_URL = '/auth-login-cover';
const VERIFY_EMAIL_URL = '/auth-verify-email-cover';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'checked']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'unchecked']);

function clean(value) {
  return String(value ?? '').trim();
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  const text = clean(value).toLowerCase();
  if (TRUE.has(text)) return true;
  if (FALSE.has(text)) return false;
  return fallback;
}

function envBool(name, fallback = false) {
  return bool(process.env[name], fallback);
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(value).toLowerCase());
}

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function header(req, name, fallback = '') {
  const lower = String(name).toLowerCase();
  return req?.header?.(lower) || req?.header?.(name) || req?.headers?.[lower] || fallback;
}

// function requestIp(req) {
//   return clean(header(req, 'x-forwarded-for')).split(',')[0].trim() || req?.socket?.remoteAddress || req?.ip || '';
// }

function normalizeIp(value) {
  const candidate = Array.isArray(value) ? value[0] : value;

  if (typeof candidate !== 'string' && typeof candidate !== 'number') return '';

  const ip = clean(candidate).split(',', 1)[0].trim();
  if (!ip) return '';

  // Normalize IPv4-mapped IPv6 addresses and remove an IPv6 zone identifier.
  return ip.replace(/^::ffff:/i, '').split('%', 1)[0];
}

function requestIp(req) {
  let frameworkIp = null;

  try {
    frameworkIp = typeof req?.ip === 'function' ? req.ip() : req?.ip;
  } catch {
    frameworkIp = null;
  }

  // RawNode's TrustedProxyMiddleware writes the validated proxy result to
  // `clientIp`. Do not trust X-Forwarded-For directly in application code.
  const candidates = [
    req?.clientIp,
    frameworkIp,
    req?.raw?.socket?.remoteAddress,
    req?.socket?.remoteAddress,
    req?.connection?.remoteAddress,
  ];

  for (const candidate of candidates) {
    const ip = normalizeIp(candidate);
    if (ip) return ip;
  }

  return '';
}

function userAgent(req) {
  return clean(header(req, 'user-agent'));
}

function wantsJson(req) {
  const accept = clean(header(req, 'accept')).toLowerCase();
  const requestedWith = clean(header(req, 'x-requested-with')).toLowerCase();
  return accept.includes('application/json') || requestedWith === 'xmlhttprequest';
}

function appSecret() {
  return process.env.APP_KEY || process.env.RAWNODE_APP_KEY || 'rawnode_secret_change_me';
}

function passwordPepper() {
  return process.env.AUTH_PASSWORD_PEPPER || process.env.HASH_PEPPER || '';
}

function userId(user) {
  const id = user?.get?.('_id') ?? user?._id ?? user?.id ?? user?.get?.('id');
  return id == null ? '' : String(id);
}

function userValue(user, key, fallback = undefined) {
  if (!user) return fallback;
  if (typeof user.get === 'function') {
    const v = user.get(key);
    return v === undefined ? fallback : v;
  }
  return user[key] === undefined ? fallback : user[key];
}

function publicUser(user) {
  const json = user?.toJSON?.() || { ...user };
  delete json.password_hash;
  delete json.password;
  delete json.email_verification_token_hash;
  delete json.remember_token;
  return json;
}

function normalizeIdentifier(value) {
  const raw = clean(value);
  if (isEmail(raw)) return User.normalizeEmail(raw);
  return User.normalizeUsername(raw);
}

async function findUserByLogin(identifier) {
  const login = clean(identifier);
  if (!login) return null;
  if (isEmail(login)) return User.byEmail(login);
  return User.byUsername(login);
}

function makePasswordHasher() {
  return new AuthCrypto({
    secret: appSecret(),
    pepper: passwordPepper(),
  });
}

function makeLegacyUnpepperedHasher() {
  return new AuthCrypto({
    secret: appSecret(),
    pepper: '',
  });
}

function emailVerified(user) {
  return !!userValue(user, 'email_verified_at', null);
}

function userStatus(user) {
  return clean(userValue(user, 'status', 'active')).toLowerCase() || 'active';
}

function loginErrors(payload) {
  const errors = {};
  const login = normalizeIdentifier(bodyValue(payload, 'login', 'email', 'email-username', 'email_username', 'username'));
  const password = String(bodyValue(payload, 'password') || '');

  if (!login) errors.login = 'Please enter your email or username.';
  if (!password) errors.password = 'Please enter your password.';

  return { errors, values: { login, password, remember: bool(bodyValue(payload, 'remember', 'remember_me', 'remember-me'), false) } };
}

export default class AuthLoginController {
  static properties = ['auth', 'auth.hasher'];

  constructor(auth = null, hasher = null) {
    this.auth = auth;

    // Primary app/container hasher.
    this.hasher = hasher || makePasswordHasher();

    // Compatibility: if the container hasher was booted without HASH_PEPPER,
    // still verify reset/register hashes created by direct controllers that use HASH_PEPPER.
    this.pepperedHasher = makePasswordHasher();

    // Compatibility for older accounts created without any pepper.
    this.legacyHasher = makeLegacyUnpepperedHasher();
  }

  // async create(req, res) {
  //   return this.auth?.check ? res.redirect('/') : res.render('auth-login-cover');
  // }

    async create(req, res) {
    const context = {
      req,
      request: req,
      res,
      response: res,
      session: req?.session || null,
    };

    let authenticated = !!req?.user;

    if (!authenticated && req?.auth && typeof req.auth.check === 'function') {
      try {
        authenticated = !!(await req.auth.check());
      } catch {
        authenticated = false;
      }
    }

    if (!authenticated && this.auth && typeof this.auth.check === 'function') {
      try {
        authenticated = !!(await this.auth.check(context, 'web'));
      } catch {
        authenticated = false;
      }
    }

    if (!authenticated && req?.session) {
      const sessionUserId =
        req.session.get?.('user_id') ??
        req.session.get?.(LOGIN_SESSION_KEY) ??
        req.session.user_id ??
        req.session[LOGIN_SESSION_KEY] ??
        null;

      authenticated = !!sessionUserId;
    }

    if (authenticated) {
      const redirectTo = HOME_URL;

      if (wantsJson(req)) {
        return res.status(409).json({
          ok: false,
          code: 'ALREADY_AUTHENTICATED',
          message: 'You are already signed in.',
          redirect: redirectTo,
        });
      }

      return res.redirect?.(redirectTo) || res.status(302).header('Location', redirectTo).send('');
    }

    return res.render('auth-login-cover');
  }

  async store(req, res) {
    const started = Date.now();

    try {
      const body = req.body || Object.create(null);
      const { errors, values } = loginErrors(body);

      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ ok: false, message: 'Please fix the highlighted fields.', errors });
      }

      const user = await findUserByLogin(values.login);

      if (!user) {
        return this.invalid(res);
      }

      const storedHash = userValue(user, 'password_hash', userValue(user, 'password', null));
      const verified = await this.verifyPassword(values.password, storedHash, user);

      if (!verified) {
        return this.invalid(res);
      }

      const status = userStatus(user);

      if (status === 'disabled' || status === 'blocked' || status === 'locked') {
        return res.status(403).json({
          ok: false,
          code: 'ACCOUNT_DISABLED',
          message: 'This account is not available. Please contact support.',
        });
      }

      const requireVerified = envBool('AUTH_REQUIRE_EMAIL_VERIFIED', true);

      if (requireVerified && !emailVerified(user)) {
        return res.status(403).json({
          ok: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before signing in.',
          redirect: `${VERIFY_EMAIL_URL}?email=${encodeURIComponent(userValue(user, 'email', ''))}`,
          resendUrl: '/auth/email/verification-notification',
          email: userValue(user, 'email', ''),
        });
      }

      await this.establishLogin(req, res, user, values.remember);

      // Login telemetry is best-effort. A malformed request adapter or a
// persistence failure must never turn an established login into a 500.
try {
  const loginTimestamp = new Date();
  const loginMetadata = {
    last_login_at: loginTimestamp,
    last_login_ip: requestIp(req).slice(0, 64),
    last_login_user_agent: userAgent(req).slice(0, 300),
  };

  // Preserve the timestamp behavior that Model.save() previously supplied,
  // while avoiding a full-document validation/write for telemetry fields.
  if (User.timestamps) loginMetadata[User.updatedAt || 'updatedAt'] = loginTimestamp;

  if (typeof user.set === 'function') {
    for (const [field, value] of Object.entries(loginMetadata)) user.set(field, value);
  }

  const identity = userValue(user, '_id', null);
  if (!identity) throw new Error('Cannot update login metadata without user._id.');

  if (typeof User.updateOne === 'function') {
    await User.updateOne({ _id: identity }, { $set: loginMetadata });
  } else if (typeof user.save === 'function') {
    // Compatibility fallback for older RawMongo model builds.
    await user.save({ validate: false });
  }
} catch (err) {
  console.warn(
    '[AuthLoginController] Could not update last login metadata:',
    err?.message || err,
  );
}

      // const loginTimestamp = new Date();
      // const loginMetadata = {
      //   last_login_at: loginTimestamp,
      //   last_login_ip: requestIp(req).slice(0, 64),
      //   last_login_user_agent: userAgent(req).slice(0, 300),
      // };

      // // Preserve the timestamp behavior that Model.save() previously supplied,
      // // while avoiding a full-document validation/write for telemetry fields.
      // if (User.timestamps) loginMetadata[User.updatedAt || 'updatedAt'] = loginTimestamp;

      // if (typeof user.set === 'function') {
      //   for (const [field, value] of Object.entries(loginMetadata)) user.set(field, value);
      // }

      // try {
      //   const identity = userValue(user, '_id', null);
      //   if (!identity) throw new Error('Cannot update login metadata without user._id.');

      //   if (typeof User.updateOne === 'function') {
      //     await User.updateOne({ _id: identity }, { $set: loginMetadata });
      //   } else if (typeof user.save === 'function') {
      //     // Compatibility fallback for older RawMongo model builds.
      //     await user.save({ validate: false });
      //   }
      // } catch (err) {
      //   console.warn('[AuthLoginController] Could not update last login metadata:', err?.message || err);
      // }

      return res.status(200).json({
        ok: true,
        message: 'Signed in successfully.',
        user: publicUser(user),
        redirect: '/' || clean(body.redirect || body.intended || '') || HOME_URL,
        remember: values.remember,
        durationMs: Date.now() - started,
      });
    } catch (err) {
      const status = Number(err?.statusCode || err?.status || 500);
      return res.status(status >= 400 && status <= 599 ? status : 500).json({
        ok: false,
        message: err?.message || 'Could not sign in.',
      });
    }
  }

  async logout(req, res) {
    try {
      if (this.auth && typeof this.auth.logout === 'function') {
        try {
          await this.auth.logout({ req, res, request: req, response: res, session: req.session }, 'web');
        } catch (err) {
          console.warn('[AuthLoginController] Auth manager logout fallback:', err?.message || err);
        }
      }

      if (req.session) {
        if (typeof req.session.forget === 'function') {
          req.session.forget(LOGIN_SESSION_KEY).forget('user_id').forget('auth.user_id').forget('auth.guard');
        } else {
          delete req.session[LOGIN_SESSION_KEY];
          delete req.session.user_id;
        }

        if (typeof req.session.invalidate === 'function') await req.session.invalidate();
        else if (typeof req.session.destroy === 'function') await req.session.destroy();
        else if (typeof req.session.save === 'function') await req.session.save();
      }

      if (wantsJson(req)) {
        return res.json({ ok: true, message: 'Signed out successfully.', redirect: LOGIN_URL });
      }

      return res.redirect?.(LOGIN_URL) || res.status(302).header('Location', LOGIN_URL).send('');
    } catch (err) {
      return res.status(Number(err?.statusCode) || 500).json({ ok: false, message: err?.message || 'Could not sign out.' });
    }
  }

  invalid(res) {
    return res.status(401).json({
      ok: false,
      code: 'INVALID_CREDENTIALS',
      message: 'These credentials do not match our records.',
      errors: {
        login: 'Invalid credentials.',
        password: 'Invalid credentials.',
      },
    });
  }

  async verifyPassword(password, storedHash, user) {
    if (!storedHash) return false;

    if (this.hasher && typeof this.hasher.verify === 'function') {
      const ok = await this.hasher.verify(password, storedHash);
      if (ok) {
        await this.rehashIfNeeded(password, storedHash, user);
        return true;
      }
    }

    // Compatibility path for password reset/register hashes created with HASH_PEPPER
    // while the injected auth.hasher was booted without AUTH_PASSWORD_PEPPER.
    if (this.pepperedHasher && this.pepperedHasher !== this.hasher && typeof this.pepperedHasher.verify === 'function') {
      const pepperedOk = await this.pepperedHasher.verify(password, storedHash);
      if (pepperedOk) return true;
    }

    // Compatibility path for accounts created by older RegisterController code
    // that hashed without AUTH_PASSWORD_PEPPER / HASH_PEPPER.
    if (this.legacyHasher && typeof this.legacyHasher.verify === 'function') {
      const legacyOk = await this.legacyHasher.verify(password, storedHash);
      if (legacyOk) {
        await this.rehashPassword(password, user);
        return true;
      }
    }

    return false;
  }

  async rehashIfNeeded(password, storedHash, user) {
    if (!this.hasher || typeof this.hasher.needsRehash !== 'function') return;
    if (!this.hasher.needsRehash(storedHash)) return;
    await this.rehashPassword(password, user);
  }

  async rehashPassword(password, user) {
    if (!user || !this.hasher || typeof this.hasher.hash !== 'function') return;
    const next = await this.hasher.hash(password);
    user.set?.('password_hash', next);
    if (typeof user.save === 'function') await user.save();
  }

  async establishLogin(req, res, user, remember) {
    const id = userId(user);
    if (!id) throw Object.assign(new Error('User id is missing.'), { statusCode: 500 });

    let loggedInViaAuthManager = false;

    if (this.auth && typeof this.auth.login === 'function') {
      try {
        await this.auth.login(
          { req, res, request: req, response: res, session: req.session },
          { ...publicUser(user), id, _id: userValue(user, '_id', id) },
          { guard: 'web', remember }
        );
        loggedInViaAuthManager = true;
      } catch (err) {
        console.warn('[AuthLoginController] Auth manager login fallback:', err?.message || err);
      }
    }

    if (!req.session) {
      if (loggedInViaAuthManager) return;
      throw Object.assign(new Error('Session middleware is not available. Register the SessionServiceProvider and ensure the login route uses session middleware.'), { statusCode: 500 });
    }

    // Keep explicit session keys for compatibility with existing middleware and SessionGuard.
    if (!loggedInViaAuthManager && typeof req.session.regenerate === 'function') {
      await req.session.regenerate();
    }

    if (typeof req.session.set === 'function') {
      req.session
        .set(LOGIN_SESSION_KEY, id)
        .set('user_id', id)
        .set('auth.user_id', id)
        .set('auth.guard', 'web');
    } else {
      req.session[LOGIN_SESSION_KEY] = id;
      req.session.user_id = id;
      req.session.auth = { ...(req.session.auth || {}), user_id: id, guard: 'web' };
    }

    if (typeof req.session.save === 'function') await req.session.save();
  }
}

export { AuthLoginController };