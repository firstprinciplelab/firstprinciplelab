---
title: API Reference
description: CHAPTER 2 — API Reference: Builder State, Filters, Projection, Sorting, and Aggregation Switches
section: rawmongo-builder
docPath: 1.x/rawmongo/builder/exhaustive-api
category: API Reference
chapter: 1
sourceFile: src/rawmongo/orm/builder.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

This chapter documents the part of `QueryBuilder` that **builds query state** before execution: constructor behavior, projection, native modifiers, cache toggles, filter composition, ordering, pagination state, and aggregation-mode switches. It covers the fluent methods that mutate the builder and prepare later calls such as `get()`, `first()`, `paginate()`, `chunk()`, and atomic helpers.   

Read this chapter as the “how the builder is configured” reference. Execution methods themselves are covered in the next chapter.

---

### **2. Export and Class Surface**

#### **2.1 Top-level export**

| Export         | Type  | Purpose                                                  | Stable?  |
| -------------- | ----- | -------------------------------------------------------- | -------- |
| `QueryBuilder` | Class | Stateful fluent query builder over a driver `Collection` | ✅ Public |

`QueryBuilder` is exported from `src/rawmongo/orm/builder.js`, re-exported from RawMongo’s package index, created by `Collection.table()` / `Collection.query()`, and also constructed by `Model.query()` with model and cache context.   

#### **2.2 Member map covered in this chapter**

| Member                                                     | Kind         | Purpose                                   | Returns                 | Notes                                    |
| ---------------------------------------------------------- | ------------ | ----------------------------------------- | ----------------------- | ---------------------------------------- |
| `constructor(collection, modelClass = null, cache = null)` | constructor  | Initializes builder state                 | `QueryBuilder` instance | Mutable state container                  |
| `project(spec)`                                            | method       | Set projection object directly            | `this`                  | Replaces projection                      |
| `hint(indexSpec)`                                          | method       | Store find hint                           | `this`                  | Added to `_options`                      |
| `collation(spec)`                                          | method       | Store collation                           | `this`                  | Added to `_options`                      |
| `comment(text)`                                            | method       | Store command comment                     | `this`                  | Added to `_options`                      |
| `maxTimeMS(ms)`                                            | method       | Store max execution time                  | `this`                  | Added to `_options`                      |
| `readConcern(level)`                                       | method       | Store read concern                        | `this`                  | Stored as `{ level }`                    |
| `explain(verbosity = "queryPlanner")`                      | async method | Request explain output                    | `Promise<any>`          | ⚠️ Broken as implemented                 |
| `cache(seconds)`                                           | method       | Enable cache-aware reads                  | `this`                  | Only affects later read methods          |
| `select(...columns)`                                       | method       | Add include projection fields             | `this`                  | Supports arrays and variadics            |
| `addSelect(...columns)`                                    | method       | Alias of `select()`                       | `this`                  | No extra behavior                        |
| `where(...)`                                               | method       | Add filter conditions                     | `this`                  | Supports object, 2-arg, 3-arg forms      |
| `orWhere(...)`                                             | method       | Add disjunctive condition                 | `this`                  | Can rewrite `_filter` shape              |
| `whereIn(column, values)`                                  | method       | Add `$in` filter                          | `this`                  | `_id` auto-cast is limited               |
| `whereNotIn(column, values)`                               | method       | Add `$nin` filter                         | `this`                  | `_id` auto-cast is limited               |
| `whereNull(column)`                                        | method       | Match `null`                              | `this`                  | Emits direct equality                    |
| `whereNotNull(column)`                                     | method       | Match non-null                            | `this`                  | Emits `$ne: null`                        |
| `whereBetween(column, [min, max])`                         | method       | Inclusive range filter                    | `this`                  | Emits `$gte` + `$lte`                    |
| `join(table, localField, operator = "=", foreignField)`    | method       | Add `$lookup` and enable aggregation mode | `this`                  | `operator` is ignored                    |
| `leftJoin(table, localField, operator, foreignField)`      | method       | Alias of `join()`                         | `this`                  | No outer-join-specific logic             |
| `orderBy(column, direction = "asc")`                       | method       | Add sort entry                            | `this`                  | Only `"desc"` and `-1` map to descending |
| `latest(column = "createdAt")`                             | method       | Descending sort alias                     | `this`                  | Calls `orderBy()`                        |
| `oldest(column = "createdAt")`                             | method       | Ascending sort alias                      | `this`                  | Calls `orderBy()`                        |
| `inRandomOrder()`                                          | method       | Add `$sample` and enable aggregation mode | `this`                  | Sample size is frozen at call time       |
| `skip(value)`                                              | method       | Set skip                                  | `this`                  | Mutates `_options.skip`                  |
| `offset(value)`                                            | method       | Alias of `skip()`                         | `this`                  | No extra behavior                        |
| `take(value)`                                              | method       | Set limit                                 | `this`                  | Mutates `_options.limit`                 |
| `limit(value)`                                             | method       | Alias of `take()`                         | `this`                  | No extra behavior                        |

  

