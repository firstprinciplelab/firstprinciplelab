---
title: Reusable Query Composition
description: HAPTER 19 — Reusable Query Composition Without Leaking Builder State
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/query-composition
category: Reusable Query Composition
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` is fluent, but it is also mutable. That makes one production pattern especially important:

**do not reuse a builder instance as if it were an immutable query template.**

The current `builder.js` implementation does **not** provide:

* `clone()`
* `reset()`
* `newQuery()`
* immutable chain copies
* named scopes
* middleware-style query macros
* a public way to snapshot and replay state

Every chain method mutates the same builder instance and returns `this`. Terminal helpers such as `first()`, `find()`, `value()`, `pluck()`, `exists()`, and `chunkById()` can also mutate the builder before or during execution.

So reusable query logic should be written as **functions that accept or create a fresh builder**, not as shared builder objects.

---

### **2. The Core Rule**

#### **2.1 Unsafe mental model**

```js picker
const activeUsers = User.query().where('active', true);

const first = await activeUsers.first();
const all = await activeUsers.get(); // still has limit(1)
```

This looks reasonable, but it is unsafe because `first()` calls `limit(1)` and leaves that limit on the same builder.

#### **2.2 Safe mental model**

```js picker
const activeUsers = () => User.query().where('active', true);

const first = await activeUsers().first();
const all = await activeUsers().get();
```

Now each terminal operation receives a fresh builder.

> **Tip**
> Treat reusable queries as **builder factories**, not as builder instances.

---

### **3. Builder Factories**

#### **3.1 Basic factory**

```js picker
function activeUsers() {
  return User.query().where('active', true);
}

const admins = await activeUsers()
  .where('role', 'admin')
  .get();

const firstActive = await activeUsers()
  .first();
```

This pattern is safe because each call to `activeUsers()` creates a new `QueryBuilder`.

#### **3.2 Factory with parameters**

```js picker
function usersByRole(role) {
  return User
    .query()
    .where('role', role)
    .where('active', true);
}

const admins = await usersByRole('admin').get();
const managers = await usersByRole('manager').latest().get();
```

The function returns a builder, but it does not store one globally.

#### **3.3 Factory for raw collection builders**

```js picker
function jobsTable(client) {
  return client
    .db()
    .collection('jobs')
    .table();
}

const pending = await jobsTable(client)
  .where('status', 'pending')
  .orderBy('_id', 'asc')
  .limit(100)
  .get();
```

This is the collection-backed equivalent. It returns plain documents, not model instances.

---

### **4. Composable Filter Functions**

A safer way to compose reusable logic is to write functions that accept a builder and return the same builder after adding conditions.

These are **application patterns**, not built-in RawMongo APIs.

#### **4.1 Simple filter composer**

```js picker
function onlyActive(builder) {
  return builder.where('active', true);
}

function onlyAdmins(builder) {
  return builder.where('role', 'admin');
}

const users = await onlyAdmins(
  onlyActive(User.query())
).get();
```

Because each function only uses public builder methods, this pattern avoids direct access to internals.

#### **4.2 Chain-friendly composer**

```js picker
function applyActive(builder) {
  return builder.where('active', true);
}

function applyRecent(builder) {
  return builder.latest();
}

const users = await applyRecent(
  applyActive(User.query())
).take(10).get();
```

The important rule is that the input builder should be fresh unless you intentionally want to keep its current state.

---

### **5. Filter Object Builders**

For API endpoints or dynamic search forms, avoid passing request objects directly to `where(req.query)`. Instead, build a narrow, allowed filter set.

#### **5.1 Safe filter application**

```js picker
function applyUserFilters(builder, filters) {
  if (filters.active !== undefined) {
    builder.where('active', filters.active);
  }

  if (filters.role) {
    builder.where('role', filters.role);
  }

  if (filters.minAge !== undefined) {
    builder.where('age', '>=', filters.minAge);
  }

  if (filters.maxAge !== undefined) {
    builder.where('age', '<=', filters.maxAge);
  }

  return builder;
}

