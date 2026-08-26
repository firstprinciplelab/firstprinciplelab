# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 12 — Executable Verification Suite and Regression Checklist**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter provides an executable verification plan for `src/ws/core/handshake.js`.

It focuses on tests and regression checks for the module’s confirmed behavior:

```js
handleUpgrade(req, socket, head, options = {}) → string | null
```

The goal is to make the handshake contract testable without inventing new APIs or depending on unrelated RawNode layers.

> Note
> Some previously uploaded files may no longer be available through the searchable upload index. This chapter is based on the local source snapshot for `handshake.js`, `constants.js`, and direct integration excerpts that are still available in the working environment.

---

## **2. Verification Targets**

The test suite should prove these behaviors:

| Area                    | Expected behavior                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Socket sanity           | Unreadable or unwritable sockets are destroyed and return `null`.                                                  |
| Method validation       | Only exact `'GET'` passes.                                                                                         |
| `Upgrade` validation    | Must equal `'websocket'` after lowercasing.                                                                        |
| `Connection` validation | Must include `'upgrade'` after lowercasing.                                                                        |
| Key validation          | `Sec-WebSocket-Key` must be truthy.                                                                                |
| Version validation      | `Sec-WebSocket-Version` must equal `'13'`.                                                                         |
| Origin validation       | Enforced only when `options.allowedOrigins` is truthy.                                                             |
| Accept-key generation   | Uses SHA-1 over `clientKey + WS_MAGIC_STRING`, then Base64.                                                        |
| Success response        | Writes `HTTP/1.1 101 Switching Protocols`.                                                                         |
| Compression negotiation | Accepts `permessage-deflate` only when enabled and advertised.                                                     |
| Return contract         | `null` means failure; `''` means success without extension; `'permessage-deflate'` means success with compression. |
| Socket lifecycle        | Failure paths close/destroy; success path writes but does not destroy.                                             |
| `head` ownership        | `handleUpgrade()` accepts `head` but does not process it.                                                          |

---

## **3. Test Harness Design**

Because `handshake.js` writes directly to a socket-like object, tests can use a fake socket.

### **Fake socket**

```js
function createFakeSocket({
  readable = true,
  writable = true,
  writeReturns = true
} = {}) {
  return {
    readable,
    writable,
    written: '',
    writeCalls: 0,
    endCalls: 0,
    destroyCalls: 0,

    write(chunk) {
      this.writeCalls += 1;
      this.written += chunk;
      return writeReturns;
    },

    end(chunk = '') {
      this.endCalls += 1;
      this.written += chunk;
    },

    destroy() {
      this.destroyCalls += 1;
    }
  };
}
```

### **Valid baseline request**

```js
function createValidUpgradeRequest(extraHeaders = {}) {
  return {
    method: 'GET',
    url: '/ws',
    headers: {
      upgrade: 'websocket',
      connection: 'Upgrade',
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      'sec-websocket-version': '13',
      ...extraHeaders
    }
  };
}
```

### **Why this harness is sufficient**

| Fake property/method | Used by `handshake.js`                         |
| -------------------- | ---------------------------------------------- |
| `readable`           | Socket sanity check                            |
| `writable`           | Socket sanity check                            |
| `write()`            | Successful `101` response                      |
| `end()`              | HTTP failure response                          |
| `destroy()`          | Socket sanity failure and HTTP failure cleanup |

---

## **4. Complete Node Assert Test File**

This example is written as a standalone ESM test file.

