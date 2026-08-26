'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { OutboundSecurityPolicy, classifyAddress, HttpSecurityError } from '../../index.js';

test('IP classification distinguishes public, private, loopback, and link-local ranges', () => {
  assert.equal(classifyAddress('8.8.8.8'), 'public');
  assert.equal(classifyAddress('10.0.0.1'), 'private');
  assert.equal(classifyAddress('127.0.0.1'), 'loopback');
  assert.equal(classifyAddress('169.254.1.1'), 'link-local');
  assert.equal(classifyAddress('::1'), 'loopback');
  assert.equal(classifyAddress('fd00::1'), 'private');
});

test('strict outbound policy blocks loopback and URL credentials', async () => {
  const policy = new OutboundSecurityPolicy({ allowPrivateNetworks: false, allowLoopback: false, validateDns: false });
  await assert.rejects(() => policy.validate('http://127.0.0.1:8080'), (error) => error instanceof HttpSecurityError && error.code === 'HTTP_ADDRESS_FORBIDDEN');
  await assert.rejects(() => policy.validate('https://user:pass@example.com'), /Credentials embedded/);
});

test('host allowlists and port policies are enforced', async () => {
  const policy = new OutboundSecurityPolicy({ allowedHosts: ['*.example.com'], allowedPorts: [443], validateDns: false });
  await policy.validate('https://api.example.com/path');
  await assert.rejects(() => policy.validate('https://example.net/path'), /not allowlisted/);
  await assert.rejects(() => policy.validate('https://api.example.com:8443/path'), /port 8443/);
});
