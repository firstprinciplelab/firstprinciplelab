# Auth, Access, Security, Rate Limits, and Error Mapping

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Fail closed across HTTP, WebSocket, service, URL/raw HTML policy, size limits, rate limits, and centralized error responses.

## Level

Advanced. This directory covers Example 36, 38–39, 44 from the progressive ladder.

## Runtime

RawNode server / Node.js tests.

## Prerequisites

Editor security, Auth Gate, AccessManager, middleware context.

## Exact file structure

```text
.env.example
auth-access.js
authorizer.test.mjs
error-map.mjs
error-map.test.mjs
rate-limiter.test.mjs
security-failures.mjs
security-failures.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/17-security/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
EDITOR_RATE_LIMIT=true
EDITOR_RATE_LIMIT_MAX=600
EDITOR_RATE_LIMIT_WINDOW_MS=60000
```

**File**: `examples/editor/17-security/auth-access.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { EDITOR_ACTIONS, EditorAuthorizer } from 'rawnode/editor';

export function createApplicationEditorAuthorizer(app) {
  const access = app.resolve('access');
  const auth = app.resolve('auth');
  return new EditorAuthorizer({
    defaultAuthorization: 'deny',
    access,
    gate: app.resolve('auth.gate') || auth?.gate?.(),
    policy: async (action, resource, context) => {
      const actor = context.actor || context.user;
      if (!actor) return false;
      const tenantId = resource?.tenantId || context.tenantId;
      if (tenantId && String(tenantId) !== String(context.tenantId || '')) return false;
      return null;
    },
  });
}

export const editorAbilities = Object.freeze([
  EDITOR_ACTIONS.VIEW,
  EDITOR_ACTIONS.CREATE,
  EDITOR_ACTIONS.UPDATE,
  EDITOR_ACTIONS.DELETE,
  EDITOR_ACTIONS.PUBLISH,
  EDITOR_ACTIONS.HISTORY_VIEW,
  EDITOR_ACTIONS.HISTORY_RESTORE,
  EDITOR_ACTIONS.COLLABORATION_JOIN,
  EDITOR_ACTIONS.COMMENT_MODERATE,
  EDITOR_ACTIONS.ADMIN,
]);
```

**File**: `examples/editor/17-security/authorizer.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorAuthorizer } from 'rawnode/editor';

test('authorizer delegates to Access and rejects when the fail-closed integration denies', async () => {
  const calls = [];
  const authorizer = new EditorAuthorizer({
    defaultAuthorization: 'deny',
    access: {
      async allows(actor, action, resource, context) {
        calls.push({ actor, action, resource, context });
        return actor?.id === 'allowed' && action === 'editor.document.view';
      },
    },
  });
  assert.equal(await authorizer.allows('editor.document.view', { id: 'doc' }, { actor: { id: 'allowed' } }), true);
  await assert.rejects(authorizer.authorize('editor.document.update', { id: 'doc' }, { actor: { id: 'allowed' } }), (error) => error?.code === 'EDITOR_FORBIDDEN');
  assert.equal(calls.length, 2);
});
```

**File**: `examples/editor/17-security/error-map.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorAuthenticationError,
  EditorAuthorizationError,
  EditorConflictError,
  EditorError,
  EditorInputError,
  EditorNotFoundError,
  EditorOperationInProgressError,
  EditorPayloadTooLargeError,
  EditorRateLimitError,
  EditorUnavailableError,
  EditorUnsupportedMediaError,
  EditorValidationError,
} from 'rawnode/editor';

const errors = [
  new EditorError('Internal'),
  new EditorInputError('Input'),
  new EditorAuthenticationError('Auth'),
  new EditorAuthorizationError('Forbidden'),
  new EditorNotFoundError('Missing'),
  new EditorConflictError('Conflict'),
  new EditorOperationInProgressError('In progress'),
  new EditorPayloadTooLargeError('Too large'),
  new EditorUnsupportedMediaError('Unsupported'),
  new EditorValidationError('Invalid'),
  new EditorRateLimitError('Limited'),
  new EditorUnavailableError('Unavailable'),
];
process.stdout.write(`${JSON.stringify(errors.map((error) => ({
  class: error.name,
  code: error.code,
  status: error.statusCode,
  retryable: error.retryable,
  development: error.toJSON({ exposeInternal: true, includeDetails: true }),
  production: error.toJSON(),
})), null, 2)}\n`);
```

**File**: `examples/editor/17-security/error-map.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorConflictError, EditorValidationError } from 'rawnode/editor';

test('transport-safe errors expose stable status and retryability', () => {
  const conflict = new EditorConflictError('Stale', { serverVersion: 7 });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.retryable, true);
  assert.equal(conflict.toJSON().serverVersion, 7);
  const validation = new EditorValidationError('Invalid');
  assert.equal(validation.statusCode, 422);
  assert.equal(validation.retryable, false);
});
```

