---
title: Security Threat Model
description: CHAPTER 18 — Security Threat Model and Hardening Guide
section: rawmongo-model
docPath: rawmongo/model
category: Security Threat Model
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` is not a security framework. It is a model-aware convenience layer over RawMongo’s collection and query APIs. That means security comes from using the module’s boundaries correctly: whitelist input before it reaches a model, treat raw filters and raw commands as trusted application code, serialize explicitly at output boundaries, namespace caches in multi-database deployments, and avoid confusing output redaction with storage protection.

This chapter documents the concrete security-relevant behaviors visible in the source and turns them into safe production patterns.

---

### **1. Security Boundary Summary**

| Boundary         | What `Model` does                                                    | What application code must do                               |
| ---------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| input assignment | accepts arbitrary enumerable fields through constructor and `fill()` | whitelist request input before passing it to models         |
| validation       | validates declared schema fields on instance `save()` only           | validate raw/static writes separately                       |
| unknown fields   | preserves undeclared fields                                          | strip unwanted fields before construction or save           |
| output redaction | removes top-level `hidden` fields in `toJSON()`                      | deep-redact nested data yourself                            |
| query filters    | forwards raw filters and builder-generated filters                   | never pass untrusted objects directly as filters            |
| raw commands     | forwards command payloads to collection helpers                      | restrict raw command helpers to trusted code paths          |
| cache            | query cache key is not permission-aware or database-aware            | namespace cache and include authorization in query design   |
| polymorphism     | `morphTo()` trusts stored type/id fields                             | register allowed model types and validate stored morph data |
| change streams   | returns raw change stream documents                                  | redact before logging or broadcasting changes               |

> **Warning**
> `Model` gives you tools for structure and convenience. It does not automatically provide authorization, input sanitization, field-level access control, deep redaction, or transaction-safe policy enforcement.

---

### **2. Input Assignment Risks**

#### **2.1 Constructor assignment**

The constructor stores incoming data directly:

```js picker
const user = new User(req.body);
```

That means every enumerable key in `req.body` becomes part of `user._doc`.

##### **Risk**

Untrusted input can assign fields such as:

* `_id`
* `role`
* `is_admin`
* `deletedAt`
* internal status fields
* polymorphic type/id fields
* fields not declared in `schema`

#### **2.2 `fill()` assignment**

`fill(attributes)` loops through every enumerable key and calls `set(key, value)`.

```js picker
user.fill(req.body);
```

This is mutator-aware, but it is not guarded. It does not check an allow-list.

#### **2.3 Safe pattern: whitelist first**

```js picker
const attrs = {
  email: req.body.email,
  first_name: req.body.first_name,
  last_name: req.body.last_name,
};

const user = await User.create(attrs);
```

For updates:

```js picker
user.fill({
  first_name: req.body.first_name,
  last_name: req.body.last_name,
});

await user.save();
```

> **Warning**
> A `schema` does not make mass assignment safe. The validator does not strip unknown fields.

---

### **3. Validation Is Not Sanitization**

Instance `save()` calls `validate()`, and `validate()` delegates to `Validator.validate(...)` only when the model class defines `schema`.

That gives you schema checks on instance persistence, but it does not turn `Model` into a strict document sanitizer.

#### **3.1 What schema validation can protect**

| Protection         | Supported on instance `save()`? | Notes                                        |
| ------------------ | ------------------------------- | -------------------------------------------- |
| required fields    | Yes                             | handled through `schema` rules               |
| simple type checks | Yes                             | supported by `Validator`                     |
| enum checks        | Yes                             | supported by `Validator`                     |
| numeric min/max    | Yes                             | supported by `Validator`                     |
| regex match checks | Yes                             | supported by `Validator`                     |
| schema defaults    | Yes                             | when defaults are declared in `schema` rules |

#### **3.2 What schema validation does not protect**

| Missing protection          | Consequence                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------- |
| unknown-field stripping     | extra fields remain in `_doc`                                                       |
| guarded/fillable assignment | users can assign any key you pass through                                           |
| deep nested validation      | nested object rules are not a full recursive schema system                          |
| type coercion               | strings are not converted into numbers, booleans, or dates                          |
| raw write validation        | `insertOne`, `updateOne`, builder writes, and `native()` bypass instance validation |
| authorization               | validation does not know who the user is or what they may change                    |

#### **3.3 Safe pattern: validate and sanitize separately**

```js picker
function userInput(body) {
  return {
    email: String(body.email ?? ""),
    first_name: String(body.first_name ?? ""),
    last_name: String(body.last_name ?? ""),
  };
}

