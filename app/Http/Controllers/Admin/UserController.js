// app/Http/Controllers/Admin/UserController.js

import { randomBytes } from 'node:crypto';
import { AuthCrypto } from '#auth';
import { User } from '#models/User.js';

const PASSWORD_MIN_LENGTH = Number(process.env.AUTH_PASSWORD_MIN_LENGTH || 8);
const HOME_URL = '/app-user-list';
const TRUE = new Set(['1', 'true', 'yes', 'on', 'checked']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'unchecked']);

function clean(value) {
  return String(value ?? '').trim();
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === 1 || value === 0) return !!value;

  const text = clean(value).toLowerCase();
  if (TRUE.has(text)) return true;
  if (FALSE.has(text)) return false;

  return fallback;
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

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function queryValue(req, key, fallback = '') {
  if (req?.query && req.query[key] !== undefined) return req.query[key];

  try {
    const host = req?.headers?.host || 'localhost:3000';
    const url = new URL(req?.url || '/', `http://${host}`);
    return url.searchParams.get(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
}

function statusCode(error, fallback = 500) {
  const status = Number(error?.statusCode ?? error?.status ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function modelValue(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }
  return model[key] === undefined ? fallback : model[key];
}

function modelId(model) {
  const id = modelValue(model, '_id', modelValue(model, 'id', null));
  return id == null ? '' : String(id);
}

function publicUser(user) {
  const json = user?.toJSON?.() || { ...user };

  delete json.password;
  delete json.password_hash;
  delete json.email_verification_token_hash;
  delete json.password_reset_token_hash;
  delete json.remember_token;

  json.id = modelId(user);
  return json;
}

function splitFullName(fullName) {
  const parts = clean(fullName).split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function normalizeRole(value) {
  const role = clean(value).toLowerCase();

  if (role === 'admin') return 'admin';
  if (role === 'staff' || role === 'employee' || role === 'editor' || role === 'author' || role === 'maintainer') return 'staff';

  return 'customer';
}

function roleLabel(role) {
  const value = normalizeRole(role);
  if (value === 'admin') return 'Admin';
  if (value === 'staff') return 'Staff';
  return 'Customer';
}

function roleBadgeClass(role) {
  const value = normalizeRole(role);
  if (value === 'admin') return 'bg-label-danger';
  if (value === 'staff') return 'bg-label-info';
  return 'bg-label-primary';
}

function normalizeStatus(value) {
  const status = clean(value).toLowerCase();

  if (status === 'active' || status === 'enabled' || status === 'verified') return 'active';
  if (status === 'disabled' || status === 'inactive' || status === 'blocked' || status === 'locked') return 'disabled';

  return 'pending';
}

function statusLabel(status) {
  const value = normalizeStatus(status);
  if (value === 'active') return 'Active';
  if (value === 'disabled') return 'Disabled';
  return 'Pending';
}

function statusBadgeClass(status) {
  const value = normalizeStatus(status);
  if (value === 'active') return 'bg-label-success';
  if (value === 'disabled') return 'bg-label-secondary';
  return 'bg-label-warning';
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(value).toLowerCase());
}

function randomPassword() {
  return randomBytes(12).toString('base64url');
}

function userRow(user) {
  const json = publicUser(user);
  const id = json.id;
  const firstName = modelValue(user, 'first_name', '');
  const lastName = modelValue(user, 'last_name', '');
  const name = modelValue(user, 'name', '') || [firstName, lastName].filter(Boolean).join(' ') || modelValue(user, 'email', 'User');
  const username = modelValue(user, 'username', '');
  const email = modelValue(user, 'email', '');
  const role = normalizeRole(modelValue(user, 'role', 'customer'));
  const status = normalizeStatus(modelValue(user, 'status', 'pending'));
  const verified = !!modelValue(user, 'email_verified_at', null);

  return {
    ...json,
    id,
    full_name: name,
    first_name: firstName,
    last_name: lastName,
    username,
    email,
    phone: modelValue(user, 'phone', ''),
    role,
    role_label: roleLabel(role),
    role_class: roleBadgeClass(role),
    status,
    status_label: statusLabel(status),
    status_class: statusBadgeClass(status),
    email_verified: verified,
    verified_label: verified ? 'Verified' : 'Unverified',
    verified_class: verified ? 'bg-label-success' : 'bg-label-warning',
    current_plan: roleLabel(role),
    billing: verified ? 'Verified Email' : 'Pending Email',
    avatar: modelValue(user, 'avatar', ''),
    createdAt: modelValue(user, 'createdAt', null),
    updatedAt: modelValue(user, 'updatedAt', null),
    last_login_at: modelValue(user, 'last_login_at', null),
    view_url: `/app-user-view-account?id=${encodeURIComponent(id)}`,
  };
}

function userSummary(users) {
  const summary = {
    total: users.length,
    active: 0,
    pending: 0,
    disabled: 0,
    verified: 0,
    staff: 0,
    admins: 0,
    customers: 0,
  };

  for (const user of users) {
    const status = normalizeStatus(modelValue(user, 'status', 'pending'));
    const role = normalizeRole(modelValue(user, 'role', 'customer'));

    if (status === 'active') summary.active += 1;
    else if (status === 'disabled') summary.disabled += 1;
    else summary.pending += 1;

    if (modelValue(user, 'email_verified_at', null)) summary.verified += 1;
    if (role === 'admin') summary.admins += 1;
    else if (role === 'staff') summary.staff += 1;
    else summary.customers += 1;
  }

  return summary;
}

function rowMatchesSearch(row, search) {
  const q = clean(search).toLowerCase();
  if (!q) return true;

  return [row.full_name, row.username, row.email, row.phone, row.role_label, row.status_label]
    .some((value) => String(value || '').toLowerCase().includes(q));
}

function validateUserPayload(payload, { updating = false } = {}) {
  const fullName = bodyValue(payload, 'full_name', 'name', 'userFullname');
  const split = splitFullName(fullName);

  const firstName = clean(bodyValue(payload, 'first_name', 'firstName')) || split.firstName;
  const lastName = clean(bodyValue(payload, 'last_name', 'lastName')) || split.lastName;
  const email = User.normalizeEmail(bodyValue(payload, 'email', 'userEmail'));
  const usernameInput = bodyValue(payload, 'username', 'userName');
  const username = User.normalizeUsername(usernameInput || email.split('@')[0] || firstName);
  const phone = User.normalizePhone(bodyValue(payload, 'phone', 'userContact', 'phone_number'));
  const role = normalizeRole(bodyValue(payload, 'role', 'userRole'));
  const status = normalizeStatus(bodyValue(payload, 'status', 'userStatus'));
  const emailVerified = bool(bodyValue(payload, 'email_verified', 'emailVerified', 'verified'), status === 'active');
  const password = String(bodyValue(payload, 'password', 'userPassword') || '');

  const errors = {};

  if (!firstName) errors.first_name = 'First name is required.';
  if (!lastName) errors.last_name = 'Last name is required.';
  if (!email) errors.email = 'Email is required.';
  else if (!isEmail(email)) errors.email = 'Please enter a valid email address.';
  if (!username) errors.username = 'Username is required.';

  if (!updating || password) {
    if (!password) errors.password = 'Password is required.';
    else if (password.length < PASSWORD_MIN_LENGTH) errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  return {
    errors,
    values: {
      firstName,
      lastName,
      username,
      email,
      phone,
      role,
      status,
      emailVerified,
      password,
    },
  };
}

export default class UserController {
  static properties = ['auth.hasher', 'access'];

  constructor(hasher = null, access = null) {
    this.hasher = hasher || makePasswordHasher();
    this.access = access || globalThis.RawNodeAccess || null;
  }

  async syncAccessRole(user, role) {
    const access = this.access || globalThis.RawNodeAccess;

    if (!access || typeof access.syncRoles !== 'function' || !user) return;

    const normalized = normalizeRole(role);

    try {
      await access.syncRoles(user, [normalized], { guard: 'web' });
    } catch (err) {
      console.warn('[UserController] Could not sync Access role:', err?.message || err);
    }
  }
  async index(req, res) {
    return res.render('app-user-list');
  }

  async datatable(req, res) {
    try {
      const role = clean(queryValue(req, 'role')).toLowerCase();
      const status = clean(queryValue(req, 'status')).toLowerCase();
      const verifiedFilter = clean(queryValue(req, 'verified')).toLowerCase();
      const search = clean(queryValue(req, 'search') || queryValue(req, 'q') || queryValue(req, 'search[value]'));

      const users = await User.query().latest('createdAt').get();
      const allRows = users.map(userRow);

      let rows = allRows;
      if (role) rows = rows.filter((row) => row.role === normalizeRole(role));
      if (status) rows = rows.filter((row) => row.status === normalizeStatus(status));
      if (verifiedFilter === 'verified') rows = rows.filter((row) => row.email_verified);
      if (verifiedFilter === 'unverified') rows = rows.filter((row) => !row.email_verified);
      if (search) rows = rows.filter((row) => rowMatchesSearch(row, search));

      return res.json({
        ok: true,
        data: rows,
        recordsTotal: allRows.length,
        recordsFiltered: rows.length,
        summary: userSummary(users),
      });
    } catch (err) {
      return res.status(statusCode(err)).json({
        ok: false,
        message: err?.message || 'Could not load users.',
      });
    }
  }

  async show(req, res) {
    try {
      const user = await User.find(paramValue(req, 'id'));
      if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

      return res.json({ ok: true, user: userRow(user) });
    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not load user.' });
    }
  }

  async store(req, res) {
    try {
      const payload = req.body || Object.create(null);
      const { errors, values } = validateUserPayload(payload);

      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ ok: false, message: 'Please fix the highlighted fields.', errors });
      }

      const [existingEmail, existingUsername] = await Promise.all([
        User.byEmail(values.email),
        User.byUsername(values.username),
      ]);

      if (existingEmail) errors.email = 'A user with this email already exists.';
      if (existingUsername) errors.username = 'This username is already taken.';

      if (Object.keys(errors).length > 0) {
        return res.status(409).json({ ok: false, message: 'User already exists.', errors });
      }

      const passwordHash = await this.hasher.hash(values.password || randomPassword());
      const now = new Date();

      const user = await User.create({
        first_name: values.firstName,
        last_name: values.lastName,
        username: values.username,
        email: values.email,
        phone: values.phone,
        password_hash: passwordHash,
        role: values.role,
        status: values.status,
        email_verified_at: values.emailVerified ? now : null,
        email_verification_token_hash: null,
        email_verification_sent_at: null,
      });

      await this.syncAccessRole(user, values.role);

      return res.status(201).json({
        ok: true,
        message: 'User created successfully.',
        user: userRow(user),
        redirect: HOME_URL,
      });
    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not create user.' });
    }
  }

  async update(req, res) {
    try {
      const user = await User.find(paramValue(req, 'id'));
      if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

      const payload = req.body || Object.create(null);
      const { errors, values } = validateUserPayload(payload, { updating: true });

      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ ok: false, message: 'Please fix the highlighted fields.', errors });
      }

      const id = modelId(user);
      const [existingEmail, existingUsername] = await Promise.all([
        User.byEmail(values.email),
        User.byUsername(values.username),
      ]);

      if (existingEmail && modelId(existingEmail) !== id) errors.email = 'A user with this email already exists.';
      if (existingUsername && modelId(existingUsername) !== id) errors.username = 'This username is already taken.';

      if (Object.keys(errors).length > 0) {
        return res.status(409).json({ ok: false, message: 'User already exists.', errors });
      }

      user
        .set('first_name', values.firstName)
        .set('last_name', values.lastName)
        .set('username', values.username)
        .set('email', values.email)
        .set('phone', values.phone)
        .set('role', values.role)
        .set('status', values.status);

      if (values.emailVerified) user.set('email_verified_at', user.get('email_verified_at') || new Date());
      else user.set('email_verified_at', null);

      if (values.password) {
        user.set('password_hash', await this.hasher.hash(values.password));
      }

      await user.save();
      await this.syncAccessRole(user, values.role);

      return res.json({ ok: true, message: 'User updated successfully.', user: userRow(user) });


    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not update user.' });
    }
  }

  async updateStatus(req, res) {
    try {
      const user = await User.find(paramValue(req, 'id'));
      if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

      const status = normalizeStatus(bodyValue(req.body || {}, 'status'));
      user.set('status', status);

      if (status === 'active' && bool(bodyValue(req.body || {}, 'verify', 'email_verified'), false) && !user.get('email_verified_at')) {
        user.set('email_verified_at', new Date());
      }

      await user.save();

      return res.json({ ok: true, message: `User marked ${statusLabel(status).toLowerCase()}.`, user: userRow(user) });
    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not update user status.' });
    }
  }

  async verifyEmail(req, res) {
    try {
      const user = await User.find(paramValue(req, 'id'));
      if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

      user.markEmailVerified();
      await user.save();

      return res.json({ ok: true, message: 'User email marked as verified.', user: userRow(user) });
    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not verify email.' });
    }
  }

  async destroy(req, res) {
    try {
      const user = await User.find(paramValue(req, 'id'));
      if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

      // Safer than hard delete: preserve audit/history by disabling the account.
      user.set('status', 'disabled');
      await user.save();

      return res.json({ ok: true, disabled: true, message: 'User disabled successfully.', user: userRow(user) });
    } catch (err) {
      return res.status(statusCode(err)).json({ ok: false, message: err?.message || 'Could not disable user.' });
    }
  }
}

export { UserController };