> **Note**
> Every method above mutates the same builder instance and is chainable except `explain()`, which is async and terminal.

---

### **3. Constructor and Internal State**

#### **3.1 Signature**

```js picker
new QueryBuilder(collection, modelClass = null, cache = null)
```

#### **3.2 Parameters**

| Parameter    | Type                   | Default | Required | Meaning                                         |
| ------------ | ---------------------- | ------: | -------- | ----------------------------------------------- |
| `collection` | `Collection`           |       — | Yes      | Driver collection used for all execution        |
| `modelClass` | `Class \| null`        |  `null` | No       | Optional hydration target                       |
| `cache`      | cache adapter | `null` |  `null` | No       | Optional cache engine used by cache-aware reads |

The constructor stores these inputs on the instance and initializes the builder’s mutable state containers: `_filter`, `_options`, `_pipeline`, `_isAggregation`, and `_cacheTTL`. 

#### **3.3 Initial state snapshot**

| Field            |             Initial value | Meaning                                                   |
| ---------------- | ------------------------: | --------------------------------------------------------- |
| `collection`     |           passed argument | Driver collection handle                                  |
| `modelClass`     | passed argument or `null` | Optional model hydrator target                            |
| `cacheEngine`    | passed argument or `null` | Optional cache adapter                                    |
| `_filter`        |                      `{}` | Current query filter                                      |
| `_options`       |                      `{}` | Find/options state                                        |
| `_pipeline`      |                      `[]` | Aggregation stages accumulated by builder helpers         |
| `_isAggregation` |                   `false` | Whether later reads use `aggregate()` instead of `find()` |
| `_cacheTTL`      |                       `0` | Disabled cache TTL                                        |



#### **3.4 Construction paths**

There are two normal public entry paths:

```js picker
// Raw collection context
const builder = collection.table();

// Model context
const builder = User.query();
```

`Collection.table()` creates `new QueryBuilder(this)`. `Model.query()` creates `new QueryBuilder(this._collection(), this, this._cacheEngine())`, which means model-created builders can hydrate documents and optionally use a cache adapter.  

> **Tip**
> If you want plain documents, start from `Collection.table()`. If you want hydrated model instances and model-level cache participation, start from `Model.query()`.

---

### **4. Projection and Native Modifier Methods**

#### **4.1 `project(spec)`**

##### **Signature**

```js picker
project(spec)
```

##### **Behavior**

`project()` assigns `spec` directly to `this._options.projection` and returns `this`. It does not merge with the previous projection object; it replaces it. 

##### **Example**

```js picker
const rows = await collection
  .table()
  .project({ email: 1, name: 1, _id: 0 })
  .get();
```

##### **State change**

```js picker
builder._options.projection = spec;
```

---

#### **4.2 Native modifier methods**

These methods store values on `_options` for later execution.

| Method               | Stored shape                       |
| -------------------- | ---------------------------------- |
| `hint(indexSpec)`    | `_options.hint = indexSpec`        |
| `collation(spec)`    | `_options.collation = spec`        |
| `comment(text)`      | `_options.comment = text`          |
| `maxTimeMS(ms)`      | `_options.maxTimeMS = ms`          |
| `readConcern(level)` | `_options.readConcern = { level }` |



##### **Example**

```js picker
const rows = await collection
  .table()
  .where('status', 'active')
  .hint({ status: 1 })
  .comment('active-user-read')
  .maxTimeMS(2000)
  .get();
```

##### **Important runtime truth**

In non-aggregation mode, these values remain on `_options` and are passed into `collection.find(this._filter, this._options)` by `get()`. In aggregation mode, however, `get()` only converts `sort`, `skip`, `limit`, and `projection` into pipeline stages and does **not** forward the full `_options` object into `aggregate()`. That means modifiers like `hint()`, `collation()`, `comment()`, `maxTimeMS()`, and `readConcern()` are stored, but `get()` does not pass them through on the aggregation path. ✅ Confirmed. 