```js
// test/handshake.test.mjs

import assert from 'node:assert/strict';
import { handleUpgrade } from '../src/ws/core/handshake.js';

function createFakeSocket({
  readable = true,
  writable = true,
  writeReturns = true
} = {}) {
  return {
    readable,
    writable,
    written: '',
    writeCalls: 0,
    endCalls: 0,
    destroyCalls: 0,

    write(chunk) {
      this.writeCalls += 1;
      this.written += chunk;
      return writeReturns;
    },

    end(chunk = '') {
      this.endCalls += 1;
      this.written += chunk;
    },

    destroy() {
      this.destroyCalls += 1;
    }
  };
}

function createValidUpgradeRequest(extraHeaders = {}) {
  return {
    method: 'GET',
    url: '/ws',
    headers: {
      upgrade: 'websocket',
      connection: 'Upgrade',
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      'sec-websocket-version': '13',
      ...extraHeaders
    }
  };
}

function run(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

run('successful handshake writes 101 response and returns empty extension string', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.equal(socket.writeCalls, 1);
  assert.equal(socket.endCalls, 0);
  assert.equal(socket.destroyCalls, 0);
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
  assert.ok(socket.written.includes('Upgrade: websocket'));
  assert.ok(socket.written.includes('Connection: Upgrade'));
  assert.ok(socket.written.includes('Sec-WebSocket-Accept:'));
});

run('known RFC sample key produces expected Sec-WebSocket-Accept value', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ=='
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.ok(socket.written.includes(
    'Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo='
  ));
});

run('unreadable socket is destroyed without HTTP response', () => {
  const socket = createFakeSocket({ readable: false });
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.equal(socket.written, '');
  assert.equal(socket.writeCalls, 0);
  assert.equal(socket.endCalls, 0);
  assert.equal(socket.destroyCalls, 1);
});

run('unwritable socket is destroyed without HTTP response', () => {
  const socket = createFakeSocket({ writable: false });
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.equal(socket.written, '');
  assert.equal(socket.writeCalls, 0);
  assert.equal(socket.endCalls, 0);
  assert.equal(socket.destroyCalls, 1);
});

run('non-GET method returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = {
    ...createValidUpgradeRequest(),
    method: 'POST'
  };

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.equal(socket.writeCalls, 0);
  assert.equal(socket.endCalls, 1);
  assert.equal(socket.destroyCalls, 1);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
  assert.ok(socket.written.includes('Connection: close'));
});

run('lowercase get method is rejected because method check is exact', () => {
  const socket = createFakeSocket();
  const req = {
    ...createValidUpgradeRequest(),
    method: 'get'
  };

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('missing Upgrade header returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  delete req.headers.upgrade;

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('invalid Upgrade header returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    upgrade: 'h2c'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('mixed-case WebSocket Upgrade header is accepted', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    upgrade: 'WebSocket'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
});

run('missing Connection header returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  delete req.headers.connection;

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('Connection header without upgrade returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    connection: 'keep-alive'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('Connection header containing upgrade is accepted', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    connection: 'keep-alive, Upgrade'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
});

run('missing Sec-WebSocket-Key returns 400 Bad Request', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  delete req.headers['sec-websocket-key'];

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
});

run('present but non-standard Sec-WebSocket-Key still reaches success path', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-key': 'abc'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
  assert.ok(socket.written.includes('Sec-WebSocket-Accept:'));
});

run('missing Sec-WebSocket-Version returns 426 Upgrade Required', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  delete req.headers['sec-websocket-version'];

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 426 Upgrade Required'));
  assert.ok(socket.written.includes('Sec-WebSocket-Version: 13'));
});

run('wrong Sec-WebSocket-Version returns 426 Upgrade Required', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-version': '8'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 426 Upgrade Required'));
  assert.ok(socket.written.includes('Sec-WebSocket-Version: 13'));
});

run('allowed origin passes origin audit', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    origin: 'https://app.example.com'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    allowedOrigins: ['https://app.example.com']
  });

  assert.equal(result, '');
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
});

run('missing origin with allowlist returns 403 Forbidden', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    allowedOrigins: ['https://app.example.com']
  });

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 403 Forbidden'));
});

run('unlisted origin returns 403 Forbidden', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    origin: 'https://evil.example'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    allowedOrigins: ['https://app.example.com']
  });

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 403 Forbidden'));
});

run('empty allowedOrigins array rejects all origins', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    origin: 'https://app.example.com'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    allowedOrigins: []
  });

  assert.equal(result, null);
  assert.ok(socket.written.startsWith('HTTP/1.1 403 Forbidden'));
});

run('compression disabled ignores client permessage-deflate offer', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-extensions': 'permessage-deflate'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    compress: false
  });

  assert.equal(result, '');
  assert.ok(!socket.written.includes('Sec-WebSocket-Extensions'));
});

run('compression enabled but missing extension header returns no extension', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    compress: true
  });

  assert.equal(result, '');
  assert.ok(!socket.written.includes('Sec-WebSocket-Extensions'));
});

run('compression enabled accepts permessage-deflate offer', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-extensions': 'permessage-deflate; client_max_window_bits'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    compress: true
  });

  assert.equal(result, 'permessage-deflate');
  assert.ok(socket.written.includes(
    'Sec-WebSocket-Extensions: permessage-deflate'
  ));
});

run('compression extension check is source-level case-sensitive', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    'sec-websocket-extensions': 'Permessage-Deflate'
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0), {
    compress: true
  });

  assert.equal(result, '');
  assert.ok(!socket.written.includes('Sec-WebSocket-Extensions'));
});

run('successful handshake ignores socket.write return value', () => {
  const socket = createFakeSocket({ writeReturns: false });
  const req = createValidUpgradeRequest();

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.equal(socket.writeCalls, 1);
  assert.equal(socket.destroyCalls, 0);
});
```