const users = await applyUserFilters(User.query(), {
  active: true,
  role: 'admin',
  minAge: 18,
}).get();
```

#### **5.2 Why this is safer than `where(req.query)`**

```js picker
// Risky
User.query().where(req.query);
```

`where(object)` stores each key/value pair into the filter. The builder does not know which fields are allowed, which values are safe, or which user input should be ignored.

Use a controlled mapper instead.

---

### **6. Safe Sorting Composition**

`orderBy(column, direction)` trusts the column and treats only `"desc"` or `-1` as descending. Everything else becomes ascending.

#### **6.1 Allow-listed sorting**

```js picker
const SORT_FIELDS = new Set([
  'name',
  'email',
  'createdAt',
]);

function applySort(builder, field = 'createdAt', direction = 'desc') {
  const safeField = SORT_FIELDS.has(field) ? field : 'createdAt';
  const safeDirection = String(direction).toLowerCase() === 'desc'
    ? 'desc'
    : 'asc';

  return builder.orderBy(safeField, safeDirection);
}

const users = await applySort(
  User.query().where('active', true),
  req.query.sort,
  req.query.direction
).get();
```

#### **6.2 Why normalize direction**

```js picker
builder.orderBy('createdAt', 'DESC');
```

This sorts ascending, because the builder only treats lowercase `"desc"` or numeric `-1` as descending.

Normalize user-facing values before passing them to `orderBy()`.

---

### **7. Safe Pagination Composition**

`paginate(perPage = 15, page = 1)` assumes sensible numeric inputs. It does not clamp or validate.

#### **7.1 Pagination normalizer**

```js picker
function normalizePagination(input) {
  const perPage = Math.min(
    Math.max(Number(input.per_page) || 15, 1),
    100
  );

  const page = Math.max(Number(input.page) || 1, 1);

  return {
    perPage: Math.floor(perPage),
    page: Math.floor(page),
  };
}
```

#### **7.2 Applying pagination**

```js picker
const { perPage, page } = normalizePagination(req.query);

const result = await User
  .query()
  .where('active', true)
  .latest()
  .paginate(perPage, page);
```

> **Warning**
> `paginate()` is a direct `find()` path. It does not honor builder aggregation stages from `join()`, `leftJoin()`, or `inRandomOrder()`.

---

### **8. Cache-Aware Query Factories**

Because `cache(seconds)` only affects `get()`-based paths, cache-aware composition should make the terminal method clear.

#### **8.1 Cached list factory**

```js picker
function cachedActiveAdmins(ttl = 60) {
  return User
    .query()
    .where('active', true)
    .where('role', 'admin')
    .cache(ttl);
}

const admins = await cachedActiveAdmins(60).get();
```

This is cache-aware because `get()` contains the cache interception branch.

#### **8.2 Cache-aware first result**

```js picker
const firstAdmin = await cachedActiveAdmins(60)
  .first();
```

This is also cache-aware because `first()` calls `get()` after setting `limit(1)`.

#### **8.3 Not cache-aware even if `cache()` was called**

```js picker
const page = await cachedActiveAdmins(60)
  .paginate(25, 1);
```

This does **not** use the cache path because `paginate()` bypasses `get()`.

> **Note**
> Cache factories are useful, but they should document which terminal methods are expected.

---

### **9. Aggregation-Aware Composition**

Aggregation helpers only affect `get()`-based terminal paths.

#### **9.1 Safe aggregation read factory**

```js picker
function usersWithProfiles() {
  return User
    .query()
    .join('profiles', '_id', '=', 'user_id');
}

const rows = await usersWithProfiles()
  .where('active', true)
  .get();
```

This uses aggregation mode because `join()` sets `_isAggregation = true`, and `get()` responds to that mode.

#### **9.2 Unsafe assumption**

```js picker
const page = await usersWithProfiles()
  .paginate(10, 1);