> **Warning**
> Do not assume `hint()`, `collation()`, `comment()`, `maxTimeMS()`, or `readConcern()` affect aggregation reads triggered by `get()`. The current implementation does not forward them there. 

---

#### **4.3 `cache(seconds)`**

##### **Signature**

```js picker
cache(seconds)
```

##### **Behavior**

`cache()` sets `_cacheTTL` to the provided value and returns `this`. It does not perform any cache read itself. It only changes how later read methods behave when they eventually call `get()`. 

##### **What the code proves**

* Cache use only activates when `_cacheTTL > 0`
* A cache engine must also exist on `this.cacheEngine`
* The cache adapter is expected to expose `getOrFetch(key, fn, ttl)`

If either condition is not met, the builder executes directly against the collection. 

##### **Example**

```js picker
const users = await User
  .query()
  .where('role', 'admin')
  .cache(60)
  .get();
```

---

#### **4.4 `explain(verbosity = "queryPlanner")`**

##### **Signature**

```js picker
await builder.explain(verbosity = "queryPlanner")
```

##### **Documented intent**

The method tries to return an explain plan for either the current `find()` or current aggregation pipeline. 

##### **Observed implementation issue**

`explain()` calls:

```js picker
const { filter, options } = this.build();
```

But `QueryBuilder` does not define a `build()` method anywhere in the file. Because of that, `explain()` is not reliable as written. ⚠️ Needs verification. 

##### **Additional note**

The method also uses `options` only on the aggregation branch, while the non-aggregation branch ignores that destructured variable and uses `this._options` directly. 

> **Warning**
> Treat `QueryBuilder.explain()` as broken in the current implementation unless surrounding code has patched this class externally. The source shown for this module does not provide the required `build()` method. 

---

### **5. Projection Builder Methods**

#### **5.1 `select(...columns)`**

##### **Signature**

```js picker
select(...columns)
```

##### **Accepted forms**

```js picker
select('name', 'email')
select(['name', 'email'])
select('name', ['email', 'role'])
```

##### **Behavior**

`select()` ensures `_options.projection` exists, then sets each referenced field to `1`. Arrays are flattened one level by iterating their contents. The method returns `this`. 

##### **State change example**

```js picker
builder.select('name', 'email');
// _options.projection becomes:
// { name: 1, email: 1 }
```

##### **What it does not do**

* It does not clear previous projection state.
* It does not support aliasing.
* It does not interpret nested dotted paths specially; it stores exactly the field string you provide.

##### **Example**

```js picker
const docs = await collection
  .table()
  .select('name', 'email')
  .where('active', true)
  .get();
```

---

#### **5.2 `addSelect(...columns)`**

##### **Signature**

```js picker
addSelect(...columns)
```

##### **Behavior**

`addSelect()` is a direct alias of `select()`. It adds no distinct behavior. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .select('name')
  .addSelect('email')
  .get();