---

## **5. Running the Verification File**

From a project root where the source path is valid:

```bash
node test/handshake.test.mjs
```

Expected output shape:

```txt
ok - successful handshake writes 101 response and returns empty extension string
ok - known RFC sample key produces expected Sec-WebSocket-Accept value
ok - unreadable socket is destroyed without HTTP response
...
```

> Note
> The source uses ES module syntax. The project runtime must support importing `handshake.js` as an ES module.

---

## **6. Test Coverage Map**

| Test group             | Covered behavior                                                           |
| ---------------------- | -------------------------------------------------------------------------- |
| Success tests          | `101 Switching Protocols`, accept-key header, no socket destruction        |
| Socket tests           | `readable` / `writable` sanity behavior                                    |
| Method tests           | Exact `'GET'` requirement                                                  |
| Header tests           | `Upgrade`, `Connection`, and `Sec-WebSocket-Key` checks                    |
| Version tests          | Strict version `'13'` and `426` response                                   |
| Origin tests           | Optional allowlist, missing origin, rejected origin, empty allowlist       |
| Compression tests      | Disabled, enabled, missing offer, lowercase token, case-sensitive mismatch |
| Return-value tests     | `null`, `''`, and `'permessage-deflate'`                                   |
| Socket lifecycle tests | Success writes once; failures use `end()` and `destroy()`                  |
| Non-standard key test  | Documents that key presence is checked, not Base64 length/shape            |

---

## **7. Regression Assertions That Must Not Change Accidentally**

These assertions protect the current API contract.

### **7.1 Failure return remains `null`**

```js
assert.equal(result, null);
```

Any failure path should return `null`.

### **7.2 Successful no-extension return remains `''`**

```js
assert.equal(result, '');
```

This matters because callers must distinguish `null` from `''`.

### **7.3 Compression return remains `'permessage-deflate'`**

```js
assert.equal(result, 'permessage-deflate');
```

`WebSocketConnection` checks the returned string with:

```js
extensions.includes('permessage-deflate')
```

### **7.4 Wrong version response remains `426`**

```js
assert.ok(socket.written.startsWith('HTTP/1.1 426 Upgrade Required'));
assert.ok(socket.written.includes('Sec-WebSocket-Version: 13'));
```

### **7.5 Origin rejection remains `403`**

```js
assert.ok(socket.written.startsWith('HTTP/1.1 403 Forbidden'));
```

### **7.6 Invalid method/header/key remains `400`**

```js
assert.ok(socket.written.startsWith('HTTP/1.1 400 Bad Request'));
```

---

## **8. Optional Negative Tests for Adapter Inputs**

These tests document object-shape assumptions. They are useful when building adapters around `handleUpgrade()`.

> Warning
> These cases can throw because `handshake.js` assumes Node HTTP request and socket shapes. They are not clean HTTP rejection paths.

### **8.1 Non-string `Upgrade` header can throw**

```js
run('non-string Upgrade header is not adapter-safe', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    upgrade: ['websocket']
  });

  assert.throws(() => {
    handleUpgrade(req, socket, Buffer.alloc(0));
  });
});
```

### **8.2 Invalid `allowedOrigins` shape can throw**

```js
run('truthy allowedOrigins without includes is not adapter-safe', () => {
  const socket = createFakeSocket();
  const req = createValidUpgradeRequest({
    origin: 'https://app.example.com'
  });

  assert.throws(() => {
    handleUpgrade(req, socket, Buffer.alloc(0), {
      allowedOrigins: true
    });
  });
});
```

### **8.3 Missing `req.headers` can throw**

```js
run('missing req.headers is not adapter-safe', () => {
  const socket = createFakeSocket();

  assert.throws(() => {
    handleUpgrade({ method: 'GET' }, socket, Buffer.alloc(0));
  });
});
```

---

## **9. Safe Adapter Verification**

If a caller wraps non-Node request objects, test the adapter separately before passing objects into `handleUpgrade()`.

### **Adapter example**

```js
function normalizeHeaders(headers = {}) {
  const out = {};

  for (const [key, value] of Object.entries(headers)) {
    out[String(key).toLowerCase()] = Array.isArray(value)
      ? value.join(', ')
      : String(value);
  }

  return out;
}

function normalizeUpgradeRequest(input) {
  return {
    method: String(input.method || '').toUpperCase(),
    url: input.url || '/',
    headers: normalizeHeaders(input.headers)
  };
}
```