const user = await User.create(userInput(req.body));
```

For sensitive updates:

```js picker
const allowedProfileUpdate = {
  display_name: req.body.display_name,
  bio: req.body.bio,
};

user.fill(allowedProfileUpdate);
await user.save();
```

---

### **4. `_id` and Identity Safety**

`Model` treats `_id` as just another document field in several places.

#### **4.1 Constructor can accept `_id`**

```js picker
const user = new User({ _id: req.body._id, email: req.body.email });
```

If that `_id` is truthy, `save()` takes the update branch rather than insert branch.

#### **4.2 `set("_id", value)` syncs the mirror**

```js picker
user.set("_id", someId);
```

This writes `user._doc._id` and synchronizes `user._id`.

#### **4.3 Direct `_doc._id` writes bypass mirror sync**

```js picker
user._doc._id = someId;
```

This changes persistence behavior but does not automatically update `user._id`.

#### **Hardening guidance**

| Scenario               | Safer approach                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| user-created documents | do not accept `_id` from request bodies unless your app explicitly supports client-assigned ids |
| updates by id          | use server-trusted route params or authenticated context, not body-provided `_id`               |
| changing `_id`         | avoid in normal app code                                                                        |
| custom id types        | normalize before assigning to `_doc`                                                            |

> **Warning**
> `save()` checks truthiness, not `null`/`undefined` specifically. Falsy custom identifiers such as `0`, `""`, or `false` are treated as missing and trigger insert behavior.

---

### **5. Output Redaction and Serialization Safety**

`toJSON()` is the model’s serialization boundary:

1. shallow-clone `_doc`
2. compute `appends`
3. remove `hidden`

#### **5.1 `hidden` is top-level only**

```js picker
class User extends Model {
  static hidden = ["password"];
}
```

This removes:

```js picker
{ password: "secret" }
```

from `toJSON()` output.

It does not remove nested fields such as:

```js picker
{
  profile: {
    password: "secret"
  }
}
```

unless your own serializer does so.

#### **5.2 `hidden` is not storage protection**

This field still exists in `_doc`:

```js picker
user._doc.password;
```

It can still be returned by raw reads:

```js picker
await User.findOne({ email });
await User.native().findOne({ email });
```

#### **5.3 `toJSON()` is shallow**

Nested objects and arrays are shared references.

```js picker
const output = user.toJSON();
output.profile.internal = "changed";
```

If `profile` is an object from `_doc`, this can mutate nested model state.

#### **5.4 Safe public serializer**

```js picker
class User extends Model {
  static hidden = ["password", "reset_token"];

  toPublicJSON() {
    const output = structuredClone(this.toJSON());

    if (output.profile) {
      delete output.profile.internal_notes;
    }

    return output;
  }
}
```

> **Tip**
> Use `toJSON()` as the base model serializer, then add an application-specific serializer when you need nested redaction, role-specific output, or immutable response payloads.

---

### **6. Query Filter Safety**

`Model` exposes both builder-based and raw filter-based query paths.

#### **6.1 Raw filters are passed through**

These are raw filter paths:

```js picker
User.find({ role: "admin" });
User.findOne({ email: req.query.email });
User.updateOne(filter, update);
User.deleteMany(filter);
User.native().find(filter);
```

`Model` does not sanitize those filter objects.

#### **6.2 QueryBuilder object form also accepts objects**

```js picker
User.where({
  role: "admin",
  active: true,
});
```

The builder converts object keys into filter entries. It does not enforce an allow-list of fields.

#### **6.3 Safe pattern: build filters explicitly**

Instead of this:

```js picker
const users = await User.find(req.query).toArray();
```

use this:

```js picker
const filter = {};

if (typeof req.query.email === "string") {
  filter.email = req.query.email;
}

if (req.query.active === "true") {
  filter.active = true;
}