```

##### **Resulting projection**

```js picker
{ name: 1, email: 1 }
```

---

#### **5.3 `project()` vs `select()`**

| Method                  | Behavior                                 | Best use                       |
| ----------------------- | ---------------------------------------- | ------------------------------ |
| `project(spec)`         | Replaces projection with exactly `spec`  | Full manual control            |
| `select(...columns)`    | Adds named include fields with value `1` | Common include-only projection |
| `addSelect(...columns)` | Alias of `select()`                      | Readability only               |

 

> **Tip**
> Use `project()` when you need an exact projection document. Use `select()` when you want the common “include these fields” pattern.

---

### **6. Filter Composition API**

#### **6.1 `where(...)`**

##### **Supported signatures**

```js picker
where(column, value)
where(column, operator, value)
where(object)
```

##### **Examples**

```js picker
where('age', 18)
where('age', '>=', 18)
where({ role: 'admin', active: true })
```

##### **Behavior**

`where()` delegates to the internal `_whereInto()` helper, mutating `_filter` in place and returning `this`. 

---

#### **6.2 Operator semantics**

| Operator        | Emitted filter shape            |
| --------------- | ------------------------------- |
| `"="`           | `{ field: value }`              |
| `"!="` / `"<>"` | `{ field: { $ne: value } }`     |
| `">"`           | `{ field: { $gt: value } }`     |
| `">="`          | `{ field: { $gte: value } }`    |
| `"<"`           | `{ field: { $lt: value } }`     |
| `"<="`          | `{ field: { $lte: value } }`    |
| `"like"`        | `{ field: { $regex: /.../i } }` |
| anything else   | `{ field: value }`              |



##### **Important detail: merged comparison operators**

The internal `_applyOpInto()` helper merges multiple operator constraints for the same field when the existing field value is already an object. That means this chain is additive:

```js picker
builder.where('age', '>=', 18).where('age', '<', 65);
```

It produces the equivalent of:

```js picker
{ age: { $gte: 18, $lt: 65 } }
```

✅ Confirmed. 

---

#### **6.3 Object form**

Object input is expanded by iterating keys and recursively treating each pair as equality with the two-argument path. For example:

```js picker
builder.where({ role: 'admin', active: true });
```

becomes equivalent to:

```js picker
builder.where('role', 'admin').where('active', true);
```



---

#### **6.4 Two-argument form**

If `where()` is called with exactly two arguments, `_whereInto()` rewrites it internally as an equality comparison:

```js picker
where('age', 18)
```

becomes:

```js picker
where('age', '=', 18)
```



---

#### **6.5 `"like"` behavior**

`"like"` is not SQL parsing. The implementation:

1. converts the value to string
2. replaces every `%` with `.*`
3. anchors the pattern with `^` and `$`
4. builds a case-insensitive `RegExp`

So:

```js picker
where('email', 'like', '%@example.com')
```

becomes a regex equivalent to:

```js picker
/^.*@example.com$/i
```



> **Note**
> The implementation only treats `%` as a wildcard. It does not implement SQL `_` wildcards or escaping rules.

---

#### **6.6 `_id` auto-casting in `where()`**

When `_whereInto()` sees `column === "_id"` and the value is a string of length `24`, it casts that value to `new ObjectId(value)`. 

##### **Important limitation**

This cast is based on **string length only**, not `ObjectId.isValid()`. That differs from `find(id)`, which uses `ObjectId.isValid(id)` before casting. The module therefore has **inconsistent `_id` casting rules** across methods. ✅ Confirmed.  

> **Warning**
> A 24-character `_id` string in `where()` will be cast even though `where()` does not check full `ObjectId` validity the same way `find(id)` does.

---

#### **6.7 `orWhere(...)`**

##### **Signature**

```js picker
orWhere(column, value)
orWhere(column, operator, value)
orWhere(object)
```

##### **Behavior summary**

`orWhere()` builds a new condition object, then updates `_filter` in one of three ways:

| Existing state                     | Result                                                           |
| ---------------------------------- | ---------------------------------------------------------------- |
| Existing `$or` already present     | Push new condition into that array                               |
| `_filter` is empty                 | Set `_filter.$or = [newCondition]`                               |
| `_filter` has non-`$or` conditions | Replace `_filter` with `{ $or: [previousFilter, newCondition] }` |



##### **Example**

```js picker
const builder = collection
  .table()
  .where('role', 'admin')
  .orWhere('role', 'manager');
```

Resulting filter shape:

```js picker
{
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ]
}
```

##### **Gotcha**

Because `orWhere()` may replace the entire `_filter` object, the builder’s internal filter shape can change substantially after you call it. This matters if you continue to append conditions on the same builder later. 

---

#### **6.8 `whereIn(column, values)` and `whereNotIn(column, values)`**

##### **Signatures**

```js picker
whereIn(column, values)
whereNotIn(column, values)
```

##### **Behavior**

These methods assign:

```js picker
{ [column]: { $in: values } }
{ [column]: { $nin: values } }
```

and return `this`. 

##### **Special `_id` behavior**

If `column === "_id"` and `values` is an array, the code scans the array and casts any string with length `24` into an `ObjectId`, but only if at least one such value is found. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .whereIn('status', ['active', 'paused'])
  .get();
```

---

#### **6.9 `whereNull(column)`**

##### **Signature**

```js picker
whereNull(column)
```

##### **Behavior**

This method sets:

```js picker
_filter[column] = null
```

and returns `this`. It emits direct equality to `null`; it does not add `$exists` logic. 

---

#### **6.10 `whereNotNull(column)`**

##### **Signature**

```js picker
whereNotNull(column)
```

##### **Behavior**

This method sets:

```js picker
_filter[column] = { $ne: null }
```

and returns `this`. 

---

#### **6.11 `whereBetween(column, [min, max])`**

##### **Signature**

```js picker
whereBetween(column, [min, max])
```

##### **Behavior**

This method emits an inclusive range filter:

```js picker
_filter[column] = { $gte: min, $lte: max }
```

and returns `this`. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .whereBetween('age', [18, 29])
  .get();