```

This does **not** run the `$lookup` pipeline. `paginate()` uses `countDocuments()` plus direct `find()`.

#### **9.3 Recommended naming**

Use names that make the terminal expectation clear:

```js picker
function usersWithProfilesForGet() {
  return User
    .query()
    .join('profiles', '_id', '=', 'user_id');
}
```

That name is verbose, but it prevents the common mistake of assuming all terminal methods honor aggregation state.

---

### **10. Atomic Operation Composition**

Builder atomic helpers have overload rules. Reusable atomic helpers should prefer explicit arguments.

#### **10.1 Safe explicit atomic helper**

```js picker
async function activateUserByEmail(email) {
  return User
    .query()
    .findOneAndUpdate(
      { email },
      { $set: { active: true } },
      { returnDocument: 'after' }
    );
}
```

This avoids overload ambiguity because all three arguments are present.

#### **10.2 Avoid ambiguous two-argument option shapes**

```js picker
// Risky with builder atomics
await User
  .query()
  .where('email', email)
  .findOneAndUpdate(
    { $set: { active: true } },
    { includeResultMetadata: true }
  );
```

The builder does not recognize `includeResultMetadata` as one of the 2-argument option-detection keys, so this call can be misinterpreted.

#### **10.3 Safer metadata path**

```js picker
const result = await User.native().findOneAndUpdate(
  { email },
  { $set: { active: true } },
  {
    includeResultMetadata: true,
    returnDocument: 'after',
  }
);
```

Use the raw collection path when metadata matters.

---

### **11. Reusable Write Helpers**

Builder write helpers are simple and set-based. Compose them only when their semantics match the job.

#### **11.1 Safe bulk update helper**

```js picker
async function markInactiveUsersArchived() {
  return User
    .query()
    .where('active', false)
    .update({ archived: true });
}
```

This is safe when you intentionally want:

```js picker
updateMany(filter, { $set: data })
```

#### **11.2 Unsafe generic update helper**

```js picker
async function applyUpdate(filter, update) {
  return User
    .query()
    .where(filter)
    .update(update);
}
```

This is risky if callers pass update operators:

```js picker
await applyUpdate(
  { status: 'pending' },
  { $inc: { retries: 1 } }
);
```

The builder wraps that in `$set`, which is not a generic operator update.

#### **11.3 Safer operator-rich write helper**

```js picker
async function incrementRetriesForPendingJobs() {
  return Job.native().updateMany(
    { status: 'pending' },
    { $inc: { retries: 1 } }
  );
}
```

Use raw collection APIs when you need operator-level control.

---

### **12. Relation Query Composition**

Most relationship helpers return model-backed builders, so the same factory and composition rules apply.

#### **12.1 Safe relation query**

```js picker
function publishedPostsFor(user) {
  return user
    .hasMany(Post)
    .where('published', true);
}

const posts = await publishedPostsFor(user)
  .latest()
  .take(10)
  .get();
```

This returns a fresh relation builder each time the function is called.

#### **12.2 Avoid storing relation builders**

```js picker
const posts = user.hasMany(Post);

const firstPost = await posts.first();
const allPosts = await posts.get(); // still limited to 1
```

Relation builders are normal `QueryBuilder` instances. They are mutable and should not be reused after mutating terminal helpers.

#### **12.3 Safe relation counts**

```js picker
const count = await user
  .hasMany(Post)
  .where('published', true)
  .count();
```

Remember that `count()` only uses `_filter`. If a relation uses aggregation internals, such as `hasManyThrough()`, `count()` does not count the final aggregation result. Use a lower-level aggregation path if you need exact post-lookup counts.

---

### **13. Avoiding Shared Global Builders**

Do not do this:

```js picker
// Bad: shared mutable builder
export const activeUsers = User.query().where('active', true);
```

Every import receives the same builder object. Any consumer can mutate it.

```js picker
await activeUsers.first(); // leaves limit(1)
await activeUsers.pluck('email'); // leaves projection
```

#### **13.1 Export factories instead**

```js picker
// Good: fresh builder per call
export function activeUsers() {
  return User.query().where('active', true);
}
```

Consumers now get isolated query state:

```js picker
const first = await activeUsers().first();
const emails = await activeUsers().pluck('email');
const rows = await activeUsers().get();
```

---

### **14. Avoiding Hidden Projection Carry-Forward**

Projection helpers are especially easy to leak.

#### **14.1 Risky code**

```js picker
const q = User.query().where('active', true);

