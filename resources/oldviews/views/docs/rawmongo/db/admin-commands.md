---
title: Administrative Commands
description: CHAPTER 5 — Administrative Commands, Profiling, Logging, and Compatibility Helpers
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Administrative Commands
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*
---

This chapter covers the `Db` methods that sit above raw command execution for administration-adjacent work: command discovery, profiling, log verbosity inspection and updates, user-management helpers, and shell-compatibility stubs. These methods split into three distinct groups in the source code: current-database command helpers, `admin`-database command helpers, and local no-I/O compatibility methods. The most important implementation detail is that several helpers do **not** accept separate execution options such as `session`; when you need that level of control, the lower-level escape hatches are still `db.command(...)`, `db.executeDbAdminCommand(...)`, or `db.admin().command(...)`.

### **1. What These Helpers Are For**

These methods exist to provide shell-style or convenience entry points from a `Db` instance without forcing you to build the command documents yourself every time.

| Helper group                             | Methods                                                                                      | Target                    | Network I/O      | Primary use                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------- | ---------------- | --------------------------------------------------------- |
| Current-database admin/profiling helpers | `listCommands()`, `getProfilingStatus()`, `setProfilingLevel()`, `addUser()`, `removeUser()` | current `Db.databaseName` | Yes              | Quick wrappers over database-scoped commands              |
| Admin-database logging helpers           | `getLogComponents()`, `setLogLevel()`                                                        | `admin`                   | Yes              | Convenience wrappers for log-component verbosity commands |
| Compatibility and shell-style stubs      | `authenticate()`, `logout()`, `printShardingStatus()`, `commandHelp()`                       | none                      | No or local only | Legacy/shell parity behavior, not full functionality      |

#### **1.1 When to use them vs not use them**

| Use this chapter’s helpers when…                                                 | Prefer something else when…                                                             | Why                                                                                                   |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| You want a quick, fixed wrapper for profiler, user, or logging commands          | You need exact command control or separate execution options                            | The convenience methods often merge options into the command document or do not accept options at all |
| You want the current implementation’s shell-style compatibility behavior         | You need real shell output, rich help text, or auth state changes on an existing client | Several methods here are explicit stubs                                                               |
| You want a one-call log verbosity helper                                         | You need a richer admin command surface                                                 | `db.admin().command(...)` and `db.executeDbAdminCommand(...)` are more flexible                       |
| You want to send `createUser` or `dropUser` to the current database through `Db` | You need to control the exact command payload                                           | `addUser()` and `removeUser()` spread `options` last, so conflicting keys override generated fields   |

> Warning
> `authenticate()` is not a partial implementation. It is an explicit unsupported path that always throws.

### **2. Mental Model**

The code in this chapter routes through one of three paths.

```text picker
Db helper call
   │
   ├─ current-db wrapper
   │    └─ db.command({...}) → client.executeCommand(databaseName, ...)
   │
   ├─ admin-db wrapper
   │    └─ client.executeCommand('admin', {...})
   │
   └─ compatibility stub
        ├─ throw Error(...)
        ├─ return { ok: 1 }
        └─ console.warn(...)
```

#### **2.1 Target and execution model**

| Method                                 | Target database | Separate execution options?                       | Return shape |
| -------------------------------------- | --------------- | ------------------------------------------------- | ------------ |
| `listCommands()`                       | current db      | No                                                | Raw reply    |
| `getProfilingStatus()`                 | current db      | No                                                | Raw reply    |
| `setProfilingLevel(level, options)`    | current db      | No, `options` is merged into the command document | Raw reply    |
| `getLogComponents()`                   | `admin`         | No                                                | Raw reply    |
| `setLogLevel(level, component)`        | `admin`         | No                                                | Raw reply    |
| `addUser(username, password, options)` | current db      | No, `options` is merged into the command document | Raw reply    |
| `removeUser(username, options)`        | current db      | No, `options` is merged into the command document | Raw reply    |
| `authenticate()`                       | none            | Not applicable                                    | Throws       |
| `logout()`                             | none            | Not applicable                                    | `{ ok: 1 }`  |
| `printShardingStatus()`                | none            | Not applicable                                    | `undefined`  |
| `commandHelp(command)`                 | none            | Not applicable                                    | `undefined`  |

#### **2.2 Shared behavior across this chapter**

