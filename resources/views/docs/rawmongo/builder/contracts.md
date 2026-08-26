---
title: Runtime Type Contracts
description: CHAPTER 17 — Runtime Type Contracts, Loose Inputs, and Defensive Usage
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/contracts
category: Runtime Type Contracts
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---
 *(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`QueryBuilder` is written as plain JavaScript. It does not include TypeScript annotations, runtime schema validation, argument guards for most methods, or defensive normalization for every input shape.

That is intentional in the sense that the module stays small and fast, but it creates an important production rule:

**`QueryBuilder` expects callers to pass valid query-builder inputs. It records most values directly and lets lower collection/cursor layers fail later if the shape is invalid.**

This chapter documents those runtime contracts so consumers know what the builder checks, what it does not check, and how to write safer wrappers around it when accepting untrusted or dynamic input.

---

### **2. High-Level Runtime Contract**

#### **2.1 What the constructor expects**

```js picker
new QueryBuilder(collection, modelClass = null, cache = null)
```

| Argument     | Expected shape                                                                                       |           Checked by builder? | What happens if wrong                                          |
| ------------ | ---------------------------------------------------------------------------------------------------- | ----------------------------: | -------------------------------------------------------------- |
| `collection` | Object with methods such as `find`, `aggregate`, `countDocuments`, write helpers, and atomic helpers | Only partially in `explain()` | Most terminal methods fail later with normal JavaScript errors |
| `modelClass` | Constructable class, optionally with static `_hydrateMany()`                                         |                            No | Hydration can fail at execution time                           |
| `cache`      | Object with `getOrFetch(key, fetcher, ttl)`                                                          |                            No | Cache-enabled `get()` can throw when calling missing method    |

The constructor only stores these values and initializes state. It does not verify that `collection` is a RawMongo `Collection`, that `modelClass` is constructable, or that `cache` implements the expected method.

> **Note**
> The builder is dependency-injected. It assumes adjacent RawMongo layers such as `Collection.table()` and `Model.query()` pass correct dependencies.

---

### **3. Method Input Validation Matrix**

#### **3.1 Builder methods that mostly trust inputs**

| Method                                            | Input accepted by code                | Validation performed                     | Risk                                                      |
| ------------------------------------------------- | ------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| `project(spec)`                                   | any value                             | none                                     | invalid projection forwarded later                        |
| `hint(indexSpec)`                                 | any value                             | none                                     | invalid hint forwarded later on normal `find()` path      |
| `collation(spec)`                                 | any value                             | none                                     | invalid collation forwarded later on normal `find()` path |
| `comment(text)`                                   | any value                             | none                                     | stored as-is                                              |
| `maxTimeMS(ms)`                                   | any value                             | none                                     | invalid value forwarded later on normal `find()` path     |
| `readConcern(level)`                              | any value                             | wraps as `{ level }`                     | invalid level forwarded later                             |
| `cache(seconds)`                                  | any value                             | only later compared with `> 0`           | strings or non-numbers may behave unexpectedly            |
| `select(...columns)`                              | strings or arrays expected            | only checks `Array.isArray()`            | non-string keys become object property keys               |
| `where(...)`                                      | object, 2-arg, or 3-arg form expected | overload logic only                      | invalid operators fall back to equality-style assignment  |
| `whereIn(column, values)`                         | array expected for Mongo `$in`        | array check only for `_id` casting       | non-array values can be stored as `$in`                   |
| `whereBetween(column, [min, max])`                | iterable pair expected                | JavaScript parameter destructuring only  | non-iterable second argument throws immediately           |
| `join(table, localField, operator, foreignField)` | strings expected                      | none                                     | invalid `$lookup` shape forwarded later                   |
| `orderBy(column, direction)`                      | field + direction expected            | only maps `"desc"` or `-1` to descending | all other directions become ascending                     |
| `skip(value)` / `limit(value)`                    | numbers expected                      | none                                     | invalid values forwarded later                            |
| `paginate(perPage, page)`                         | positive numbers expected             | none                                     | strange metadata or invalid driver values possible        |
| `chunk(count, callback)`                          | positive count + function expected    | none                                     | callback/count failures occur during iteration            |
| `findOneAndUpdate(...)`                           | overload-shaped args expected         | narrow option detection only             | valid-looking options can be misclassified                |

The builder’s design is permissive. It records state quickly and relies on the caller to use correct shapes.

---

### **4. Field Names and Projection Inputs**

#### **4.1 `select(...columns)` converts values into projection keys**

`select()` expects field names:

```js picker
select('name', 'email')
select(['name', 'email'])
```

Internally, it writes:

```js picker
this._options.projection[col] = 1;
```

That means non-string values still become object keys if passed accidentally.

##### **Risky input**

```js picker
await User.query()
  .select({ field: 'email' })
  .get();
```

This does not create a structured projection. It creates a projection key based on JavaScript object key coercion.

##### **Safer wrapper**

```js picker
function safeSelect(builder, fields) {
  for (const field of fields) {
    if (typeof field !== 'string' || field.length === 0) {
      throw new TypeError('select fields must be non-empty strings');
    }
  }

  return builder.select(fields);
}
```

> **Tip**
> Validate dynamic field lists before passing them into `select()`, `orderBy()`, `where()`, or `pluck()`.

---

#### **4.2 `project(spec)` replaces projection without validation**

`project(spec)` directly assigns:

```js picker
this._options.projection = spec;
```

It does not check that `spec` is an object, that values are valid projection flags, or that include/exclude rules are consistent.

##### **Good use**

```js picker
await User.query()
  .project({ name: 1, email: 1, _id: 0 })
  .get();
```

##### **Risky use**

```js picker
await User.query()
  .project(null)
  .get();
```

The builder will accept it. Any failure happens later in the collection/cursor path.

---

### **5. Filter Input Contracts**

#### **5.1 `where()` supports only its implemented overloads**

Supported patterns are:

```js picker
where('age', 18)
where('age', '>=', 18)
where({ role: 'admin', active: true })
```

Anything else is interpreted through the same small overload parser.

##### **Operator fallback**

If the operator is not one of the recognized cases, the builder falls back to:

```js picker
filter[column] = value;
```

So this:

```js picker
where('age', 'approximately', 18)
```

does not throw. It stores:

```js picker
{ age: 18 }
```

because the unrecognized operator path falls through to assigning the value.

> **Warning**
> Unknown operators are not rejected. They silently become default assignment behavior.

---

#### **5.2 Object-form `where()` is shallow**

```js picker
where({ role: 'admin', active: true })
```

is expanded key-by-key as equality conditions.

The builder does not deep-validate nested objects. If you pass Mongo operator documents manually, they are treated as values through the equality path.

##### **Example**

```js picker
await User.query()
  .where({ age: { $gte: 18 } })
  .get();
```

The resulting filter is effectively:

```js picker
{ age: { $gte: 18 } }
```

That works because the value is stored directly, not because the builder has a full Mongo operator parser.

---

#### **5.3 `_id` casting is limited and method-specific**

The builder auto-casts `_id` values in some places, but not uniformly:

| Method                      | Cast behavior                                     |
| --------------------------- | ------------------------------------------------- |
| `find(id)`                  | casts strings when `ObjectId.isValid(id)` is true |
| `where('_id', value)`       | casts any string with length `24`                 |
| `whereIn('_id', values)`    | casts 24-character string array members           |
| `whereNotIn('_id', values)` | same as `whereIn()`                               |

There is no global casting layer.

> **Warning**
> Do not assume that every `_id`-like value is normalized the same way across builder methods.

---

#### **5.4 `whereBetween(column, [min, max])` requires an iterable pair**

The method signature destructures the second argument:

```js picker
whereBetween(column, [min, max])
```

That means this works:

```js picker
whereBetween('age', [18, 30])
```

But this can throw before the function body runs:

```js picker
whereBetween('age', null)
whereBetween('age', undefined)
whereBetween('age', 18)
```

##### **Safer wrapper**

```js picker
function safeWhereBetween(builder, field, range) {
  if (!Array.isArray(range) || range.length !== 2) {
    throw new TypeError('whereBetween requires [min, max]');
  }

  return builder.whereBetween(field, range);
}
```

---

### **6. Array Operator Contracts**

#### **6.1 `whereIn()` expects an array but does not enforce it**

The builder only checks `Array.isArray(values)` for `_id` casting. It does not reject non-array values.

```js picker
whereIn('status', ['active', 'pending']); // expected
whereIn('status', 'active');              // accepted by builder, risky later
```

The second form stores:

```js picker
{ status: { $in: 'active' } }
```

The builder does not stop it.

#### **6.2 Empty arrays are allowed**

```js picker
whereIn('_id', [])
```

stores:

```js picker
{ _id: { $in: [] } }
```

This is useful for “empty relation” behavior, especially in model helpers such as many-to-many relations.

---

### **7. Sorting, Limit, Skip, and Pagination Contracts**

#### **7.1 Direction handling is intentionally narrow**

`orderBy(column, direction = "asc")` maps to descending only when:

```js picker
direction === "desc" || direction === -1
```

Everything else becomes ascending.

| Input direction | Stored sort |
| --------------- | ----------- |
| `"desc"`        | `-1`        |
| `-1`            | `-1`        |
| `"asc"`         | `1`         |
| `1`             | `1`         |
| `"DESC"`        | `1`         |
| `"descending"`  | `1`         |
| `false`         | `1`         |

> **Tip**
> Normalize user-facing sort direction before passing it into `orderBy()`.

##### **Safer normalization**

```js picker
function normalizeDirection(input) {
  const value = String(input || 'asc').toLowerCase();

  if (value === 'desc' || value === '-1') return 'desc';
  return 'asc';
}
```

---

#### **7.2 `skip()` and `limit()` accept values as-is**

The builder does not check for integers, positive numbers, or safe ranges.

```js picker
limit(25)     // expected
limit('25')   // accepted by builder
limit(-10)    // accepted by builder
skip(null)    // accepted by builder
```

Any rejection or odd behavior happens later.

---

#### **7.3 `paginate(perPage = 15, page = 1)` assumes sensible numbers**

`paginate()` computes:

```js picker
const skip = (page - 1) * perPage;
last_page = Math.ceil(total / perPage);
from = skip + 1;
to = skip + data.length;
```

There is no guard against:

* `perPage = 0`
* negative `perPage`
* non-number `perPage`
* negative `page`
* fractional values

##### **Safer wrapper**

```js picker
function normalizePagination(perPage, page) {
  const safePerPage = Math.max(1, Math.min(Number(perPage) || 15, 100));
  const safePage = Math.max(1, Number(page) || 1);

  return {
    perPage: Math.floor(safePerPage),
    page: Math.floor(safePage),
  };
}

const { perPage, page } = normalizePagination(req.query.per_page, req.query.page);

const result = await User
  .query()
  .where('active', true)
  .paginate(perPage, page);
```

> **Warning**
> `paginate()` is convenient, but it is not an input sanitizer for HTTP query parameters.

---

### **8. Aggregation Helper Input Contracts**

#### **8.1 `join()` accepts table and field names directly**

`join(table, localField, operator = "=", foreignField)` pushes:

```js picker
{
  $lookup: {
    from: table,
    localField,
    foreignField: foreignField || localField,
    as: table,
  }
}
```

The builder does not validate:

* whether `table` is a valid collection name
* whether `localField` exists
* whether `foreignField` exists
* whether `operator` is meaningful

The `operator` parameter is accepted but ignored.

##### **Safe use**

```js picker
await User.query()
  .join('profiles', '_id', '=', 'user_id')
  .get();
```

##### **Risky dynamic use**

```js picker
await User.query()
  .join(req.query.collection, req.query.local, '=', req.query.foreign)
  .get();
```

> **Warning**
> Do not pass untrusted collection or field names into `join()` without allow-listing them.

---

#### **8.2 `inRandomOrder()` depends on current limit state**

`inRandomOrder()` reads:

```js picker
this._options.limit || 100
```

at call time.

So method order matters:

```js picker
limit(5).inRandomOrder(); // sample size 5
inRandomOrder().limit(5); // sample size 100, then final limit 5
```

There is no later reconciliation between `$sample.size` and `_options.limit`.

---

### **9. Callback and Async Iterator Contracts**

#### **9.1 `chunk(count, callback)` expects a callable callback**

`chunk()` calls:

```js picker
await callback(batch)
```

There is no check that `callback` is a function.

##### **Safe use**

```js picker
await User.query().chunk(500, async (batch) => {
  // process batch
});
```

##### **Risky use**

```js picker
await User.query().chunk(500, null);
```

The error occurs only when the first batch is ready and the builder tries to call `callback`.

---

#### **9.2 `chunk(count, callback)` expects a useful positive count**

There is no guard for `count <= 0`.

Because the method checks:

```js picker
if (batch.length === count)
```

a zero or negative count will never match after documents are pushed. That means the whole cursor can accumulate into one final batch.

> **Warning**
> Always validate `chunk()` size. A bad count can defeat batching and increase memory usage.

##### **Safer wrapper**

```js picker
async function safeChunk(builder, count, callback) {
  if (!Number.isInteger(count) || count < 1) {
    throw new TypeError('chunk count must be a positive integer');
  }

  if (typeof callback !== 'function') {
    throw new TypeError('chunk callback must be a function');
  }

  return builder.chunk(count, callback);
}
```

---

#### **9.3 `lazy()` expects the underlying cursor to be async iterable**

`lazy()` does:

```js picker
for await (const doc of cursor)
```

So the collection’s `find()` result must be async iterable. RawMongo’s cursor classes support async iteration, but a fake or custom collection used in tests must provide the same interface.

---

### **10. Write Helper Input Contracts**

#### **10.1 `insert(data)` only checks for arrays**

```js picker
if (Array.isArray(data)) return this.collection.insertMany(data);
return this.collection.insertOne(data);
```

There is no validation that:

* documents are plain objects
* arrays are non-empty
* documents conform to a model schema
* `_id` values are valid

This method is a collection convenience, not model validation.

> **Note**
> Use model instance `save()` or `Model.create()` when you need model validation before persistence.

---

#### **10.2 `update(data)` always wraps with `$set`**

```js picker
update(data) {
  return this.collection.updateMany(this._filter, { $set: data });
}
```

So this:

```js picker
await User.query().update({ active: true });
```

becomes:

```js picker
{ $set: { active: true } }
```

But this:

```js picker
await User.query().update({ $inc: { count: 1 } });
```

becomes:

```js picker
{ $set: { $inc: { count: 1 } } }
```

That is probably not what the caller intended.

> **Warning**
> `update(data)` is a `$set` helper. It is not a generic update-operator helper.

Use `increment()`, `decrement()`, raw `Collection.updateMany()`, or `Model.native().updateMany()` when you need operator-level updates.

---

### **11. Atomic Overload Contracts**

#### **11.1 `findOneAndUpdate()` option detection is narrow**

In two-argument mode, the builder treats the second argument as options only when one of these properties is truthy:

* `returnDocument`
* `upsert`
* `sort`
* `projection`

That means this is recognized as current-filter mode:

```js picker
await User.query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

But this is **not** recognized as options:

```js picker
await User.query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { includeResultMetadata: true }
  );