```

---

### **7. Aggregation Switches and Join Helpers**

#### **7.1 `join(table, localField, operator = "=", foreignField)`**

##### **Signature**

```js picker
join(table, localField, operator = "=", foreignField)
```

##### **Behavior**

`join()` does two things:

1. sets `_isAggregation = true`
2. appends a `$lookup` stage to `_pipeline`

The stage shape is:

```js picker
{
  $lookup: {
    from: table,
    localField: localField,
    foreignField: foreignField || localField,
    as: table
  }
}
```



##### **What the code proves**

* `operator` is accepted but ignored
* `as` is always the table name string
* `foreignField` defaults to `localField`

##### **Example**

```js picker
const docs = await collection
  .table()
  .join('profiles', '_id', '=', 'userId')
  .get();
```

> **Warning**
> This is MongoDB `$lookup` composition, not SQL join planning. The `operator` parameter does not alter behavior. 

---

#### **7.2 `leftJoin(...)`**

##### **Signature**

```js picker
leftJoin(table, localField, operator, foreignField)
```

##### **Behavior**

`leftJoin()` simply calls `join()` and returns its result. It does not add any extra `$unwind`, `preserveNullAndEmptyArrays`, or other outer-join-specific behavior. ✅ Confirmed. 

> **Warning**
> Despite the name, `leftJoin()` is only an alias. It does not implement a distinct “left outer join” behavior beyond the same `$lookup` stage used by `join()`.

---

#### **7.3 `inRandomOrder()`**

##### **Signature**

```js picker
inRandomOrder()
```

##### **Behavior**

This method enables aggregation mode and immediately pushes:

```js picker
{ $sample: { size: this._options.limit || 100 } }
```

onto `_pipeline`. 

##### **Important implication**

The sample size is determined **at call time** from the current `_options.limit`. If no limit has already been set, the size defaults to `100`. Calling `limit()` **after** `inRandomOrder()` does not rewrite the existing `$sample` stage. ✅ Confirmed. 

##### **Safer pattern**

```js picker
const docs = await collection
  .table()
  .limit(10)
  .inRandomOrder()
  .get();
```

---

### **8. Ordering, Skip, and Limit State**

#### **8.1 `orderBy(column, direction = "asc")`**

##### **Signature**

```js picker
orderBy(column, direction = "asc")
```

##### **Behavior**

`orderBy()` ensures `_options.sort` exists, then writes one entry for the provided column.

Descending is used only when:

* `direction === "desc"`, or
* `direction === -1`

Everything else becomes ascending (`1`). 

##### **Example**

```js picker
builder.orderBy('createdAt', 'desc');
builder.orderBy('score', -1);
builder.orderBy('name', 'anything-else'); // ascending
```

---

#### **8.2 `latest(column = "createdAt")` and `oldest(column = "createdAt")`**

These are convenience aliases for `orderBy()`:

```js picker
latest(column) -> orderBy(column, "desc")
oldest(column) -> orderBy(column, "asc")
```

Default column is `"createdAt"` in both methods. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .latest()
  .take(5)
  .get();
```

---

#### **8.3 `skip(value)` and `offset(value)`**

##### **Behavior**

```js picker
skip(value)   -> _options.skip = value
offset(value) -> skip(value)
```

Both return `this`. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .orderBy('_id', 'asc')
  .offset(20)
  .take(10)
  .get();
```

---

#### **8.4 `take(value)` and `limit(value)`**

##### **Behavior**

```js picker
take(value)  -> _options.limit = value
limit(value) -> take(value)
```

Both return `this`. 

##### **Example**

```js picker
const docs = await collection
  .table()
  .where('active', true)
  .limit(25)
  .get();