**File**: `examples/editor/17-security/rate-limiter.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorRateLimiter } from 'rawnode/editor';

test('rate limiter scopes counters by tenant, actor, and action and exposes reset time', () => {
  const limiter = new EditorRateLimiter({ enabled: true, max: 2, windowMs: 60000, maxKeys: 100 });
  const context = { tenantId: 'tenant-a', actorId: 'actor-a' };
  assert.equal(limiter.consume('editor.document.update', context).remaining, 1);
  assert.equal(limiter.consume('editor.document.update', context).remaining, 0);
  assert.throws(() => limiter.consume('editor.document.update', context), (error) => error?.code === 'EDITOR_RATE_LIMITED' && Number.isFinite(error?.details?.resetAt));
  assert.equal(limiter.consume('editor.document.view', context).allowed, true);
  assert.equal(limiter.consume('editor.document.update', { tenantId: 'tenant-b', actorId: 'actor-a' }).allowed, true);
  limiter.clear();
});
```

**File**: `examples/editor/17-security/security-failures.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorRateLimiter,
  EditorSecurityPolicy,
  applyEditorOperationDetailed,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

const policy = new EditorSecurityPolicy({
  requireAuthentication: true,
  allowRawHtml: false,
  allowDataImages: false,
  limits: {
    maxBlockBytes: 256,
    maxDocumentBytes: 1024,
    maxOperationBytes: 256,
    maxBlocks: 10,
    maxMetaBytes: 256,
    maxMetaDepth: 4,
    maxMetaKeys: 20,
  },
});
const failures = [];
for (const operation of [
  () => policy.assertAuthenticated({}),
  () => policy.trustHtml('<b>unsafe</b>'),
  () => policy.assertOperation({ type: 'set_meta', meta: { huge: 'x'.repeat(1000) } }),
]) {
  try { operation(); } catch (error) { failures.push({ name: error.name, code: error.code, message: error.message }); }
}
const urls = {
  safe: policy.sanitizeUrl('https://rawnode.dev'),
  unsafe: policy.sanitizeUrl('javascript:alert(1)'),
  dataImage: policy.sanitizeUrl('data:image/png;base64,AA==', { kind: 'image' }),
};
const schema = createDefaultEditorSchema({ compile: true });
const document = createEditorDocument({ id: 'security-doc', blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Safe' }] }] }, schema);
try {
  applyEditorOperationDetailed(document, { id: 'stale', type: 'set_title', baseVersion: 9, title: 'No' }, schema);
} catch (error) {
  failures.push({ name: error.name, code: error.code, message: error.message });
}
const limiter = new EditorRateLimiter({ enabled: true, max: 1, windowMs: 60000 });
limiter.consume('editor.document.update', { actorId: 'actor' });
try { limiter.consume('editor.document.update', { actorId: 'actor' }); } catch (error) { failures.push({ name: error.name, code: error.code, details: error.details }); }
process.stdout.write(`${JSON.stringify({ urls, failures }, null, 2)}\n`);
```

**File**: `examples/editor/17-security/security-failures.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorSecurityPolicy } from 'rawnode/editor';

test('security policy fails closed for authentication, raw HTML, unsafe URLs, and prototype keys', () => {
  const policy = new EditorSecurityPolicy({ requireAuthentication: true, allowRawHtml: false, limits: { maxMetaBytes: 1024, maxMetaDepth: 8, maxMetaKeys: 100 } });
  assert.throws(() => policy.assertAuthenticated({}), (error) => error?.code === 'EDITOR_AUTHENTICATION_REQUIRED');
  assert.throws(() => policy.trustHtml('<b>x</b>'), (error) => error?.code === 'EDITOR_RAW_HTML_DISABLED');
  assert.equal(policy.sanitizeUrl('javascript:alert(1)'), '#');
  const sanitized = policy.sanitizeMeta(JSON.parse('{"safe":true,"__proto__":{"polluted":true}}'));
  assert.equal(sanitized.safe, true);
  assert.equal(Object.hasOwn(sanitized, '__proto__'), false);
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/17-security/authorizer.test.mjs
node --test examples/editor/17-security/error-map.test.mjs
node --test examples/editor/17-security/rate-limiter.test.mjs
node --test examples/editor/17-security/security-failures.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Authentication establishes actor; Access evaluates abilities; Editor authorizer and security policy enforce domain invariants; errors map consistently.

## Failure behavior

Security examples assert exact classes/codes including conflicts, forbidden access, unsafe input, and rate limiting.

## Cleanup

Clear limiter buckets and listeners.

## Production notes

Use deny-by-default, trusted HTML boundaries, CSP, redaction, and server-owned abilities.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