| Aspect                                       | Behavior                                  |
| -------------------------------------------- | ----------------------------------------- |
| `Db` instance mutation                       | None                                      |
| Event emission                               | None                                      |
| Connection requirement for networked methods | Yes                                       |
| Cleanup for networked methods                | Handled by `MongoClient.executeCommand()` |
| Local validation                             | Minimal or none                           |
| Raw reply normalization                      | None unless the method is itself a stub   |

> Note
> If a method in this chapter does not expose an `options` parameter, there is no helper-level path for passing `session` or other execution options through that method.

### **3. Member Map for This Chapter**

| Member                                      | Kind   | Purpose                                            | Returns           | Stable?          |
| ------------------------------------------- | ------ | -------------------------------------------------- | ----------------- | ---------------- |
| `listCommands()`                            | Method | Send `listCommands: 1` to the current database     | `Promise<object>` | ✅ Public         |
| `getProfilingStatus()`                      | Method | Send `profile: -1` to the current database         | `Promise<object>` | ✅ Public         |
| `setProfilingLevel(level, options = {})`    | Method | Send a profiling command to the current database   | `Promise<object>` | ✅ Public         |
| `getLogComponents()`                        | Method | Read log component verbosity settings from `admin` | `Promise<object>` | ✅ Public         |
| `setLogLevel(level, component)`             | Method | Update log verbosity settings in `admin`           | `Promise<object>` | ✅ Public         |
| `addUser(username, password, options = {})` | Method | Send `createUser` to the current database          | `Promise<object>` | ✅ Public         |
| `removeUser(username, options = {})`        | Method | Send `dropUser` to the current database            | `Promise<object>` | ✅ Public         |
| `authenticate()`                            | Method | Legacy compatibility stub                          | `Promise<never>`  | 🧪 Compatibility |
| `logout()`                                  | Method | Legacy compatibility stub                          | `Promise<object>` | 🧪 Compatibility |
| `printShardingStatus()`                     | Method | Shell-style diagnostic stub                        | `undefined`       | 🧪 Shell helper  |
| `commandHelp(command)`                      | Method | Shell-style documentation stub                     | `undefined`       | 🧪 Shell helper  |

### **4. Public API Reference**

#### **4.1 `listCommands()`**

##### **Signature**

```js picker
db.listCommands()
```

##### **Behavior**

| Aspect                       | Details                                                              |
| ---------------------------- | -------------------------------------------------------------------- |
| Purpose                      | Send `listCommands: 1` to the current database                       |
| Parameters                   | None                                                                 |
| Returns                      | `Promise<object>` raw reply from `db.command({ listCommands: 1 })`   |
| Side effects                 | None expected beyond command execution                               |
| State changes                | None on `Db`                                                         |
| Emitted events               | None                                                                 |
| Throws / errors              | Not-connected error from the client, plus any server/protocol errors |
| Cleanup / resource lifecycle | Connection acquisition and release handled by the client             |
| Runtime environment          | Connected RawMongo `MongoClient`                                     |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return this.command({ listCommands: 1 });
```

That means:

* It runs against the current database, not the `admin` database.
* It does not accept an `options` parameter.
* If you need a session-aware or custom execution path, use `db.command(...)` directly.

##### **Example**

```js picker
const commands = await db.listCommands();
console.log(commands);
```

---

#### **4.2 `getProfilingStatus()`**

##### **Signature**

```js picker
db.getProfilingStatus()
```

##### **Behavior**

| Aspect                       | Details                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| Purpose                      | Send `profile: -1` to the current database                       |
| Parameters                   | None                                                             |
| Returns                      | `Promise<object>` raw reply                                      |
| Side effects                 | Read-only command execution                                      |
| State changes                | None on `Db`                                                     |
| Emitted events               | None                                                             |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors |
| Cleanup / resource lifecycle | Managed by the client                                            |
| Runtime environment          | Connected RawMongo `MongoClient`                                 |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return this.command({ profile: -1 });
```

The source comment describes this as returning the current profiling level and `slowms` setting, but the method itself simply returns the raw command reply.

##### **Example**

```js picker
const profiling = await db.getProfilingStatus();
console.log(profiling);
```

---

#### **4.3 `setProfilingLevel(level, options = {})`**

##### **Signature**

```js picker
db.setProfilingLevel(level, options = {})
```

##### **Parameters**

