# **RawNode WebSocket — src/ws/core/handshake.js Documentation**

## **CHAPTER 5 — Compression Negotiation**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Scope**

This chapter documents the compression negotiation behavior implemented directly inside `src/ws/core/handshake.js`.

The module supports a narrow handshake-level compression decision: when `options.compress` is truthy and the client’s `Sec-WebSocket-Extensions` header contains `permessage-deflate`, `handleUpgrade()` accepts that extension by adding `Sec-WebSocket-Extensions: permessage-deflate` to the `101 Switching Protocols` response and returning the string `'permessage-deflate'`. It does not parse extension parameters, enforce context-takeover rules, tune zlib options, or compress frames itself. 

---

## **2. Compression Negotiation Summary**

| Behavior                                      |         Implemented? | Details                                                                                         |
| --------------------------------------------- | -------------------: | ----------------------------------------------------------------------------------------------- |
| Reads `Sec-WebSocket-Extensions`              |          ✅ Confirmed | Only when `options.compress` is truthy.                                                         |
| Accepts `permessage-deflate`                  |          ✅ Confirmed | Accepted when the header string includes `permessage-deflate`.                                  |
| Adds response extension header                |          ✅ Confirmed | Adds `Sec-WebSocket-Extensions: permessage-deflate`.                                            |
| Returns negotiated extension string           |          ✅ Confirmed | Returns `'permessage-deflate'` when accepted.                                                   |
| Returns empty string when not negotiated      |          ✅ Confirmed | Successful upgrade without compression returns `''`.                                            |
| Parses extension parameters                   |    ❌ Not implemented | Does not inspect `client_max_window_bits`, `server_no_context_takeover`, or similar parameters. |
| Negotiates multiple extensions                |    ❌ Not implemented | Only `permessage-deflate` is considered.                                                        |
| Performs compression/decompression            | ❌ Not in this module | Compression is handled later by `WebSocketConnection` and `compressor.js`.                      |
| Rejects clients that do not offer compression |    ❌ Not implemented | The upgrade still succeeds without compression.                                                 |

---

## **3. Why Compression Negotiation Exists Here**

Compression negotiation belongs in the HTTP Upgrade response because WebSocket extensions are agreed before the WebSocket stream begins.

`handshake.js` decides only whether the server should advertise:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

After the handshake succeeds, adjacent modules use the returned extension string to decide whether compressed WebSocket frames are valid and whether outbound messages may be compressed. `WebSocketConnection` derives its compression state from:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```



---

## **4. Source Implementation**

The compression block in `handleUpgrade()` is:

```js
let negotiatedExtensions = '';

if (options.compress && headers['sec-websocket-extensions']) {
  // Check if client supports permessage-deflate
  if (headers['sec-websocket-extensions'].includes('permessage-deflate')) {
    // We accept default settings (no_context_takeover not enforced for now)
    negotiatedExtensions = 'permessage-deflate';
    responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
  }
}
```

The function later writes the response and returns `negotiatedExtensions`:

```js
responseHeaders.push('\r\n');
socket.write(responseHeaders.join('\r\n'));

return negotiatedExtensions;
```



---

## **5. Negotiation Preconditions**

Compression can be negotiated only after all earlier validation succeeds.

| Requirement                                    | Source of requirement         | Result if not met                         |
| ---------------------------------------------- | ----------------------------- | ----------------------------------------- |
| Socket is readable and writable                | Socket sanity check           | `null`, socket destroyed                  |
| HTTP method and core headers are valid         | Basic upgrade validation      | `400 Bad Request`                         |
| WebSocket version is `13`                      | `WS_VERSION` comparison       | `426 Upgrade Required`                    |
| Origin is allowed when allowlist is configured | `allowedOrigins` check        | `403 Forbidden`                           |
| `options.compress` is truthy                   | Compression negotiation block | No compression; upgrade may still succeed |
| Client sent `Sec-WebSocket-Extensions`         | Compression negotiation block | No compression; upgrade may still succeed |
| Extension header includes `permessage-deflate` | Substring check               | No compression; upgrade may still succeed |

`WS_VERSION` is confirmed as `'13'` in `constants.js`. 

---

## **6. Option: `compress`**

### **Option reference**

| Option     | Type                   |                     Default | Meaning                                                      | Notes                                                      |
| ---------- | ---------------------- | --------------------------: | ------------------------------------------------------------ | ---------------------------------------------------------- |
| `compress` | Any truthy/falsy value | Falsy unless caller sets it | Enables accepting `permessage-deflate` during the handshake. | This module does not validate that the value is a boolean. |

### **Behavior**

```js
handleUpgrade(req, socket, head, {
  compress: true
});
```

When `compress` is truthy, `handleUpgrade()` checks the client extension header.

```js
handleUpgrade(req, socket, head, {
  compress: false
});
```

When `compress` is falsy, `handleUpgrade()` does not negotiate compression even if the client offered `permessage-deflate`.

---

## **7. Client Header Read by This Module**

The module reads:

```js
headers['sec-websocket-extensions']
```

Only this client extension token is recognized:

```txt
permessage-deflate
```

### **Accepted by substring match**

The code uses:

```js
headers['sec-websocket-extensions'].includes('permessage-deflate')
```

Therefore, these examples are accepted when `options.compress` is truthy:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

```txt
Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits
```

```txt
Sec-WebSocket-Extensions: x-custom, permessage-deflate
```

> Warning
> The code performs a substring check, not a full extension-token parser. It does not normalize, parse, preserve, reject, or negotiate extension parameters.

---

## **8. Response Header Written on Acceptance**

When compression is accepted, the success response includes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

The complete response shape becomes:

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>
Sec-WebSocket-Extensions: permessage-deflate

```