const users = await User.find(filter).toArray();
```

For hydrated reads:

```js picker
let query = User.query();

if (typeof req.query.email === "string") {
  query = query.where("email", req.query.email);
}

const users = await query.get();
```

#### **6.4 Do not expose operator objects directly**

Risky:

```js picker
await User.findOne({
  email: req.body.email,
  password: req.body.password,
});
```

If the request body can contain objects instead of strings, your application may accidentally pass operator-shaped values into a raw MongoDB filter.

Safer:

```js picker
const email = String(req.body.email ?? "");
const password = String(req.body.password ?? "");

await User.findOne({ email, password });
```

---

### **7. Regex and `like` Query Safety**

`QueryBuilder` supports a `"like"` operator by converting `%` into `.*` and constructing a case-insensitive `RegExp`.

```js picker
User.where("email", "like", "%@example.com");
```

The implementation does not escape other regex metacharacters.

#### **Risk**

User input containing regex syntax can change the query’s meaning.

Examples of special characters that can affect regex behavior:

```text
. + * ? ^ $ { } ( ) | [ ] \
```

#### **Safe pattern: escape user input before `like`**

```js picker
function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const term = escapeRegex(req.query.term ?? "");

const users = await User
  .where("email", "like", `%${term}%`)
  .get();
```

#### **When exact match is better**

Prefer this when wildcards are not required:

```js picker
const user = await User.where("email", String(req.query.email ?? "")).first();
```

> **Warning**
> Treat `"like"` as a regex-building helper, not a general-purpose safe search API.

---

### **8. Raw Write and Command Safety**

Static raw methods and `native()` are powerful because they preserve collection behavior. That also means they trust what you pass in.

#### **8.1 Raw writes bypass instance validation**

These paths do not call instance `validate()`:

```js picker
await User.insertOne(doc);
await User.insertMany(docs);
await User.updateOne(filter, update);
await User.updateMany(filter, update);
await User.replaceOne(filter, replacement);
await User.deleteMany(filter);
await User.native().updateOne(filter, update);
```

#### **8.2 Command-like helpers should be restricted**

Use extra care with:

| Helper                            | Why it is sensitive                          |
| --------------------------------- | -------------------------------------------- |
| `findAndModify(options)`          | forwards command-style options               |
| `mapReduce(map, reduce, options)` | stringifies and forwards functions           |
| `validate(options)`               | runs collection validation command           |
| `drop()`                          | deletes a collection                         |
| `renameCollection(...)`           | changes collection namespace                 |
| sharding helpers                  | admin-style deployment operations            |
| search index helpers              | modifies Atlas Search index definitions      |
| `native()`                        | exposes the full RawMongo collection surface |

#### **Hardening pattern**

Keep raw operations in trusted service functions, not request handlers:

```js picker
class UserMaintenance {
  static clearExpiredResetTokens(now = new Date()) {
    return User.updateMany(
      { reset_token_expires_at: { $lt: now } },
      { $unset: { reset_token: "", reset_token_expires_at: "" } }
    );
  }
}
```

Avoid:

```js picker
await User.updateMany(req.body.filter, req.body.update);
```

---

### **9. Caching Safety**

`Model.setCache(cache)` injects a cache engine into new model builders. The builder only uses the cache when `.cache(seconds)` is called.

#### **9.1 Cache key contents**

The built-in query cache key is generated from:

* collection name
* filter
* options
* pipeline

It does not include:

* database name
* authenticated user identity
* request role/permission context
* tenant id unless tenant id is inside the filter/options/pipeline

#### **9.2 Multi-database risk**

Two databases using the same collection name and same query shape can collide if they share one cache engine.

##### **Safer pattern**

```js picker
function namespacedCache(namespace, cache) {
  return {
    getOrFetch(key, fn, ttl) {
      return cache.getOrFetch(`${namespace}:${key}`, fn, ttl);
    },
  };
}

PrimaryUser.setCache(namespacedCache("primary", cache));
ArchiveUser.setCache(namespacedCache("archive", cache));
```

#### **9.3 Authorization risk**

The cache layer does not know who is making the request.

Risky pattern:

```js picker
const docs = await Report.where("status", "published").cache(300).get();
```

This may be safe for public reports, but not for user-specific records unless the query itself includes the user/tenant boundary.

Safer:

```js picker
const docs = await Report
  .where("owner_id", currentUser._id)
  .where("status", "published")
  .cache(60)
  .get();