| Parameter | Type     | Required | Default | Meaning                                                               |
| --------- | -------- | -------- | ------- | --------------------------------------------------------------------- |
| `level`   | `number` | Yes      | —       | Value assigned to the `profile` command field unless overridden later |
| `options` | `object` | No       | `{}`    | Spread into the command document                                      |

##### **Behavior**

| Aspect                       | Details                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| Purpose                      | Send a profiling update command to the current database          |
| Returns                      | `Promise<object>` raw reply                                      |
| Side effects                 | Can change database profiling behavior on the server             |
| State changes                | None on `Db`                                                     |
| Emitted events               | None                                                             |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors |
| Cleanup / resource lifecycle | Managed by the client                                            |
| Runtime environment          | Connected RawMongo `MongoClient`                                 |

##### **Confirmed implementation details**

The command is built like this:

```js picker
const cmd = { profile: level, ...options };
return this.command(cmd);
```

Important consequences:

* `options` is merged into the command document.
* `options.profile` overrides the `level` argument because `...options` is spread last.
* There is no separate execution-options path through this helper.

##### **Example — enable profiling with an extra command field**

```js picker
await db.setProfilingLevel(1, { slowms: 100 });
```

##### **Example — exact session-aware alternative**

```js picker
await db.command({ profile: 1, slowms: 100 }, { session });
```

> Warning
> `db.setProfilingLevel(level, { session })` does **not** pass `session` as a separate execution option. It merges `session` into the command document.

---

#### **4.4 `getLogComponents()`**

##### **Signature**

```js picker
db.getLogComponents()
```

##### **Behavior**

| Aspect                       | Details                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| Purpose                      | Read log component verbosity settings from the `admin` database  |
| Parameters                   | None                                                             |
| Returns                      | `Promise<object>` raw reply                                      |
| Side effects                 | Read-only command execution                                      |
| State changes                | None on `Db`                                                     |
| Emitted events               | None                                                             |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors |
| Cleanup / resource lifecycle | Managed by the client                                            |
| Runtime environment          | Connected RawMongo `MongoClient`                                 |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return this.client.executeCommand('admin', {
  getParameter: 1,
  logComponentVerbosity: 1
});
```

That means:

* It always targets the `admin` database.
* It bypasses `executeDbAdminCommand()`.
* It does not accept `options`.

##### **Example**

```js picker
const logConfig = await db.getLogComponents();
console.log(logConfig);
```

##### **When to use a lower-level alternative**

If you need execution options or a different admin command shape, use one of these instead:

```js picker
await db.executeDbAdminCommand({ getParameter: 1, logComponentVerbosity: 1 }, { session });