The return value is:

```js
'permessage-deflate'
```



---

## **9. Response When Compression Is Not Accepted**

If any compression condition is missing, the handshake can still succeed without an extension header.

### **No accepted extension response**

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: <computed accept key>

```

Return value:

```js
''
```

This is still a successful WebSocket upgrade.

> Warning
> Do not treat an empty string return value as handshake failure. Only `null` means failure.

---

## **10. Negotiation Matrix**

| `options.compress` | Client `Sec-WebSocket-Extensions`            | Contains `permessage-deflate`? | Response extension header                      | Return value           |
| -----------------: | -------------------------------------------- | -----------------------------: | ---------------------------------------------- | ---------------------- |
|              Falsy | Missing                                      |                            N/A | None                                           | `''`                   |
|              Falsy | `permessage-deflate`                         |                            Yes | None                                           | `''`                   |
|             Truthy | Missing                                      |                            N/A | None                                           | `''`                   |
|             Truthy | `x-custom`                                   |                             No | None                                           | `''`                   |
|             Truthy | `permessage-deflate`                         |                            Yes | `Sec-WebSocket-Extensions: permessage-deflate` | `'permessage-deflate'` |
|             Truthy | `permessage-deflate; client_max_window_bits` |                            Yes | `Sec-WebSocket-Extensions: permessage-deflate` | `'permessage-deflate'` |

---

## **11. What Happens After Negotiation**

`handshake.js` returns the negotiated extension string to the caller. The caller passes that string into `WebSocketConnection`.

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

Inside `WebSocketConnection`, compression state is computed as:

```js
this.isCompressed = extensions.includes('permessage-deflate');
```



### **Integration effect**

| `handleUpgrade()` return | `WebSocketConnection` compression state |
| ------------------------ | --------------------------------------- |
| `''`                     | `isCompressed === false`                |
| `'permessage-deflate'`   | `isCompressed === true`                 |

---

## **12. Compression and RSV1 Frame Validation**

`handshake.js` does not process frames. However, its return value controls later frame validation.

In `WebSocketConnection`, if an incoming data frame has RSV1 set and compression was not negotiated, the connection closes with:

```txt
1002 Protocol Error: Compression not negotiated
```

The relevant behavior is:

```js
if (!this._fragmentOpcode && frame.rsv1) {
  if (!this.isCompressed) {
    return this.close(1002, 'Protocol Error: Compression not negotiated');
  }
  this._fragmentCompressed = true;
}
```



> Note
> This means the handshake extension string is not decorative. It directly controls whether RSV1-compressed frames are accepted later.

---

## **13. Compression and Message Processing**

When a compressed message is later emitted by `WebSocketConnection`, the connection delegates decompression to `decompressMessage(buffer)` from `compressor.js`.

```js
if (compressed) {
  try {
    output = await decompressMessage(buffer);
  } catch (err) {
    return this.close(1007, 'Invalid Frame Payload Data');
  }
}
```



The compressor module itself uses raw zlib helpers:

```js
const inflateRaw = promisify(zlib.inflateRaw);
const deflateRaw = promisify(zlib.deflateRaw);

export async function decompressMessage(buffer) {
  return await inflateRaw(buffer);
}