### **Adapter test**

```js
run('adapter normalizes method and header names before handleUpgrade', () => {
  const socket = createFakeSocket();

  const req = normalizeUpgradeRequest({
    method: 'get',
    url: '/ws',
    headers: {
      Upgrade: 'WebSocket',
      Connection: 'keep-alive, Upgrade',
      'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
      'Sec-WebSocket-Version': '13'
    }
  });

  const result = handleUpgrade(req, socket, Buffer.alloc(0));

  assert.equal(result, '');
  assert.ok(socket.written.startsWith('HTTP/1.1 101 Switching Protocols'));
});
```

> Note
> The adapter is caller-owned. `handshake.js` itself does not normalize arbitrary input objects.

---

## **10. Configuration Normalization Tests**

Because `handshake.js` uses truthiness for `compress` and `.includes()` for `allowedOrigins`, callers should normalize configuration before deployment.

### **Normalizer**

```js
function normalizeHandshakeOptions(input = {}) {
  return {
    allowedOrigins: Array.isArray(input.allowedOrigins)
      ? input.allowedOrigins.filter((origin) => (
          typeof origin === 'string' &&
          origin.length > 0
        ))
      : null,

    compress: input.compress === true
  };
}
```

### **Tests**

```js
run('normalizer prevents string compress from enabling compression', () => {
  const options = normalizeHandshakeOptions({
    compress: 'false'
  });

  assert.equal(options.compress, false);
});

run('normalizer converts invalid allowedOrigins to null', () => {
  const options = normalizeHandshakeOptions({
    allowedOrigins: true
  });

  assert.equal(options.allowedOrigins, null);
});

run('normalizer keeps valid allowedOrigins arrays', () => {
  const options = normalizeHandshakeOptions({
    allowedOrigins: ['https://app.example.com']
  });

  assert.deepEqual(options.allowedOrigins, ['https://app.example.com']);
});
```

---

## **11. Integration Regression Test With `WebSocketConnection`**

`handleUpgrade()` does not create a connection object. A minimal integration test should verify that successful handshakes pass `extensions` and `head` forward unchanged.

### **Pattern**

```js
const extensions = handleUpgrade(req, socket, head, options);

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **What to assert in integration tests**

| Assertion                                                 | Reason                                                |
| --------------------------------------------------------- | ----------------------------------------------------- |
| `extensions === null` stops immediately                   | Failed sockets are already terminal.                  |
| `extensions === ''` still constructs a connection         | No-extension success is valid.                        |
| `extensions === 'permessage-deflate'` is passed unchanged | Connection derives compression state from the string. |
| Original `head` is passed unchanged                       | Connection owns leftover frame bytes.                 |

### **Do not test this inside `handshake.js` unit tests**

`WebSocketConnection` behavior belongs to the connection module. The handshake test suite should verify only that `handleUpgrade()` returns the correct extension string.

---

## **12. Manual Wire-Level Verification**

For manual debugging, inspect the raw response headers.

### **Expected successful response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

### **Expected compressed response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

### **Expected failure responses**

```txt
HTTP/1.1 400 Bad Request
Connection: close

```

```txt
HTTP/1.1 426 Upgrade Required
Connection: close
Sec-WebSocket-Version: 13

```

```txt
HTTP/1.1 403 Forbidden
Connection: close