await db.admin().command({ getParameter: 1, logComponentVerbosity: 1 }, { session });
```

---

#### **4.5 `setLogLevel(level, component)`**

##### **Signature**

```js picker
db.setLogLevel(level, component)
```

##### **Parameters**

| Parameter   | Type              | Required | Meaning                                                                |
| ----------- | ----------------- | -------- | ---------------------------------------------------------------------- |
| `level`     | any               | Yes      | Value used in the generated `logComponentVerbosity` object             |
| `component` | `string` or falsy | No       | When truthy, becomes the dynamic property name in the generated object |

##### **Behavior**

| Aspect                       | Details                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| Purpose                      | Send a log verbosity update command to the `admin` database      |
| Returns                      | `Promise<object>` raw reply                                      |
| Side effects                 | Can change server log verbosity behavior                         |
| State changes                | None on `Db`                                                     |
| Emitted events               | None                                                             |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors |
| Cleanup / resource lifecycle | Managed by the client                                            |
| Runtime environment          | Connected RawMongo `MongoClient`                                 |

##### **Confirmed implementation details**

The method computes:

```js picker
const verbosity = component ? { [component]: level } : { verbosity: level };
return this.client.executeCommand('admin', {
  setParameter: 1,
  logComponentVerbosity: verbosity
});
```

Important consequences:

* When `component` is falsy, the payload is `{ verbosity: level }`.
* When `component` is truthy, the payload is `{ [component]: level }`.
* The method does not validate `level` or `component`.
* The method does not accept `options`.

##### **Example — set root verbosity**

```js picker
await db.setLogLevel(1);
```

This sends:

```js picker
{
  setParameter: 1,
  logComponentVerbosity: { verbosity: 1 }
}
```

##### **Example — set one component**

```js picker
await db.setLogLevel(2, 'storage');
```

This sends:

```js picker
{
  setParameter: 1,
  logComponentVerbosity: { storage: 2 }
}
```

> Note
> The code does not build nested objects for component hierarchies. It uses the exact `component` string as one computed property key.

---

#### **4.6 `addUser(username, password, options = {})`**

##### **Signature**

```js picker
db.addUser(username, password, options = {})
```

##### **Parameters**

| Parameter  | Type     | Required | Default | Meaning                          |
| ---------- | -------- | -------- | ------- | -------------------------------- |
| `username` | `string` | Yes      | —       | Initial value for `createUser`   |
| `password` | `string` | Yes      | —       | Initial value for `pwd`          |
| `options`  | `object` | No       | `{}`    | Spread into the command document |

##### **Behavior**

| Aspect                       | Details                                                              |
| ---------------------------- | -------------------------------------------------------------------- |
| Purpose                      | Send `createUser` to the current database                            |
| Returns                      | `Promise<object>` raw reply                                          |
| Side effects                 | Creates or attempts to create a user, depending on server acceptance |
| State changes                | None on `Db`                                                         |
| Emitted events               | None                                                                 |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors     |
| Cleanup / resource lifecycle | Managed by the client                                                |
| Runtime environment          | Connected RawMongo `MongoClient`                                     |

##### **Confirmed implementation details**

The command is built like this:

```js picker
const cmd = {
  createUser: username,
  pwd: password,
  roles: options.roles || ['readWrite'],
  ...options
};
return this.command(cmd);
```

Important consequences:

* The method targets the current database through `db.command(...)`.
* It initially computes a default `roles` value using `options.roles || ['readWrite']`.
* Because `...options` is spread last, conflicting keys in `options` override `createUser`, `pwd`, and `roles`.
* There is no separate execution-options path.

##### **Example — create a user with the default role logic**

```js picker
await db.addUser('app_writer', 'change-me');
```

##### **Example — create a user with explicit roles**

```js picker
await db.addUser('app_reader', 'change-me', {
  roles: ['read']
});
```

> Warning
> `addUser()` forwards the password directly into the command document as `pwd`. This method does not redact, hash, or sanitize that value in `Db`.

---

#### **4.7 `removeUser(username, options = {})`**

##### **Signature**

```js picker
db.removeUser(username, options = {})
```

##### **Parameters**

| Parameter  | Type     | Required | Default | Meaning                          |
| ---------- | -------- | -------- | ------- | -------------------------------- |
| `username` | `string` | Yes      | —       | Initial value for `dropUser`     |
| `options`  | `object` | No       | `{}`    | Spread into the command document |

##### **Behavior**

| Aspect                       | Details                                                              |
| ---------------------------- | -------------------------------------------------------------------- |
| Purpose                      | Send `dropUser` to the current database                              |
| Returns                      | `Promise<object>` raw reply                                          |
| Side effects                 | Removes or attempts to remove a user, depending on server acceptance |
| State changes                | None on `Db`                                                         |
| Emitted events               | None                                                                 |
| Throws / errors              | Not-connected error from the client, plus server/protocol errors     |
| Cleanup / resource lifecycle | Managed by the client                                                |
| Runtime environment          | Connected RawMongo `MongoClient`                                     |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return this.command({ dropUser: username, ...options });
```

Important consequences:

* `options.dropUser` overrides the `username` argument.
* There is no separate execution-options path.

##### **Example**

```js picker
await db.removeUser('app_reader');
```

---

#### **4.8 `authenticate()`**

##### **Signature**

```js picker
db.authenticate()
```

##### **Behavior**

