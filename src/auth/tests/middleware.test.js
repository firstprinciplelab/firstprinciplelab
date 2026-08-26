'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthContextMiddleware, createAuthMiddleware, createAssuranceMiddleware,
  createVerifiedMiddleware, createTokenTypeMiddleware, createTenantMiddleware,
} from '../index.js';
import { createTestAuth, createResponse, requestContext, user } from './helpers/create-auth.js';

test('global context middleware establishes one canonical context without rejecting guests', async () => {
  const { auth } = createTestAuth();
  const context = requestContext();
  let nextCalls = 0;
  try {
    await createAuthContextMiddleware(auth, { eager: 'never' })(context.req, context.res, () => { nextCalls++; });
    assert.equal(nextCalls, 1);
    assert.equal(context.req.authContext != null, true);
    assert.equal(context.req.authManager, auth);
  } finally { await auth.close(); }
});

test('auth and assurance middleware use the shared structured principal', async () => {
  const account = user('1');
  const { auth } = createTestAuth({ users: [account] });
  const context = requestContext();
  try {
    const authContext = auth.context(context, { force: true });
    await authContext.setUser(account, 'web');
    let passed = 0;
    await createAuthMiddleware(auth, 'web', { json: true })(context.req, context.res, () => { passed++; });
    assert.equal(passed, 1);
    const deniedResponse = createResponse();
    await createAssuranceMiddleware(auth, 'mfa', { json: true })(context.req, deniedResponse, () => { throw new Error('should not pass'); });
    assert.equal(deniedResponse.statusCode, 423);
    assert.equal(String(deniedResponse.body.code).includes('STEP_UP'), true);
  } finally { await auth.close(); }
});

test('verification, token type, and tenant middleware enforce principal/user attributes', async () => {
  const account = user('1', { email_verified_at: new Date() });
  const { auth } = createTestAuth({ users: [account] });
  const context = requestContext({ tenantId: 'tenant-a' });
  try {
    const authContext = auth.context(context, { force: true });
    await authContext.setUser(account, 'web');
    let passed = 0;
    await createVerifiedMiddleware(auth, { json: true })(context.req, context.res, () => { passed++; });
    await createTenantMiddleware(auth, { required: true, json: true })(context.req, context.res, () => { passed++; });
    assert.equal(passed, 2);
    const denied = createResponse();
    await createTokenTypeMiddleware(auth, 'service', { json: true })(context.req, denied, () => { throw new Error('should not pass'); });
    assert.equal(denied.statusCode, 403);
  } finally { await auth.close(); }
});