```

The second call is interpreted as `(filter, update)` rather than `(update, options)`.

##### **Best practice**

```js picker
await builder.findOneAndUpdate(filter, update, options);
```

Use the explicit three-argument form whenever options matter.

---

#### **11.2 `findOneAndDelete()` option detection is also narrow**

In single-argument mode, the builder treats the argument as options only when one of these is truthy:

* `sort`
* `projection`
* `maxTimeMS`

If the builder already has a filter and the argument does not look like options, it uses the current `_filter` and passes the argument as options-or-empty.

##### **Best practice**

```js picker
await builder.findOneAndDelete(filter, options);
```

Use the explicit two-argument form when ambiguity is possible.

---

### **12. Defensive Usage Patterns**

#### **12.1 Allow-list dynamic fields**

```js picker
const SORT_FIELDS = new Set(['name', 'email', 'createdAt']);

function applySort(builder, field, direction) {
  if (!SORT_FIELDS.has(field)) {
    throw new Error('Unsupported sort field');
  }

  return builder.orderBy(field, normalizeDirection(direction));
}
```

Use this pattern for API endpoints that expose sorting.

---

#### **12.2 Normalize pagination once**

```js picker
function paginationFromQuery(query) {
  const perPage = Math.min(Math.max(Number(query.per_page) || 15, 1), 100);
  const page = Math.max(Number(query.page) || 1, 1);

  return {
    perPage: Math.floor(perPage),
    page: Math.floor(page),
  };
}
```

Then call:

```js picker
const { perPage, page } = paginationFromQuery(req.query);

