# Automatic Routes and Custom HTTP Controller

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Mount current Editor HTTP routes or call EditorController directly with request context and structured responses.

## Level

Intermediate. This directory covers Example 16–17 from the progressive ladder.

## Runtime

RawNode HTTP.

## Prerequisites

HTTP router, body parsing, auth/authorization middleware.

## Exact file structure

```text
.env.example
curl-commands.sh
custom-controller.js
http-api.test.mjs
routes.js
routes.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/08-http-api/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=production
EDITOR_ROUTES=true
EDITOR_ROUTE_PREFIX=/api/editor
EDITOR_AUTO_CREATE_ON_READ=false
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_MAX_REQUEST_BYTES=2097152
EDITOR_MAX_OPERATION_BYTES=524288
```

**File**: `examples/editor/08-http-api/curl-commands.sh`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```bash
#!/usr/bin/env sh
set -eu
BASE_URL="${BASE_URL:-http://127.0.0.1:3000/api/editor}"
DOCUMENT_ID="${DOCUMENT_ID:-guide-http}"

curl -i -X POST "$BASE_URL" -H 'content-type: application/json' --data '{"document":{"id":"guide-http","title":"HTTP guide","blocks":[{"id":"p","type":"paragraph","children":[{"text":"Created over HTTP"}]}]}}'
curl -i "$BASE_URL/$DOCUMENT_ID"
curl -i -X POST "$BASE_URL/$DOCUMENT_ID/ops" -H 'content-type: application/json' -H 'if-match: "version-0"' --data '{"operation":{"id":"http-op-1","type":"set_title","title":"Updated over HTTP"}}'
curl -i "$BASE_URL/$DOCUMENT_ID/render"
curl -i "$BASE_URL/$DOCUMENT_ID/history?limit=20"
curl -i "$BASE_URL/$DOCUMENT_ID/revisions?limit=20"
curl -i -X DELETE "$BASE_URL/$DOCUMENT_ID"
```

**File**: `examples/editor/08-http-api/custom-controller.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorController,
  EditorInputError,
  editorContextFromRequest,
  sendEditorError,
  sendJson,
} from 'rawnode/editor';

export class DocumentationEditorController extends EditorController {
  async publish(req, res) {
    const context = editorContextFromRequest(req, this.config);
    try {
      const id = String(req?.params?.id || '');
      if (!id) throw new EditorInputError('Document id is required.', { code: 'EDITOR_DOCUMENT_ID_REQUIRED' });
      const document = await this.engine().get(id, { context, create: false });
      await this.engine().authorizer.authorize('editor.document.publish', document, context);
      const saved = await this.engine().save({ ...document, status: 'published' }, {
        ...context,
        expectedVersion: document.version,
      });
      return sendJson(res, 200, { ok: true, document: saved });
    } catch (error) {
      return sendEditorError(res, error, {
        requestId: context.requestId,
        exposeInternal: process.env.NODE_ENV !== 'production',
      });
    }
  }
}
```

**File**: `examples/editor/08-http-api/http-api.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EditorController } from 'rawnode/editor';
import { createEditorTestHarness } from 'rawnode/editor/testing';

class Response {
  constructor() { this.statusCode = 200; this.headers = new Map(); this.body = null; }
  status(code) { this.statusCode = code; return this; }
  json(value) { this.body = value; return value; }
  type(value) { this.setHeader('content-type', value); return this; }
  send(value) { this.body = value; return value; }
  setHeader(name, value) { this.headers.set(String(name).toLowerCase(), String(value)); }
  getHeader(name) { return this.headers.get(String(name).toLowerCase()); }
  end(value = null) { this.body = value; return value; }
}
function request({ method = 'GET', params = {}, query = {}, headers = {}, body, id = 'http-example' } = {}) {
  const req = body === undefined ? {} : Readable.from([JSON.stringify(body)]);
  Object.assign(req, { method, params, query, headers, body, id });
  return req;
}

test('HTTP controller returns ETags, 304, and structured stale-version errors', async () => {
  const harness = createEditorTestHarness({ seed: 'http-example' });
  try {
    const document = await harness.create({ id: 'http-doc', text: 'HTTP' });
    const app = { resolve: (key) => key === 'editor' ? harness.engine : key === 'editor.config' ? harness.config : null };
    const controller = new EditorController(app, { config: harness.config });
    const first = new Response();
    await controller.load(request({ params: { id: document.id } }), first);
    assert.equal(first.statusCode, 200);
    assert.match(first.getHeader('etag'), /^"rn-editor-/);

    const notModified = new Response();
    await controller.load(request({ params: { id: document.id }, headers: { 'if-none-match': first.getHeader('etag') } }), notModified);
    assert.equal(notModified.statusCode, 304);

    const mutation = new Response();
    await controller.apply(request({
      method: 'POST',
      params: { id: document.id },
      headers: { 'content-type': 'application/json', 'if-match': '"version-0"' },
      body: { operation: { id: 'http-title', type: 'set_title', title: 'HTTP changed' } },
    }), mutation);
    assert.equal(mutation.body.version, 1);

    const stale = new Response();
    await controller.apply(request({
      method: 'POST',
      params: { id: document.id },
      headers: { 'content-type': 'application/json', 'if-match': '"version-0"' },
      body: { operation: { id: 'http-stale', type: 'set_title', title: 'Stale' } },
    }), stale);
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.body.error.code, 'EDITOR_VERSION_CONFLICT');
  } finally {
    await harness.close();
  }
});
```

**File**: `examples/editor/08-http-api/routes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { registerEditorRoutes } from 'rawnode/editor';

export default function registerEditorHttpRoutes(router, app) {
  return registerEditorRoutes(router, app, {
    config: app.resolve('editor.config'),
    protocol: app.resolve('editor.protocol'),
  });
}
```

**File**: `examples/editor/08-http-api/routes.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerEditorRoutes, createEditorConfig } from 'rawnode/editor';

class Router {
  constructor() { this.routes = []; }
  get(path, handler) { this.routes.push(['GET', path, handler]); }
  post(path, handler) { this.routes.push(['POST', path, handler]); }
  delete(path, handler) { this.routes.push(['DELETE', path, handler]); }
}

test('automatic route registration exposes the current HTTP surface', () => {
  const router = new Router();
  const config = createEditorConfig({ profile: 'testing' });
  const app = { resolve: (key) => key === 'editor.config' ? config : null };
  registerEditorRoutes(router, app, { config });
  const paths = router.routes.map(([method, path]) => `${method} ${path}`);
  for (const expected of [
    'POST /api/editor',
    'GET /api/editor/health',
    'GET /api/editor/:id',
    'POST /api/editor/:id/ops',
    'GET /api/editor/:id/render',
    'GET /api/editor/:id/revisions',
    'POST /api/editor/:id/revisions/:version/restore',
    'DELETE /api/editor/:id',
  ]) assert.ok(paths.includes(expected), expected);
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/08-http-api/http-api.test.mjs
node --test examples/editor/08-http-api/routes.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Middleware establishes identity and scope; request reader enforces media/size limits; controller calls the engine; response helpers emit ETags and errors.

## Failure behavior

404, 409, 413, 415, 422, and authorization failures retain stable codes.

## Cleanup

Routes own no server; application provider owns shutdown.

## Production notes

Require If-Match for mutations and validate origins/auth upstream.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
