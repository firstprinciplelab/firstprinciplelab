'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

const subpaths = [
  ['rawnode-jwt-enterprise-upgrade', 'sign'],
  ['rawnode-jwt-enterprise-upgrade/runtime', 'JwtRuntime'],
  ['rawnode-jwt-enterprise-upgrade/middleware', 'authenticate'],
  ['rawnode-jwt-enterprise-upgrade/jwe', 'encrypt'],
  ['rawnode-jwt-enterprise-upgrade/dpop', 'createDPoPProof'],
  ['rawnode-jwt-enterprise-upgrade/console', 'JWT_COMMANDS'],
  ['rawnode-jwt-enterprise-upgrade/provider', 'JwtServiceProvider'],
  ['rawnode-jwt-enterprise-upgrade/config', 'default'],
];

for (const [specifier, expected] of subpaths) {
  test(`package export ${specifier} resolves`, async () => {
    const module = await import(specifier);
    assert.ok(expected in module, `expected export ${expected}`);
  });
}