export async function compressMessage(buffer) {
  return await deflateRaw(buffer);
}
```



### **Important boundary**

| Layer           | Responsibility                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `handshake.js`  | Accepts or does not accept `permessage-deflate` during HTTP Upgrade.                                                       |
| `connection.js` | Interprets RSV1, decides whether messages are compressed, compresses outbound payloads, and decompresses inbound payloads. |
| `compressor.js` | Performs raw deflate/inflate using Node zlib.                                                                              |

---

## **14. Outbound Compression Relationship**

When compression is negotiated, `WebSocketConnection.send()` may compress outbound messages. The decision is made in `connection.js`, not `handshake.js`.

Confirmed rules from `connection.js`:

| Condition                       | Compression result                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| `this.isCompressed` is false    | Does not compress.                                                                              |
| `options.compress === false`    | Does not compress.                                                                              |
| `options.compress === true`     | Compresses.                                                                                     |
| Neither explicit true nor false | Compresses only when payload length is at least `compressThresholdBytes`, defaulting to `1024`. |



> Note
> `handshake.js` only determines whether compression is available. It does not decide per-message compression thresholds.

---

## **15. No Full RFC 7692 Parameter Negotiation**

The executable code does not implement full `permessage-deflate` parameter negotiation.

### **Not implemented in `handshake.js`**

| Feature                              |            Status |
| ------------------------------------ | ----------------: |
| `server_no_context_takeover` parsing | ❌ Not implemented |
| `client_no_context_takeover` parsing | ❌ Not implemented |
| `server_max_window_bits` parsing     | ❌ Not implemented |
| `client_max_window_bits` parsing     | ❌ Not implemented |
| Parameter validation                 | ❌ Not implemented |
| Parameter preservation in response   | ❌ Not implemented |
| Rejecting unsupported parameters     | ❌ Not implemented |
| Multiple extension negotiation       | ❌ Not implemented |
| Extension priority ordering          | ❌ Not implemented |

The source comment states:

```js
// We accept default settings (no_context_takeover not enforced for now)
```

The executable behavior confirms only that the response header is set to:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```



---

## **16. Security and Resource Notes**

Compression can reduce payload size, but it can also increase CPU and memory cost. This module only exposes an opt-in switch through `options.compress`.

| Topic                                           | Confirmed behavior                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Compression is opt-in                           | `options.compress` must be truthy.                                                          |
| Compression is not required for upgrade success | Missing or unsupported extension still allows successful upgrade.                           |
| No detailed parameter controls                  | No window/context-takeover controls are implemented in the handshake.                       |
| No compression-level option                     | `handshake.js` does not expose zlib options.                                                |
| No payload-size enforcement here                | Payload limits are enforced by receiver/connection code, not by the handshake success path. |
| No authentication effect                        | Compression negotiation does not authenticate or authorize a client.                        |

> Warning
> Do not expose compression as a security feature. It is a transport optimization and may increase resource cost under high concurrency.

---

## **17. Correct Usage Patterns**

### **17.1 Enable compression during upgrade**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **17.2 Disable compression explicitly**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: false
});

if (extensions === null) {
  return;
}

const ws = new WebSocketConnection(socket, head, extensions);
```

### **17.3 Require exact failure check**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) {
  // Failed handshake.
  return;
}

// Success: extensions may be '' or 'permessage-deflate'.
```

### **17.4 Pass the extension string unchanged**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (extensions === null) return;

const ws = new WebSocketConnection(socket, head, extensions);
```

> Warning
> Do not replace the returned extension string with a boolean. `WebSocketConnection` expects a string-like value and calls `.includes('permessage-deflate')`.

---

## **18. Incorrect Usage Patterns**

### **18.1 Treating `''` as failure**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

if (!extensions) {
  // Wrong: '' means successful upgrade without compression.
  return;
}
```

Use:

```js
if (extensions === null) {
  return;
}
```

---

### **18.2 Assuming compression was negotiated because `compress: true` was set**

```js
const extensions = handleUpgrade(req, socket, head, {
  compress: true
});

// Wrong assumption:
// extensions is not guaranteed to be 'permessage-deflate'.
```

Correct:

```js
const compressionNegotiated = extensions === 'permessage-deflate';
```

---

### **18.3 Assuming client parameters are honored**

```txt
Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits=10
```

The response still becomes:

```txt
Sec-WebSocket-Extensions: permessage-deflate
```

No parameter is preserved or negotiated by this module.

---

## **19. Minimal Compression Test Harness**

This test-style example verifies that the response includes the extension header only when both server and client enable it.

