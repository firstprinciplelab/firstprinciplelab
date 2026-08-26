'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RegistrationService } from '../../app/Services/Auth/RegistrationService.js';

function fakeModel() {
  class FakeUser {
    static records = [];
    static normalizeEmail(value) { return String(value || '').trim().toLowerCase(); }
    static normalizeUsername(value) { return String(value || '').trim().toLowerCase(); }
    static async byEmail(value) { return this.records.find((row) => row.email === this.normalizeEmail(value)) || null; }
    static async byUsername(value) { return this.records.find((row) => row.username === this.normalizeUsername(value)) || null; }
    static async create(attributes) {
      const row = new FakeUser({ _id: `user-${this.records.length + 1}`, ...attributes });
      this.records.push(row._doc);
      return row;
    }
    constructor(doc) { this._doc = doc; }
    get(key) { return this._doc[key]; }
  }
  return FakeUser;
}

const VALID = {
  first_name: 'Grace',
  last_name: 'Hopper',
  username: 'grace.hopper',
  email: 'GRACE@EXAMPLE.COM',
  phone: '',
  country: 'United States',
  password: 'CompilerPower9',
  password_confirmation: 'CompilerPower9',
  terms: true,
};

test('RegistrationService validates, hashes, binds, and persists a safe User model', async () => {
  const UserModel = fakeModel();
  const events = [];
  const service = new RegistrationService({
    UserModel,
    hasher: { make: async (value) => `hashed:${value}` },
    rateLimiter: { consume: async () => ({ allowed: true }) },
    events: { dispatch: async (name, payload) => events.push([name, payload]) },
  });

  const result = await service.register(VALID, { subject: 'test' });
  assert.equal(result.ok, true);
  assert.equal(UserModel.records.length, 1);
  assert.equal(UserModel.records[0].password_hash, `hashed:${VALID.password}`);
  assert.notEqual(UserModel.records[0].password_hash, VALID.password);
  assert.equal(UserModel.records[0].status, 'active');
  assert.ok(UserModel.records[0].email_verified_at instanceof Date);
  assert.equal('password_hash' in result.user, false);
  assert.equal(events[0][0], 'auth:user-registered');
  assert.equal(JSON.stringify(events[0][1]).includes(VALID.password), false);
});

test('RegistrationService rejects duplicate email and username before hashing', async () => {
  const UserModel = fakeModel();
  UserModel.records.push({ email: 'taken@example.com', username: 'taken' });
  let hashes = 0;
  const service = new RegistrationService({
    UserModel,
    hasher: { make: async () => { hashes++; return 'hash'; } },
    rateLimiter: { consume: async () => ({ allowed: true }) },
  });

  await assert.rejects(
    () => service.register({ ...VALID, email: 'taken@example.com', username: 'taken' }, { subject: 'test' }),
    (error) => error.code === 'REGISTRATION_DUPLICATE'
      && Boolean(error.fieldErrors.email)
      && Boolean(error.fieldErrors.username),
  );
  assert.equal(hashes, 0);
});