const emails = await q.pluck('email');
const rows = await q.get();
```

The second query still has projection for `email`.

#### **14.2 Safe code**

```js picker
const emails = await User
  .query()
  .where('active', true)
  .pluck('email');

const rows = await User
  .query()
  .where('active', true)
  .get();
```

#### **14.3 Reusable helper**

```js picker
function activeUserQuery() {
  return User.query().where('active', true);
}

const emails = await activeUserQuery().pluck('email');
const rows = await activeUserQuery().get();
```

---

### **15. Avoiding Hidden Limit Carry-Forward**

Limit leaks most often come from `first()`, `find()`, `value()`, and `exists()`.

#### **15.1 Risky code**

```js picker
const q = User.query().where('active', true);

const exists = await q.exists();
const rows = await q.get(); // still limit(1)
```

#### **15.2 Safe code**

```js picker
const exists = await User.query().where('active', true).exists();
const rows = await User.query().where('active', true).get();
```

---

### **16. Safe Composition Checklist**

| Pattern                                          | Safe? | Why                                |
| ------------------------------------------------ | ----: | ---------------------------------- |
| Exporting `User.query().where(...)` directly     |    No | exports one shared mutable builder |
| Exporting `() => User.query().where(...)`        |   Yes | fresh builder per call             |
| Passing a fresh builder through filter functions |   Yes | state is local to one chain        |
| Reusing a builder after `first()`                | Risky | limit remains set                  |
| Reusing a builder after `pluck()`                | Risky | projection remains set             |
| Reusing a builder after `chunkById()`            | Risky | `_id` boundary and sort remain set |
| Using explicit atomic overloads                  |   Yes | avoids inference bugs              |
| Using builder `update()` for `$set` updates      |   Yes | matches implementation             |
| Using builder `update()` for arbitrary operators |    No | builder wraps data in `$set`       |
| Using `paginate()` after `join()`                | Risky | aggregation pipeline is ignored    |

---

### **17. Recommended Application Structure**

A clean RawMongo application often keeps reusable query logic in small factory functions.

#### **17.1 Example query module**

```js picker
// userQueries.js

export function activeUsers() {
  return User.query().where('active', true);
}

export function admins() {
  return activeUsers().where('role', 'admin');
}

export function recentlyCreatedUsers() {
  return User.query().latest();
}

export function usersForSearch(filters) {
  let q = User.query();

  if (filters.active !== undefined) {
    q = q.where('active', filters.active);
  }

  if (filters.role) {
    q = q.where('role', filters.role);
  }

  if (filters.emailLike) {
    q = q.where('email', 'like', `%${filters.emailLike}%`);
  }

  return q;
}
```

#### **17.2 Usage**

```js picker
const rows = await admins()
  .take(10)
  .get();

const page = await usersForSearch(filters)
  .orderBy('createdAt', 'desc')
  .paginate(25, 1);
```

Each function returns a fresh builder. No shared state leaks between consumers.

---

### **18. What Not to Abstract**

Some builder behaviors are explicit enough that hiding them behind vague helpers can make code less safe.

#### **18.1 Avoid vague terminal wrappers**

```js picker
// Not ideal
async function fetchUsers(q) {
  return q.get();
}
```

This hides whether the builder has aggregation state, cache state, projection state, or limit state.

#### **18.2 Prefer intent-specific wrappers**

```js picker
async function fetchActiveAdminList(limit = 50) {
  return User
    .query()
    .where('active', true)
    .where('role', 'admin')
    .limit(limit)
    .get();
}
```

This creates and terminates its own builder inside one function, so the full query shape is local and easier to audit.

---

### **19. Chapter Summary**

Reusable `QueryBuilder` logic should be built around **fresh builders**, not shared builder instances.

The safest patterns are:

* export query factory functions, not builder objects
* compose filters through functions that receive a fresh builder
* validate and normalize dynamic input before applying it
* avoid reusing builders after mutating terminal helpers
* use explicit atomic overloads
* keep builder `update()` for `$set` semantics only
* drop to `Model.native()` or `Collection` when the abstraction becomes too broad

That style preserves the benefits of RawMongo’s fluent builder while avoiding the biggest risk in the module: accidental state carry-forward.