```

> **Warning**
> Do not cache authorization-sensitive queries unless the authorization boundary is part of the query key or enforced outside the cache.

---

### **10. Polymorphic Relation Safety**

`morphTo(name)` reads:

```js picker
`${name}_id`
`${name}_type`
```

from the current document.

It then:

1. resolves the type in `Model._registry`
2. falls back to a dynamic model using `type.toLowerCase() + "s"` when no registration exists
3. queries the related model by id

#### **10.1 Risk**

If stored morph type values are untrusted or inconsistent, fallback resolution can query unexpected collections.

#### **10.2 Hardening pattern: explicit registration**

```js picker
Model.register(Post);
Model.register(Video);
Model.register(Comment);
```

or:

```js picker
Model.registerAs("Article", Post);
```

#### **10.3 Validate morph writes**

When creating polymorphic records, do not accept arbitrary type strings.

```js picker
const allowedTypes = new Set(["Post", "Video"]);

if (!allowedTypes.has(req.body.commentable_type)) {
  throw new Error("Invalid commentable type");
}
```

Then write only validated values:

```js picker
await Comment.create({
  body: req.body.body,
  commentable_id: parentId,
  commentable_type: req.body.commentable_type,
});
```

> **Warning**
> `morphMany()` uses `this.constructor.name` for the stored type filter. It does not consult `registerAs()` aliases.

---

### **11. Change Stream Exposure**

`Model.watch()` returns a raw `ChangeStream`.

```js picker
const stream = User.watch();
```

It is not model-aware and does not apply:

* `hidden`
* `appends`
* `toJSON()`
* authorization rules
* field redaction

#### **Risk**

Change documents may contain raw document data or operational metadata that should not be sent directly to clients or logs.

#### **Safe pattern**

```js picker
const stream = User.watch();

stream.on("change", (change) => {
  const safe = {
    operationType: change.operationType,
    documentKey: change.documentKey,
  };

  auditLogger.info(safe);
});
```

For public broadcast systems, transform and authorize before sending:

```js picker
stream.on("change", async (change) => {
  if (change.operationType !== "insert") return;

  const user = await User.findById(change.documentKey?._id);
  if (!user) return;

  broadcast(user.toPublicJSON());
});
```

> **Warning**
> A change stream is a collection-level feed, not a model serialization path.

---

### **12. Debug Logging Safety**

`QueryBuilder.dump()` prints filter, pipeline, and options using `console.log()`. `dd()` calls `dump()` and then exits the process.

#### **12.1 Sensitive data risk**

Queries can contain:

* emails
* tokens
* tenant ids
* internal flags
* raw filter conditions
* comments/options

Avoid `dump()` in production logs unless data is safe to expose.

#### **12.2 Availability risk**

`dd()` calls:

```js picker
process.exit(1);
```

Never call it in a server request path.

#### **Safe pattern**

Use controlled logging:

```js picker
logger.debug({
  collection: User.collectionName,
  operation: "active-users-query",
});
```

Avoid logging full filters when they may contain user data.

---

### **13. Security Hardening Recipes**

#### **13.1 Safe create from request input**

```js picker
function createUserInput(body) {
  return {
    email: String(body.email ?? ""),
    first_name: String(body.first_name ?? ""),
    last_name: String(body.last_name ?? ""),
  };
}

const user = await User.create(createUserInput(req.body));
```

#### **13.2 Safe profile update**

```js picker
const user = await User.findById(currentUser._id);

if (!user) {
  throw new Error("User not found");
}

user.fill({
  display_name: req.body.display_name,
  bio: req.body.bio,
});

await user.save();
```

#### **13.3 Safe exact lookup**

```js picker
const email = String(req.body.email ?? "");

const user = await User.where("email", email).first();
```

#### **13.4 Safe wildcard search**

```js picker
function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const term = escapeRegex(req.query.term ?? "");

const users = await User
  .where("email", "like", `%${term}%`)
  .limit(20)
  .get();