| Aspect                       | Details                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| Purpose                      | Legacy compatibility stub                                                                                |
| Parameters                   | None                                                                                                     |
| Returns                      | Never returns successfully                                                                               |
| Side effects                 | None                                                                                                     |
| State changes                | None                                                                                                     |
| Emitted events               | None                                                                                                     |
| Throws / errors              | Always throws `Error('authenticate() is not supported. Provide auth credentials in connection string.')` |
| Cleanup / resource lifecycle | None                                                                                                     |
| Runtime environment          | Any `Db` instance; connection state does not matter because the method throws before any command is sent |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
```

This is not a partial implementation and not a deprecated best-effort path. It is an unconditional failure.

##### **Example**

```js picker
try {
  await db.authenticate();
} catch (err) {
  console.error(err.message);
  // authenticate() is not supported. Provide auth credentials in connection string.
}
```

> Warning
> Real authentication in this codebase is expected during client connection setup, not via `Db.authenticate()`.

---

#### **4.9 `logout()`**

##### **Signature**

```js picker
db.logout()
```

##### **Behavior**

| Aspect                       | Details                       |
| ---------------------------- | ----------------------------- |
| Purpose                      | Legacy compatibility stub     |
| Parameters                   | None                          |
| Returns                      | `Promise<{ ok: 1 }>`          |
| Side effects                 | None                          |
| State changes                | None on `Db` or `MongoClient` |
| Emitted events               | None                          |
| Throws / errors              | None in this implementation   |
| Cleanup / resource lifecycle | None                          |
| Runtime environment          | Any `Db` instance             |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return { ok: 1 };
```

It does **not** close the client, clear credentials, or change any driver-side auth state.

##### **Example**

```js picker
const result = await db.logout();
console.log(result); // { ok: 1 }
```

> Note
> If you need to close the connection, call `client.close()`. `logout()` does not do that.

---

#### **4.10 `printShardingStatus()`**

##### **Signature**

```js picker
db.printShardingStatus()
```

##### **Behavior**

| Aspect                       | Details                        |
| ---------------------------- | ------------------------------ |
| Purpose                      | Shell-style compatibility stub |
| Parameters                   | None                           |
| Returns                      | `undefined`                    |
| Side effects                 | Calls `console.warn(...)`      |
| State changes                | None                           |
| Emitted events               | None                           |
| Throws / errors              | None in this implementation    |
| Cleanup / resource lifecycle | None                           |
| Runtime environment          | Any `Db` instance              |

##### **Confirmed implementation details**

The method does not inspect the server. It only warns:

```js picker
console.warn("RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.");
```

That means:

* No network call happens.
* No sharding report is generated.
* The only user-visible effect is the warning message.

##### **Example**

```js picker
db.printShardingStatus();
// Warns:
// RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.
```

---

#### **4.11 `commandHelp(command)`**

##### **Signature**

```js picker
db.commandHelp(command)
```

##### **Parameters**

| Parameter | Type | Required            | Meaning                       |
| --------- | ---- | ------------------- | ----------------------------- |
| `command` | any  | No practical effect | Ignored by the implementation |

##### **Behavior**

| Aspect                       | Details                        |
| ---------------------------- | ------------------------------ |
| Purpose                      | Shell-style documentation stub |
| Returns                      | `undefined`                    |
| Side effects                 | Calls `console.warn(...)`      |
| State changes                | None                           |
| Emitted events               | None                           |
| Throws / errors              | None in this implementation    |
| Cleanup / resource lifecycle | None                           |
| Runtime environment          | Any `Db` instance              |

##### **Confirmed implementation details**

The method ignores its `command` argument and only warns:

```js picker
console.warn("RawMongo: commandHelp() is a shell-only documentation helper.");
```

There is no server lookup, no returned help text, and no formatting logic.

##### **Example**

```js picker
db.commandHelp('find');
// Warns:
// RawMongo: commandHelp() is a shell-only documentation helper.
```

### **5. Option and Override Behavior**

Several helpers in this chapter build command documents with object spread. That creates observable override rules.

#### **5.1 Override matrix**

| Method                                 | Generated fields             | Spread order      | Practical consequence                                                                  |
| -------------------------------------- | ---------------------------- | ----------------- | -------------------------------------------------------------------------------------- |
| `setProfilingLevel(level, options)`    | `profile: level`             | `...options` last | `options.profile` overrides `level`                                                    |
| `addUser(username, password, options)` | `createUser`, `pwd`, `roles` | `...options` last | `options.createUser`, `options.pwd`, and `options.roles` override the generated values |
| `removeUser(username, options)`        | `dropUser: username`         | `...options` last | `options.dropUser` overrides `username`                                                |

#### **5.2 Methods with no execution-options path**

| Method                                                                 | Why this matters                                           |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `listCommands()`                                                       | No place to pass `session`                                 |
| `getProfilingStatus()`                                                 | No place to pass `session`                                 |
| `getLogComponents()`                                                   | No place to pass `session` or any admin-command options    |
| `setLogLevel()`                                                        | No place to pass `session` or richer admin-command options |
| `authenticate()`, `logout()`, `printShardingStatus()`, `commandHelp()` | They do not execute server commands in this implementation |

