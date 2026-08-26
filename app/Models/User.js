// app/Models/User.js

import { Model } from '#rawmongo';
import { Authorizable } from '#access';

const UserSchema = Object.freeze({
  first_name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },

  last_name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },

  name: {
    type: String,
    trim: true,
    maxlength: 180,
    default: '',
  },

  username: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 40,
    match: /^[a-z0-9_][a-z0-9_.-]*$/,
  },

  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 190,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },

  phone: {
    type: String,
    trim: true,
    default: '',
    maxlength: 32,
  },

   company: {
    type: String,
    trim: true,
    default: '',
    maxlength: 120,
  },

  country: {
    type: String,
    trim: true,
    default: '',
    maxlength: 80,
  },

  avatar: {
    type: String,
    trim: true,
    default: '',
    maxlength: 300,
  },

  last_login_ip: {
    type: String,
    default: '',
    maxlength: 64,
  },

  last_login_user_agent: {
    type: String,
    default: '',
    maxlength: 300,
  },

  password_hash: {
    type: String,
    required: true,
  },

  role: {
    type: String,
    enum: ['customer', 'admin', 'staff'],
    default: 'customer',
  },

  status: {
    type: String,
    enum: ['pending', 'active', 'disabled'],
    default: 'pending',
  },

  email_verified_at: {
    type: Date,
    default: null,
  },

  email_verification_token_hash: {
    type: String,
    default: null,
  },

  email_verification_sent_at: {
    type: Date,
    default: null,
  },

   password_reset_token_hash: {
    type: String,
    default: null,
  },

  password_reset_sent_at: {
    type: Date,
    default: null,
  },

  password_reset_expires_at: {
    type: Date,
    default: null,
  },

  password_reset_used_at: {
    type: Date,
    default: null,
  },

  remember_token: {
    type: String,
    default: null,
  },

  last_login_at: {
    type: Date,
    default: null,
  },
});

//export class User extends Model {
export class User extends Authorizable(Model) {
  static schema = UserSchema;

  static timestamps = true;
  static strict = true;
  static serializeVirtuals = true;

  static hidden = [
    'password_hash',
    'email_verification_token_hash',
    'password_reset_token_hash',
    'remember_token',
  ];

  static appends = [
    'fullName',
    'isEmailVerified',
  ];

  static get collectionName() {
    return 'users';
  }

  static normalizeEmail(value) {
    return String(value || '').trim().toLowerCase();
  }

  static normalizeUsername(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9_.-]+/g, '')
      .replace(/^[^a-z0-9_]+/, '')
      .slice(0, 40);
  }

  static normalizePhone(value) {
    return String(value || '')
      .trim()
      .replace(/[^+0-9().\-\s]/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 32);
  }

  static byEmail(email) {
    return this.query().where('email', this.normalizeEmail(email)).first();
  }

  static byUsername(username) {
    return this.query().where('username', this.normalizeUsername(username)).first();
  }

  static pendingVerification() {
    return this.query().where('email_verified_at', null).where('status', 'pending');
  }

  setEmailAttribute(value) {
    this._doc.email = User.normalizeEmail(value);
  }

  setUsernameAttribute(value) {
    this._doc.username = User.normalizeUsername(value);
  }

  setPhoneAttribute(value) {
    this._doc.phone = User.normalizePhone(value);
  }

  getFullNameAttribute() {
    return [this.get('first_name'), this.get('last_name')]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(' ');
  }

  getIsEmailVerifiedAttribute() {
    return !!this.get('email_verified_at');
  }

  markEmailVerified() {
    const now = new Date();

    this
      .set('email_verified_at', now)
      .set('status', 'active')
      .set('email_verification_token_hash', null)
      .set('email_verification_sent_at', null);

    return this;
  }

    clearPasswordResetToken() {
    this
      .set('password_reset_token_hash', null)
      .set('password_reset_sent_at', null)
      .set('password_reset_expires_at', null)
      .set('password_reset_used_at', new Date());

    return this;
  }
}

User.pre('validate', function () {
  this.set('email', this.get('email'));
  this.set('username', this.get('username'));
  this.set('phone', this.get('phone'));

  const fullName = [this.get('first_name'), this.get('last_name')]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');

  if (fullName) this.set('name', fullName);
});

Model.register(User);