```js
import { handleUpgrade } from './src/ws/core/handshake.js';

function fakeSocket() {
  return {
    readable: true,
    writable: true,
    written: '',
    write(chunk) {
      this.written += chunk;
      return true;
    },
    end(chunk = '') {
      this.written += chunk;
    },
    destroy() {
      this.destroyed = true;
    }
  };
}

const req = {
  method: 'GET',
  headers: {
    upgrade: 'websocket',
    connection: 'Upgrade',
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'sec-websocket-version': '13',
    'sec-websocket-extensions': 'permessage-deflate; client_max_window_bits'
  }
};

const socket = fakeSocket();

const extensions = handleUpgrade(req, socket, Buffer.alloc(0), {
  compress: true
});

console.log(extensions);
// 'permessage-deflate'

console.log(socket.written.includes('Sec-WebSocket-Extensions: permessage-deflate'));
// true
```

---

## **20. Test Harness: Client Offers Compression but Server Disables It**

```js
const socket = fakeSocket();

const extensions = handleUpgrade(req, socket, Buffer.alloc(0), {
  compress: false
});

console.log(extensions);
// ''

console.log(socket.written.includes('Sec-WebSocket-Extensions'));
// false
```

This is still a successful upgrade if all earlier validation passed.

---

## **21. Compression Troubleshooting**

| Symptom                                                                         | Likely cause                                                   | How to confirm                                              | Fix                                                                             |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Response does not include `Sec-WebSocket-Extensions`                            | `options.compress` was falsy                                   | Log the options passed to `handleUpgrade()`                 | Pass `{ compress: true }`                                                       |
| Response does not include `Sec-WebSocket-Extensions` even with `compress: true` | Client did not send `permessage-deflate`                       | Inspect `req.headers['sec-websocket-extensions']`           | Ensure the client advertises `permessage-deflate`                               |
| `handleUpgrade()` returns `''`                                                  | Upgrade succeeded without negotiated compression               | Check return value exactly                                  | Treat `''` as success, not failure                                              |
| Connection later closes with `Protocol Error: Compression not negotiated`       | Client sent RSV1 compressed frame without negotiated extension | Inspect the handshake response for missing extension header | Pass returned extensions into `WebSocketConnection`; ensure client/server agree |
| Compression parameters are missing from response                                | Module does not preserve parameters                            | Compare client offer with server response                   | Do not rely on parameter negotiation in this module                             |
| Compressed message closes with `1007 Invalid Frame Payload Data`                | Later decompression failed in `WebSocketConnection`            | Check connection close event code/reason                    | Verify client sends valid raw deflate payloads                                  |
| Outbound small messages are not compressed                                      | Connection layer uses a default threshold                      | Check `send()` options and payload size                     | Use `send(data, { compress: true })` at connection layer when appropriate       |
| CPU usage increases after enabling compression                                  | Compression is zlib work outside the handshake                 | Profile `compressMessage()` / `decompressMessage()` paths   | Disable compression for small/high-frequency messages                           |

---

## **22. Code/Comment Mismatch Notes**

| Area                               | Comment or implication                      | Executable behavior                                                    | Documentation conclusion                                           |
| ---------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| “Extension Negotiation”            | Suggests negotiation phase.                 | Performs a substring check for `permessage-deflate`.                   | Document as minimal extension acceptance.                          |
| “default settings”                 | Comment says default settings are accepted. | Response always uses only `permessage-deflate`.                        | Do not claim any parameter handling.                               |
| “no_context_takeover not enforced” | Comment mentions a specific parameter.      | No parameter parsing exists.                                           | Treat as a comment explaining absence, not a configurable feature. |
| Compression support                | May sound like full RFC 7692 support.       | Handshake accepts the token; `compressor.js` uses raw deflate/inflate. | Document the exact module boundary.                                |

---

## **23. Chapter 5 Summary**

`handshake.js` implements minimal `permessage-deflate` negotiation. If `options.compress` is truthy and the client advertises an extension header containing `permessage-deflate`, the successful upgrade response includes `Sec-WebSocket-Extensions: permessage-deflate`, and `handleUpgrade()` returns `'permessage-deflate'`. Otherwise, the upgrade may still succeed and return `''`. This module does not parse compression parameters, tune zlib, compress payloads, decompress payloads, reject unsupported extension parameters, or negotiate subprotocols. The returned extension string is passed to `WebSocketConnection`, which uses it to validate RSV1 compressed frames and decide whether outbound compression is available.

Reply: “Begin Chapter 6” to continue.
