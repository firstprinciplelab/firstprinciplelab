---
title: Security
description: CHAPTER 19 — Security, Privacy & Compliance Hardening
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Security
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter documents the security and privacy boundaries of `ChangeStream`: what the module protects, what it deliberately does **not** protect, and what application code must handle around it. The stream itself is narrow: it stores the watched parent, pipeline, options, cursor, close flag, and resume token; it lazily creates an aggregation cursor; it returns raw decoded change documents; and it emits raw change documents in event mode. It does not redact payloads, validate pipelines, persist checkpoints, authenticate sockets, or enforce privilege policy by itself. 

The practical security model is therefore:

```text picker
ChangeStream owns streaming behavior.
MongoClient / pool / auth own connection and authentication.
Application code owns payload handling, logging, checkpoint storage, and privilege choices.
```

---

### **2. Security Boundary at a Glance**

| Area                             | Owned by `ChangeStream`? | Actual behavior                                                                                                   |
| -------------------------------- | -----------------------: | ----------------------------------------------------------------------------------------------------------------- |
| Change-stream stage construction |                    ✅ Yes | Prepends `$changeStream`, applies `fullDocument`, `resumeAfter`, and cluster flag when applicable.                |
| Resume-token memory tracking     |                    ✅ Yes | Seeds from options, updates from `change._id`.                                                                    |
| Change payload redaction         |                     ❌ No | Returns and emits raw decoded change documents.                                                                   |
| Pipeline validation              |                     ❌ No | Stores and forwards the supplied pipeline.                                                                        |
| Authentication                   |                     ❌ No | Happens during pool connection and SCRAM handshake when credentials exist.                                        |
| Connection-string redaction      |                     ❌ No | Provider settings expose a redacted URL, but `ChangeStream` does not handle URLs.                                 |
| Session lifecycle                |                     ❌ No | Sessions are created and ended by `ClientSession`; command injection happens in `MongoClient.executeCommand()`.   |
| Global observer integration      |                     ❌ No | `observer` exists, but `change_stream.js` does not import or emit to it.                                          |

> **Warning**
> Treat `ChangeStream` as a raw data stream. It is not a privacy filter, policy engine, sanitizer, or audit logger.

---

### **3. Sensitive Data Exposure Points**

A change stream can expose sensitive data because it returns server-provided change documents directly. If `fullDocument` is set to a payload-rich mode such as `'updateLookup'`, the application may receive more document content than it would with the default value. The module itself only defaults `fullDocument` to `'default'` when falsy and does not inspect or redact the resulting document. 

| Exposure point                      | Why it matters                                          | Safe practice                                  |
| ----------------------------------- | ------------------------------------------------------- | ---------------------------------------------- |
| `change.fullDocument`               | May contain application records                         | Log only necessary fields                      |
| `change.ns`                         | Reveals database and collection names                   | Avoid exposing namespaces to untrusted clients |
| `change._id` / `stream.resumeToken` | Used for resume; may contain server token data          | Store securely and avoid casual logging        |
| `pipeline`                          | User-supplied stages can alter what the stream asks for | Build pipelines from trusted server-side code  |
| `error` messages                    | Cursor errors may surface server `errmsg` text          | Sanitize before returning errors to users      |

`ChangeStream.next()` returns the change directly and only updates `resumeToken` from `_id`; `_streamEvents()` emits the same raw change document through the `change` event. 

---

### **4. Credential and Connection Security**

`ChangeStream` does not parse MongoDB URLs or handle credentials. That happens in `MongoClient.connect()`: it parses the URL, extracts username/password, reads `authSource`, pool sizes, and TLS settings, then creates a `ConnectionPool`. Each connection performs `hello` and, when credentials exist, runs SCRAM-SHA-256 authentication through `ScramSHA256`.   

#### **4.1 Safe connection handling**

```js picker
const client = await new MongoClient(process.env.MONGO_URL, {
  tls: true
}).connect();

const stream = client.db('app').collection('users').watch();
```

#### **4.2 Provider-managed redaction**

The service provider includes a URL redaction helper and exposes `mongo.settings` with `url` replaced by the redacted URL. That redaction belongs to provider configuration, not to `ChangeStream`. 