```

---

## **13. Mutation-Sensitive Areas**

These are the places where a small source change can silently break callers.

| Source area                                     | Breaking risk                                               |
| ----------------------------------------------- | ----------------------------------------------------------- |
| Changing `return negotiatedExtensions`          | Could break `''` success handling.                          |
| Returning `false` instead of `null` on failure  | Could break callers using strict `null` checks.             |
| Returning an array/object for extensions        | Could break `WebSocketConnection.includes(...)`.            |
| Changing `Connection: Upgrade` success header   | Could affect client compatibility.                          |
| Removing `Sec-WebSocket-Version: 13` from `426` | Could reduce diagnostic clarity.                            |
| Changing origin logic from exact includes       | Could change security policy.                               |
| Lowercasing extension header before matching    | Could expand accepted behavior; useful only if intentional. |
| Parsing compression parameters                  | Could change response header expectations.                  |
| Consuming `head` in handshake                   | Could duplicate or steal bytes from connection processing.  |
| Adding `socket.end()` on success                | Would close the upgraded connection incorrectly.            |

---

## **14. CI Checklist**

Use this checklist when adding `handshake.js` tests to CI.

| CI item                             |                Required? | Notes                                                |
| ----------------------------------- | -----------------------: | ---------------------------------------------------- |
| Run handshake unit tests            |                    ✅ Yes | Covers protocol validation and response writing.     |
| Run with ESM-compatible Node config |                    ✅ Yes | Source uses `import` / `export`.                     |
| Cover success without compression   |                    ✅ Yes | Protects `''` success contract.                      |
| Cover success with compression      |                    ✅ Yes | Protects `'permessage-deflate'` contract.            |
| Cover `400`, `426`, and `403`       |                    ✅ Yes | Protects failure response shapes.                    |
| Cover socket sanity failure         |                    ✅ Yes | Protects no-response destroy path.                   |
| Cover origin allowlist              |                    ✅ Yes | Protects CSWSH-related behavior.                     |
| Cover malformed adapter input       |                 Optional | Useful if adapters call this module.                 |
| Cover full browser integration      | Optional but recommended | Tests real client/proxy behavior beyond this module. |

---

## **15. Recommended Test Naming Convention**

Use names that describe the observable behavior, not internal comments.

| Good test name                                            | Avoid                   |
| --------------------------------------------------------- | ----------------------- |
| `returns null and writes 400 for missing key`             | `RFC6455 audit works`   |
| `returns empty string for success without extensions`     | `handshake success`     |
| `returns permessage-deflate when compression is accepted` | `compression works`     |
| `destroys unreadable socket without response`             | `socket security works` |
| `rejects missing origin when allowlist is configured`     | `CSWSH works`           |

This keeps tests aligned with executable behavior rather than source comments.

---

## **16. Known Intentional Limitations to Preserve in Tests**

Some limitations should be tested or documented so future maintainers do not accidentally assume stronger behavior than the source provides.

| Limitation                                         | Test/documentation value                            |
| -------------------------------------------------- | --------------------------------------------------- |
| `Sec-WebSocket-Key` format is not deeply validated | Prevents claiming full key validation.              |
| `allowedOrigins` is exact `.includes()` behavior   | Prevents claiming wildcard/regex support.           |
| `compress` is truthiness-based                     | Prevents accidental config surprises.               |
| Extension token check is simple substring matching | Prevents claiming full RFC 7692 negotiation.        |
| `head` is unused by handshake                      | Prevents duplicate frame processing.                |
| No subprotocol header is returned                  | Prevents claiming `Sec-WebSocket-Protocol` support. |
| No custom success headers are supported            | Prevents documenting unsupported options.           |

---

## **17. Verification Summary Table**

| Behavior                           | Unit-testable with fake socket? | Integration test needed? |
| ---------------------------------- | ------------------------------: | -----------------------: |
| `400 Bad Request` response         |                           ✅ Yes |                 Optional |
| `426 Upgrade Required` response    |                           ✅ Yes |                 Optional |
| `403 Forbidden` response           |                           ✅ Yes |                 Optional |
| `101 Switching Protocols` response |                           ✅ Yes |              Recommended |
| Accept-key value                   |                           ✅ Yes |                 Optional |
| Compression response header        |                           ✅ Yes |              Recommended |
| Real browser connection            |                            ❌ No |                    ✅ Yes |
| Proxy header forwarding            |                            ❌ No |                    ✅ Yes |
| `head` frame processing            |              ❌ Not in handshake |  ✅ Connection-layer test |
| RSV1 compression validation        |              ❌ Not in handshake |  ✅ Connection-layer test |
| Heartbeat behavior                 |              ❌ Not in handshake |  ✅ Connection-layer test |
| Backpressure behavior              |              ❌ Not in handshake |  ✅ Connection-layer test |

---

## **18. Chapter 12 Summary**

A reliable `handshake.js` verification suite should test the module exactly as it behaves: one exported function, Node-style request/socket inputs, deterministic HTTP response strings, terminal failure sockets, string-based extension return values, and minimal `permessage-deflate` negotiation. The highest-risk regressions are confusing `''` with failure, changing the `null` failure contract, altering fixed failure status codes, mishandling `allowedOrigins`, and replacing the returned extension string with a non-string value. Unit tests can cover nearly all handshake behavior with a fake socket; browser, proxy, `head`, frame parsing, heartbeat, and compression runtime behavior belong to integration tests in adjacent modules.

Reply: “Begin Chapter 13” to continue.