```

---

### **9. Important Internal Machinery**

This file contains internal helpers that are important for understanding public behavior but are **not part of the stable public API**.

#### **9.1 Important internal helpers**

| Helper                                              | Role                                                | Publicly relevant?                   |
| --------------------------------------------------- | --------------------------------------------------- | ------------------------------------ |
| `_applyOpInto(filter, column, op, value)`           | Merges operator objects for the same field          | Yes, explains combined range filters |
| `_applyOp(column, op, value)`                       | Shorthand into builder `_filter`                    | Minor                                |
| `_whereInto(filter, column, operator, value, argc)` | Core parser for `where()` and `orWhere()` overloads | Yes, explains all filter semantics   |



#### **9.2 Internal state fields users should understand**

| Field            | Why it matters                                                                         |
| ---------------- | -------------------------------------------------------------------------------------- |
| `_filter`        | Holds the current MongoDB filter document                                              |
| `_options`       | Holds find modifiers, projection, sort, skip, limit, and recorded native options       |
| `_pipeline`      | Holds `$lookup`, `$sample`, and any future aggregation stages added by builder helpers |
| `_isAggregation` | Switches later reads from `find()` to `aggregate()`                                    |
| `_cacheTTL`      | Enables cache-aware reads when positive                                                |



> **Note**
> These fields are implementation details. They are documented here because they explain real runtime behavior, not because they should be treated as a stable external contract.

---

### **10. Examples**

#### **10.1 Raw collection builder**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const docs = await client
  .db()
  .collection('users')
  .table()
  .where('age', '>=', 18)
  .where('age', '<', 30)
  .select('name', 'email')
  .orderBy('createdAt', 'desc')
  .limit(10)
  .get();

console.log(docs);

await client.close();
```

This works because `Collection.table()` returns `new QueryBuilder(this)`. 

---

#### **10.2 Model-context builder with cache**

```js picker
import { MongoClient, Model } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

class User extends Model {}

const admins = await User
  .query()
  .where({ role: 'admin', active: true })
  .select('name', 'email')
  .cache(60)
  .latest()
  .get();

console.log(admins);
```

This works because `Model.query()` passes the collection, the model class, and the model cache engine into the builder. 

---

#### **10.3 `project()` replacing projection**

```js picker
const docs = await collection
  .table()
  .select('name', 'email')
  .project({ email: 1, _id: 0 })
  .get();
```

The final projection is the exact object passed to `project()`, not a merge of all prior projection calls.  

---

#### **10.4 `orWhere()` rewriting filter shape**

```js picker
const builder = collection
  .table()
  .where('role', 'admin')
  .orWhere('role', 'manager');

builder.dump();
```

Expected conceptual filter shape:

```js picker
{
  "$or": [
    { "role": "admin" },
    { "role": "manager" }
  ]
}
```

The builder may replace the original `_filter` object with a new `$or` wrapper. 

---

#### **10.5 Join plus ordering**

```js picker
const docs = await collection
  .table()
  .join('profiles', '_id', '=', 'userId')
  .orderBy('createdAt', 'desc')
  .limit(20)
  .get();
```

This sets aggregation mode, pushes a `$lookup`, and later `get()` appends sort and limit stages.  

---

#### **10.6 Random sampling with explicit size**

```js picker
const docs = await collection
  .table()
  .limit(5)
  .inRandomOrder()
  .get();
```

Call `limit()` before `inRandomOrder()` so the `$sample.size` is initialized with the intended value. 

---

### **11. Gotchas and Behavioral Notes**

| Situation                    | What actually happens        | Why it matters                                          |
| ---------------------------- | ---------------------------- | ------------------------------------------------------- |
| `explain()`                  | Calls missing `build()`      | Likely unusable as written                              |
| `leftJoin()`                 | Just calls `join()`          | No left-outer-specific behavior                         |
| `join(..., operator, ...)`   | Ignores `operator`           | Signature looks richer than runtime behavior            |
| `project()` after `select()` | Replaces projection          | Earlier selected fields are discarded                   |
| `whereNull()`                | Emits direct `null` equality | It does not add explicit `$exists` handling             |
| `where('_id', value)`        | Casts any 24-char string     | Narrow and inconsistent with `find(id)`                 |
| `inRandomOrder()`            | Uses current limit or `100`  | Later `limit()` does not change existing `$sample` size |
| Reusing a builder            | State accumulates            | Filters and options persist across chains               |

   

---

### **12. Chapter Summary**

This chapter covered the **configuration surface** of `QueryBuilder`: how it initializes state, how it records native modifiers, how projection is assembled, how filters are parsed, how `$or` logic rewrites state, how `$lookup` and `$sample` switch the builder into aggregation mode, and how sort/skip/limit are stored for later execution.   

The main ideas to carry forward are:

* this builder is **mutable**
* several methods are **aliases**, not distinct implementations
* some names are more ergonomic than literal, especially `leftJoin()`
* some behaviors are intentionally narrow, especially `_id` casting and `"like"`
* recorded options are not forwarded uniformly across all execution paths
* `explain()` currently deserves caution

The next chapter should focus on **execution methods**: `get()`, hydration, cache interception, `first()`-style retrieval, `count()` / `exists()`, pagination, chunking, lazy iteration, write helpers, atomic passthroughs, and debugging utilities.