```js picker
const settings = app.resolve('mongo.settings');

console.log(settings.url); // redacted provider view
```

> **Best practice**
> Never log raw MongoDB connection strings from application code. Use the provider’s redacted settings view when operating inside the RawNode container. 

---

### **5. Privilege and Scope Hardening**

The watch scope determines how much data the stream can observe.

| Scope      | Entry point             | Security posture                                                |
| ---------- | ----------------------- | --------------------------------------------------------------- |
| Collection | `collection.watch(...)` | Narrowest practical stream scope                                |
| Database   | `db.watch(...)`         | Broader; can observe changes across a database                  |
| Cluster    | `client.watch(...)`     | Broadest; sets `allChangesForCluster = true` and uses `admin.1` |

`MongoClient.watch(...)` is explicitly documented in the code comment as cluster-wide and requiring admin privileges. `ChangeStream` implements that path by setting `$changeStream.allChangesForCluster = true` and constructing an aggregation cursor over `admin.1`.  

> **Warning**
> Do not use `client.watch(...)` for ordinary application features. Prefer `collection.watch(...)` unless the feature truly needs database or cluster scope.

---

### **6. Pipeline Injection and Trust Boundaries**

`ChangeStream` stores `pipeline` by reference and appends it after the generated `$changeStream` stage. It does not validate stage names, inspect operators, freeze the array, clone it, or restrict user-supplied values. 

Unsafe pattern:

```js picker
const userPipeline = JSON.parse(req.body.pipeline);
const stream = collection.watch(userPipeline);
```

Safer pattern:

```js picker
function buildSafeUserAuditPipeline(userId) {
  return [
    {
      $match: {
        'fullDocument.ownerId': userId
      }
    }
  ];
}

const stream = collection.watch(buildSafeUserAuditPipeline(auth.user.id));
```

> **Best practice**
> Build stream pipelines from trusted server-side code. If any user-controlled value enters the pipeline, treat it as data only and validate it before use.

---

### **7. Payload Logging Policy**

The module’s own event contract makes logging easy:

```js picker
stream.on('change', (change) => {
  console.log(change);
});
```

That is usually too broad for production. Since `ChangeStream` emits raw change documents and does not redact fields, log a minimal structured subset instead. 

Recommended:

```js picker
stream.on('change', (change) => {
  console.log({
    operationType: change.operationType,
    ns: change.ns,
    hasResumeToken: !!stream.resumeToken
  });
});
```

Avoid:

```js picker
stream.on('change', (change) => {
  console.log(JSON.stringify(change));
});
```

> **Warning**
> Do not log `fullDocument` by default. That field may contain application data, user data, credentials, tokens, or other sensitive values depending on your collection design.

---

### **8. Resume Token Storage Security**

`resumeToken` is in-memory state on the stream object. It is seeded from `resumeAfter` or `startAfter`, then replaced by `change._id` when a change is consumed. No encryption, persistence, cache storage, or external checkpointing is implemented by the module. 

A secure checkpoint store should be application-owned:

```js picker
for await (const change of stream) {
  await handleChange(change);

  await checkpointStore.save({
    streamName: 'users-worker',
    resumeToken: stream.resumeToken,
    savedAt: new Date()
  });
}
```

Security guidance:

| Concern               | Recommendation                                                    |
| --------------------- | ----------------------------------------------------------------- |
| Token confidentiality | Store resume tokens in an internal database or secret-aware store |
| Token integrity       | Write tokens after successful processing, not before              |
| Multi-worker safety   | Partition checkpoint keys per worker/scope                        |
| Logs                  | Avoid dumping full token objects into logs                        |
| Retention             | Apply lifecycle policy if checkpoints are no longer useful        |

---

### **9. Session and Transaction Safety**

`ChangeStream` forwards options, including `session`, but it does not create, validate, begin, commit, abort, or end sessions. Session and transaction state live in `ClientSession`, and command metadata is injected by `MongoClient.executeCommand()`.   

Safe lifecycle:

```js picker
const session = client.startSession();
const stream = collection.watch([], { session });

try {
  for await (const change of stream) {
    await handleChange(change);
  }
} finally {
  await stream.close();
  session.endSession();
}
```