const result = await User
  .query()
  .where('active', true)
  .paginate(perPage, page);
```

---

#### **12.3 Prefer raw collection APIs for operator-rich updates**

```js picker
await User.native().updateMany(
  { status: 'pending' },
  {
    $inc: { retries: 1 },
    $set: { updatedAt: new Date() },
  }
);
```

Use this instead of trying to force `QueryBuilder.update()` to act like a generic update command.

---

#### **12.4 Keep builder-facing DTOs simple**

When converting request data into builder calls, prefer a narrow input object:

```js picker
const filters = {
  active: req.query.active === 'true',
  role: typeof req.query.role === 'string' ? req.query.role : undefined,
};

let q = User.query();

if (filters.active !== undefined) q = q.where('active', filters.active);
if (filters.role) q = q.where('role', filters.role);

const users = await q.get();
```

Avoid passing request objects directly into `where(req.query)` unless every key is allowed and every value shape is safe.

---

### **13. Consumer Checklist**

| Question                                                  | Safe answer                   |
| --------------------------------------------------------- | ----------------------------- |
| Does the builder validate method arguments?               | Only minimally                |
| Are invalid operators rejected?                           | No                            |
| Does `whereBetween()` tolerate bad range input?           | No; destructuring can throw   |
| Does `whereIn()` enforce array input?                     | No                            |
| Does `orderBy()` normalize uppercase `"DESC"`?            | No                            |
| Does `paginate()` clamp page/per-page values?             | No                            |
| Does `chunk()` validate count or callback?                | No                            |
| Does `update()` accept arbitrary update operators?        | No; it always wraps in `$set` |
| Are dynamic field names safe by default?                  | No                            |
| Are dynamic collection names in `join()` safe by default? | No                            |
| Do atomic helpers fully infer all valid option objects?   | No                            |

---

### **14. Chapter Summary**

`QueryBuilder` is intentionally permissive. It is fast, fluent, and small, but it is not an input-validation framework.

The safest production approach is:

* validate dynamic field names before passing them to builder methods
* normalize sort direction, limits, offsets, and pagination values
* use `where()` overloads deliberately
* treat `update(data)` as a `$set` helper only
* prefer raw collection APIs for operator-rich updates and exact option control
* use explicit atomic overloads when options are involved
* keep builders short-lived and fed by already-normalized application inputs

That keeps `QueryBuilder` doing what it does best: fluent query composition over trusted, application-shaped values.