#### **5.3 Exact-control alternatives**

When you need execution options or a more precise command document, these are the stable escape hatches:

```js picker
await db.command({ profile: 1, slowms: 100 }, { session });

await db.executeDbAdminCommand(
  { setParameter: 1, logComponentVerbosity: { verbosity: 1 } },
  { session }
);

await db.admin().command(
  { getParameter: 1, logComponentVerbosity: 1 },
  { session }
);
```

### **6. Relevant Recipes**

#### **6.1 Inspect the raw `listCommands` reply**

```js picker
const commands = await db.listCommands();
console.dir(commands, { depth: null });
```

Use this when you want the current implementation’s direct `listCommands: 1` wrapper without building the command by hand.

#### **6.2 Read the current profiling configuration**

```js picker
const status = await db.getProfilingStatus();
console.log(status);
```

This is the shortest supported path in `Db` for the raw `profile: -1` command.

#### **6.3 Enable profiling with a `slowms` threshold**

```js picker
await db.setProfilingLevel(1, { slowms: 100 });
```

This uses the convenience wrapper and merges `slowms` into the command document.

#### **6.4 Disable profiling with exact command control and a session**

```js picker
await db.command({ profile: 0 }, { session });
```

Use the raw command path when you need execution options that the convenience wrapper does not support cleanly.

#### **6.5 Read log component verbosity from `admin`**

```js picker
const config = await db.getLogComponents();
console.log(config);
```

This is the fixed convenience path when you do not need extra admin-command options.

#### **6.6 Set root log verbosity**

```js picker
await db.setLogLevel(1);
```

This sends:

```js picker
{
  setParameter: 1,
  logComponentVerbosity: { verbosity: 1 }
}
```

#### **6.7 Set one named component log level**

```js picker
await db.setLogLevel(2, 'storage');
```

This sends a single computed property object for the selected component.

#### **6.8 Create a user with explicit roles**

```js picker
await db.addUser('app_reader', 'change-me', {
  roles: ['read']
});
```

Use explicit roles when you do not want to rely on the wrapper’s default-role logic.

#### **6.9 Remove a user**

```js picker
await db.removeUser('app_reader');
```

This is the shortest wrapper over `dropUser`.

#### **6.10 Handle shell-only compatibility methods safely**

```js picker
try {
  await db.authenticate();
} catch (err) {
  console.error(err.message);
}

db.printShardingStatus();
db.commandHelp('aggregate');

const loggedOut = await db.logout();
console.log(loggedOut); // { ok: 1 }
```

Use this pattern when you need to account for the fact that these methods are compatibility shims, not full implementations.

### **7. Performance Characteristics and Optimization Guidance**

#### **7.1 Round-trip cost**

| Method type                                                                                                           | Network behavior            |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `listCommands`, `getProfilingStatus`, `setProfilingLevel`, `getLogComponents`, `setLogLevel`, `addUser`, `removeUser` | One command round trip each |
| `authenticate`, `logout`, `printShardingStatus`, `commandHelp`                                                        | No network round trip       |

These methods do not create cursors, streams, or long-lived server resources in `Db` itself.

#### **7.2 Allocation and state**

| Behavior                     | Cost profile                                                     |
| ---------------------------- | ---------------------------------------------------------------- |
| Networked wrappers           | Minimal local command-object construction, then command dispatch |
| `setLogLevel()`              | One small `verbosity` object allocation                          |
| `addUser()` / `removeUser()` | One command object allocation                                    |
| Compatibility stubs          | Negligible local work                                            |

#### **7.3 Practical guidance**

* Use the convenience helpers when you want their exact fixed behavior.
* Drop to `db.command(...)` or `db.admin().command(...)` when you need sessions or exact command shaping.
* Do not expect any caching, memoization, or state reuse from these helpers.
* Do not build automation around `printShardingStatus()` or `commandHelp()`. They are warning-only stubs.

### **8. Troubleshooting Matrix**