> **Warning**
> `session.endSession()` is not stream shutdown. `ChangeStream.close()` is the only stream-level method that sets `isClosed`, closes the cursor if present, and emits `close`.  

---

### **10. Authentication and TLS Notes**

`MongoClient.connect()` sets `tls` from explicit client options or from the `mongodb+srv:` protocol check. Credentials are extracted from the URL and passed into the pool as `auth`, and the pool connection runs SCRAM-SHA-256 if auth is present.   

| Area           | Source-proven behavior                             | Security note                                 |
| -------------- | -------------------------------------------------- | --------------------------------------------- |
| Credentials    | URL username/password decoded in `connect()`       | Keep connection strings out of logs           |
| Auth mechanism | SCRAM-SHA-256 implementation exists                | Auth is connection-level, not stream-level    |
| TLS            | Client options or `mongodb+srv:` set pool TLS flag | Use explicit TLS where deployment requires it |
| `authSource`   | Defaults to `'admin'` if absent                    | Set deliberately for non-admin auth databases |

> **Note**
> This chapter documents the RawMongo code path only. Deployment-specific TLS certificates, network ACLs, server roles, and MongoDB server configuration remain outside `change_stream.js`.

---

### **11. Observer and Audit Logging Boundary**

RawMongo includes a singleton `observer` `EventEmitter` for internal driver events, but `change_stream.js` does not import it and does not emit stream lifecycle events through it.  

That means:

* `observer` will not automatically see `change` events,
* `observer` will not automatically see resume-token updates,
* `observer` will not automatically see `close()` calls,
* application audit logging must subscribe to the stream itself.

```js picker
stream.on('change', auditChange);
stream.on('error', auditError);
stream.on('close', auditClose);
```

> **Best practice**
> Treat stream-level events as the source of truth for change-stream audit hooks unless RawMongo later adds explicit observer integration.

---

### **12. Security Review Checklist**

| Check                 | Required action                                                   |
| --------------------- | ----------------------------------------------------------------- |
| Scope selection       | Use collection scope unless database or cluster scope is required |
| Cluster watch         | Confirm admin-level privilege is intentional                      |
| Pipeline construction | Build pipelines from trusted server code                          |
| Payload logging       | Log minimal metadata, not full raw change documents               |
| Resume tokens         | Store checkpoints securely outside the stream                     |
| Connection URL        | Use redacted provider settings for diagnostics                    |
| Session lifecycle     | Close stream separately from ending session                       |
| Event mode            | Attach `error` listener before `change` listener                  |
| Shutdown              | Close stream before closing client or provider manager            |
| Observer expectations | Do not assume global observer receives stream events              |

---

### **13. Hardened Worker Template**

```js picker
const client = await new MongoClient(process.env.MONGO_URL, {
  tls: true
}).connect();

const stream = client
  .db('app')
  .collection('users')
  .watch(
    [
      { $match: { operationType: { $in: ['insert', 'update'] } } }
    ],
    {
      fullDocument: 'updateLookup',
      batchSize: 100,
      resumeAfter: await checkpointStore.load('users-worker')
    }
  );

try {
  for await (const change of stream) {
    await handleChange(change);

    await checkpointStore.save('users-worker', stream.resumeToken);

    logger.info({
      event: 'rawmongo.change_stream.processed',
      operationType: change.operationType,
      ns: change.ns,
      hasResumeToken: !!stream.resumeToken
    });
  }
} finally {
  await stream.close();
  await client.close();
}
```

This template follows the module’s actual boundaries: connection setup happens in `MongoClient`, the stream is acquired from a collection, the pipeline is server-defined, payload logging is minimal, checkpoint persistence is external, and shutdown is explicit.   

---

### **14. Summary**

`ChangeStream` is secure when used with clear boundaries. It does not hide data, sanitize pipelines, redact logs, persist tokens, or enforce privilege policy. It gives application code a raw, lazy, cursor-backed stream of server change documents. Security therefore comes from choosing the narrowest watch scope, protecting connection strings, building trusted pipelines, logging only safe metadata, storing resume tokens carefully, handling sessions separately, and closing the stream explicitly. 