```

#### **13.5 Safe raw update wrapper**

```js picker
class UserAdminActions {
  static deactivateUser(userId) {
    return User.updateOne(
      { _id: userId },
      { $set: { active: false } }
    );
  }
}
```

#### **13.6 Safe public serialization**

```js picker
class User extends Model {
  static hidden = ["password", "reset_token"];

  toPublicJSON() {
    const output = structuredClone(this.toJSON());

    if (output.profile) {
      delete output.profile.private_notes;
    }

    return output;
  }
}
```

#### **13.7 Safe cache namespace**

```js picker
function withNamespace(namespace, cache) {
  return {
    getOrFetch(key, fn, ttl) {
      return cache.getOrFetch(`${namespace}:${key}`, fn, ttl);
    },
  };
}

User.setCache(withNamespace("app:users", cache));
```

#### **13.8 Safe polymorphic boot**

```js picker
await new MongoClient(process.env.MONGO_URL).connect();

Model.register(Post);
Model.register(Video);
Model.register(Comment);
```

---

### **14. Security Review Checklist**

Use this checklist before exposing a `Model` workflow to external input.

| Question                                                                                    | Safe answer                    |
| ------------------------------------------------------------------------------------------- | ------------------------------ |
| Is request input whitelisted before `create()` or `fill()`?                                 | Yes                            |
| Can the request assign `_id`, role, owner, tenant, or status fields?                        | No, unless explicitly intended |
| Does schema validation strip unknown fields?                                                | No — strip them yourself       |
| Are raw filters built from explicit fields only?                                            | Yes                            |
| Are raw update operators trusted application code?                                          | Yes                            |
| Does the output pass through `toJSON()` or a stricter serializer?                           | Yes                            |
| Are nested sensitive fields redacted manually?                                              | Yes                            |
| Are cached queries safe for the current tenant/user boundary?                               | Yes                            |
| Is the cache namespaced for the database/tenant context?                                    | Yes                            |
| Are polymorphic types restricted to allowed model classes?                                  | Yes                            |
| Are change stream payloads redacted before logging/broadcasting?                            | Yes                            |
| Are `dump()` and `dd()` disabled in production paths?                                       | Yes                            |
| Are destructive helpers like `drop()` and `renameCollection()` isolated from request input? | Yes                            |

---

### **15. Security Anti-Pattern Matrix**

| Anti-pattern                                        | Risk                                       | Safer alternative                                     |
| --------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------- |
| `User.create(req.body)`                             | mass assignment                            | whitelist fields first                                |
| `user.fill(req.body)`                               | arbitrary field mutation                   | pass explicit field object                            |
| `User.findOne(req.body)`                            | filter/operator injection                  | build filter from typed scalars                       |
| `User.updateMany(req.body.filter, req.body.update)` | arbitrary bulk write                       | trusted service method with fixed filter/update shape |
| relying on `hidden` to protect storage              | field still exists in `_doc` and raw reads | use output serializers and storage design             |
| caching broad queries without user/tenant boundary  | cross-user data reuse                      | include boundary in query or avoid cache              |
| relying on morph fallback in production             | unexpected collection resolution           | explicit `Model.register(...)`                        |
| broadcasting raw change stream events               | sensitive data exposure                    | transform/redact before output                        |
| calling `dd()` in a server path                     | process exit                               | use controlled logging                                |
| using `like` with raw user input                    | regex meaning changes                      | escape input or use exact matches                     |

---

### **16. Final Hardening Guidance**

A safe production posture for `Model` is:

```text
trusted boot code:
  connect client
  configure cache namespace
  register polymorphic models

trusted model definitions:
  collectionName
  schema
  hidden/appends
  accessors/mutators
  relation wrappers

request boundary:
  whitelist input
  normalize scalar values
  build filters explicitly
  avoid raw operator objects from users

output boundary:
  serialize deliberately
  deep-redact when needed
  do not expose raw change stream documents

operations boundary:
  isolate raw commands
  isolate destructive helpers
  avoid dd()/dump() in production
```

`Model` is safe to use in production when these boundaries are explicit. It becomes risky when convenience methods are treated as sanitizers, authorization checks, or full ORM policy enforcement.