| Symptom                                                                | Likely cause                                                  | How to confirm                                                                                              | Fix                                                                        |
| ---------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `authenticate()` always fails                                          | The method is intentionally unsupported                       | Check the thrown message: `authenticate() is not supported. Provide auth credentials in connection string.` | Provide credentials during client creation / connection setup              |
| `logout()` did not close the connection                                | `logout()` is a stub that only returns `{ ok: 1 }`            | Check that `client` is still usable after `await db.logout()`                                               | Call `client.close()` when you want to disconnect                          |
| `printShardingStatus()` returned no data                               | The method is warning-only and never queries the server       | Observe the `console.warn` message                                                                          | Inspect the `config` database manually as suggested by the warning         |
| `commandHelp()` did not return help text                               | The method ignores its argument and only warns                | Pass any value and observe the same warning                                                                 | Use actual external documentation or inspect commands directly             |
| `setProfilingLevel(level, options)` did not use the `level` you passed | `options.profile` overrode it                                 | Inspect the `options` object for a `profile` key                                                            | Avoid conflicting keys or use `db.command(...)` directly                   |
| `addUser()` produced unexpected `createUser`, `pwd`, or `roles` values | Conflicting keys in `options` overrode generated values       | Inspect the `options` object for `createUser`, `pwd`, or `roles`                                            | Keep `options` limited to intended command fields                          |
| You need `session` support for `getLogComponents()` or `setLogLevel()` | These helpers do not accept `options`                         | Compare their signatures with `db.admin().command(...)`                                                     | Use `db.executeDbAdminCommand(...)` or `db.admin().command(...)` instead   |
| `Client must be connected before running operations`                   | The underlying client is not connected                        | Check whether `await client.connect()` completed successfully                                               | Connect before calling networked helpers                                   |
| The server rejected a profiling, logging, or user command              | Server-side privileges or command acceptance are insufficient | Inspect the raw error returned by the command path                                                          | Use appropriate server permissions or a lower-level command path if needed |

### **9. Security, Safety, and Compatibility Notes**

#### **9.1 Credentials and passwords**

`addUser()` places the provided password into the command document as `pwd`. This file does not redact or sanitize that value.

> Warning
> Do not log raw `addUser()` inputs or derived command objects if they may contain real credentials.

#### **9.2 Auth lifecycle expectations**

The implementation makes the auth model explicit:

* `authenticate()` is unsupported.
* `logout()` does not change driver auth state.
* Real authentication is expected to happen during client creation and connection.

That means changing authentication state on an already-created `Db` through these helpers is not supported by this file.

#### **9.3 Operational impact of logging and profiling**

`setProfilingLevel()` and `setLogLevel()` are write-style administrative commands. The code performs no client-side validation or safety checks before sending them.

Use them deliberately and prefer exact raw command paths when you need stricter control.

#### **9.4 Shell-only helpers are not operational helpers**

`printShardingStatus()` and `commandHelp()` are diagnostic compatibility stubs only.

They should not be treated as:

* data retrieval APIs
* topology inspection APIs
* documentation lookups
* automation-safe administration methods

### **10. Confirmed Implementation Notes**

| Behavior                                                                                                         | Status      | Why it matters                                        |
| ---------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------- |
| `listCommands()` sends `listCommands: 1` to the current database                                                 | ✅ Confirmed | It is a thin wrapper, not an admin helper             |
| `getProfilingStatus()` sends `profile: -1` to the current database                                               | ✅ Confirmed | Raw reply comes straight from the server              |
| `setProfilingLevel()` merges `options` into the command document                                                 | ✅ Confirmed | Conflicting keys can override `profile`               |
| `getLogComponents()` and `setLogLevel()` call `client.executeCommand('admin', ...)` directly                     | ✅ Confirmed | They do not accept helper-level execution options     |
| `addUser()` computes a default roles value but then spreads `options` last                                       | ✅ Confirmed | `options.roles` can override the apparent default     |
| `removeUser()` spreads `options` last over `dropUser`                                                            | ✅ Confirmed | `options.dropUser` can override the username argument |
| `authenticate()` always throws `authenticate() is not supported. Provide auth credentials in connection string.` | ✅ Confirmed | This is a hard failure path                           |
| `logout()` always returns `{ ok: 1 }`                                                                            | ✅ Confirmed | It does not close the client or alter auth state      |
| `printShardingStatus()` and `commandHelp()` only call `console.warn(...)`                                        | ✅ Confirmed | They are stubs, not data APIs                         |
| None of the methods in this chapter mutate the `Db` instance or emit events                                      | ✅ Confirmed | They are stateless wrappers or compatibility shims    |
