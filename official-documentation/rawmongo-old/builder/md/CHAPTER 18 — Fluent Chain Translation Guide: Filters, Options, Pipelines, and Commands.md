# **RawMongo — src/rawmongo/orm/builder.js Documentation**

## **CHAPTER 18 — Fluent Chain Translation Guide: Filters, Options, Pipelines, and Commands**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Why This Chapter Exists**

`QueryBuilder` is easiest to use when you can mentally translate a fluent chain into the Mongo-shaped objects it eventually creates.

This chapter documents those translations directly:

* fluent filter calls → `_filter`
* projection and modifiers → `_options`
* aggregation helpers → `_pipeline`
* terminal methods → collection operations
* write helpers → update/delete/insert commands

The goal is practical: when you see a chain, you should be able to predict the filter, options, pipeline, and lower-level collection method without guessing.

---

# **2. Translation Model**

A builder chain becomes one or more of these internal structures:

```js
{
  _filter: {},
  _options: {},
  _pipeline: [],
  _isAggregation: false,
  _cacheTTL: 0,
}
```

Then the terminal method decides how to use them.

## **2.1 Terminal route summary**

| Terminal                 |     Uses `_filter` | Uses `_options` |     Uses `_pipeline` |         Uses cache | Collection route                              |
| ------------------------ | -----------------: | --------------: | -------------------: | -----------------: | --------------------------------------------- |
| `get()` normal mode      |                Yes |             Yes |                   No | Yes, if configured | `find(...).toArray()`                         |
| `get()` aggregation mode |                Yes |       partially |                  Yes | Yes, if configured | `aggregate(...).toArray()`                    |
| `count()`                |                Yes |              No |                   No |                 No | `countDocuments(...)`                         |
| `paginate()`             |                Yes |             Yes |                   No |                 No | `countDocuments(...)` + `find(...).toArray()` |
| `chunk()`                |                Yes |             Yes |                   No |                 No | `find(...)` cursor                            |
| `lazy()`                 |                Yes |             Yes |                   No |                 No | `find(...)` cursor                            |
| `chunkById()`            |                Yes |             Yes | Yes, through `get()` | Yes, if configured | repeated `get()`                              |
| writes                   | Yes, except insert |              No |                   No |                 No | collection write helper                       |

> **Note**
> The translation is not only about the chain. The terminal method changes what parts of the builder state are actually used.

---

# **3. Equality and Comparison Filters**

## **3.1 Simple equality**

### **Builder chain**

```js
const q = User
  .query()
  .where('active', true);
```

### **Internal filter**

```js
{
  active: true
}
```

### **Normal `get()` route**

```js
collection.find(
  { active: true },
  {}
).toArray();
```

---

## **3.2 Multiple equality fields**

### **Builder chain**

```js
const q = User
  .query()
  .where('active', true)
  .where('role', 'admin');
```

### **Internal filter**

```js
{
  active: true,
  role: 'admin'
}
```

---

## **3.3 Object-form equality**

### **Builder chain**

```js
const q = User
  .query()
  .where({
    active: true,
    role: 'admin',
  });
```

### **Internal filter**

```js
{
  active: true,
  role: 'admin'
}
```

Object-form `where()` is shallow key expansion. It does not perform schema validation or deep parsing. Values are stored as given.

---

## **3.4 Greater-than / less-than comparisons**

### **Builder chain**

```js
const q = User
  .query()
  .where('age', '>=', 18)
  .where('age', '<', 65);
```

### **Internal filter**

```js
{
  age: {
    $gte: 18,
    $lt: 65
  }
}
```

Repeated comparison operators merge when the existing field value is already an object.

---

## **3.5 Equality overwritten by later equality**

### **Builder chain**

```js
const q = User
  .query()
  .where('status', 'draft')
  .where('status', 'published');
```

### **Internal filter**

```js
{
  status: 'published'
}
```

The later equality assignment replaces the earlier scalar value.

---

## **3.6 Scalar overwritten by later operator object**

### **Builder chain**

```js
const q = User
  .query()
  .where('age', 18)
  .where('age', '>', 21);
```

### **Internal filter**

```js
{
  age: {
    $gt: 21
  }
}
```

The second call writes an operator object for the same field, replacing the earlier scalar equality.

---

# **4. Negative and Null Filters**

## **4.1 Not equal**

### **Builder chain**

```js
const q = User
  .query()
  .where('status', '!=', 'archived');
```

### **Internal filter**

```js
{
  status: {
    $ne: 'archived'
  }
}
```

`"!="` and `"<>"` both map to `$ne`.

---

## **4.2 Null**

### **Builder chain**

```js
const q = User
  .query()
  .whereNull('deletedAt');
```

### **Internal filter**

```js
{
  deletedAt: null
}
```

`whereNull()` writes direct equality to `null`.

---

## **4.3 Not null**

### **Builder chain**

```js
const q = User
  .query()
  .whereNotNull('email');
```

### **Internal filter**

```js
{
  email: {
    $ne: null
  }
}
```

`whereNotNull()` does not add `$exists`; it only uses `$ne: null`.

---

## **4.4 Inclusive range**

### **Builder chain**

```js
const q = User
  .query()
  .whereBetween('score', [70, 100]);
```

### **Internal filter**

```js
{
  score: {
    $gte: 70,
    $lte: 100
  }
}
```

`whereBetween()` is inclusive at both ends.

---

# **5. Array Membership Filters**

## **5.1 `$in`**

### **Builder chain**

```js
const q = User
  .query()
  .whereIn('status', ['active', 'pending']);
```

### **Internal filter**

```js
{
  status: {
    $in: ['active', 'pending']
  }
}
```

---

## **5.2 `$nin`**

### **Builder chain**

```js
const q = User
  .query()
  .whereNotIn('status', ['banned', 'deleted']);
```

### **Internal filter**

```js
{
  status: {
    $nin: ['banned', 'deleted']
  }
}
```

---

## **5.3 Empty `$in`**

### **Builder chain**

```js
const q = User
  .query()
  .whereIn('_id', []);
```

### **Internal filter**

```js
{
  _id: {
    $in: []
  }
}
```

The builder accepts empty arrays. This is used naturally by relation-style flows where a missing array relation should produce no matching rows.

---

# **6. `_id` Translation Rules**

## **6.1 `find(id)`**

### **Builder chain**

```js
const user = await User
  .query()
  .find('65f2e4d4c8d9b31d9f1c5a10');
```

### **Translation**

`find(id)`:

1. checks `ObjectId.isValid(id)` when `id` is a string
2. casts when valid
3. applies `where('_id', castId)`
4. calls `first()`
5. `first()` applies `limit(1)`
6. executes through `get()`

### **Conceptual filter/options**

```js
{
  _filter: {
    _id: ObjectId('65f2e4d4c8d9b31d9f1c5a10')
  },
  _options: {
    limit: 1
  }
}
```

---

## **6.2 `where('_id', value)`**

### **Builder chain**

```js
const q = User
  .query()
  .where('_id', '65f2e4d4c8d9b31d9f1c5a10');
```

### **Translation**

If the value is a string with length `24`, the builder casts it with `new ObjectId(value)`.

```js
{
  _id: ObjectId('65f2e4d4c8d9b31d9f1c5a10')
}
```

> **Warning**
> This path is length-based. It is not the same validation rule used by `find(id)`.

---

## **6.3 `whereIn('_id', values)`**

### **Builder chain**

```js
const q = User
  .query()
  .whereIn('_id', [
    '65f2e4d4c8d9b31d9f1c5a10',
    '65f2e4d4c8d9b31d9f1c5a11',
  ]);
```

### **Internal filter**

```js
{
  _id: {
    $in: [
      ObjectId('65f2e4d4c8d9b31d9f1c5a10'),
      ObjectId('65f2e4d4c8d9b31d9f1c5a11')
    ]
  }
}
```

The same casting rule applies to `whereNotIn('_id', values)`.

---

# **7. `orWhere()` Translations**

## **7.1 `orWhere()` on an empty builder**

### **Builder chain**

```js
const q = User
  .query()
  .orWhere('role', 'admin');
```

### **Internal filter**

```js
{
  $or: [
    { role: 'admin' }
  ]
}
```

---

## **7.2 `orWhere()` after a normal filter**

### **Builder chain**

```js
const q = User
  .query()
  .where('role', 'admin')
  .orWhere('role', 'manager');
```

### **Internal filter**

```js
{
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ]
}
```

The existing filter is wrapped into the first `$or` entry.

---

## **7.3 `where()` after `orWhere()`**

### **Builder chain**

```js
const q = User
  .query()
  .where('role', 'admin')
  .orWhere('role', 'manager')
  .where('active', true);
```

### **Internal filter**

```js
{
  $or: [
    { role: 'admin' },
    { role: 'manager' }
  ],
  active: true
}
```

### **Meaning**

```text
(role is admin OR role is manager)
AND active is true
```

> **Note**
> This is valid MongoDB filter structure. It is also easy to misunderstand if you expect `orWhere()` to behave like a pure SQL-style chain builder.

---

# **8. `like` Translation**

## **8.1 Prefix/suffix wildcard**

### **Builder chain**

```js
const q = User
  .query()
  .where('email', 'like', '%@example.com');
```

### **Internal filter**

```js
{
  email: {
    $regex: /^.*@example.com$/i
  }
}
```

The builder converts `%` into `.*`, anchors the expression with `^` and `$`, and uses case-insensitive matching.

---

## **8.2 Contains-style match**

### **Builder chain**

```js
const q = User
  .query()
  .where('name', 'like', '%ava%');
```

### **Internal filter**

```js
{
  name: {
    $regex: /^.*ava.*$/i
  }
}
```

> **Warning**
> The builder does not escape regex metacharacters in the provided string. Treat user-provided `like` values carefully.

---

# **9. Projection Translations**

## **9.1 `select()`**

### **Builder chain**

```js
const q = User
  .query()
  .select('name', 'email');
```

### **Internal options**

```js
{
  projection: {
    name: 1,
    email: 1
  }
}
```

---

## **9.2 `select()` with arrays**

### **Builder chain**

```js
const q = User
  .query()
  .select(['name', 'email'])
  .addSelect('role');
```

### **Internal options**

```js
{
  projection: {
    name: 1,
    email: 1,
    role: 1
  }
}
```

`addSelect()` is only an alias for `select()`.

---

## **9.3 `project()`**

### **Builder chain**

```js
const q = User
  .query()
  .select('name', 'email')
  .project({ name: 1, _id: 0 });
```

### **Internal options**

```js
{
  projection: {
    name: 1,
    _id: 0
  }
}
```

`project()` replaces the projection object. It does not merge with previous `select()` calls.

---

# **10. Sort, Skip, and Limit Translations**

## **10.1 Descending sort**

### **Builder chain**

```js
const q = User
  .query()
  .orderBy('createdAt', 'desc');
```

### **Internal options**

```js
{
  sort: {
    createdAt: -1
  }
}
```

---

## **10.2 Ascending fallback**

### **Builder chain**

```js
const q = User
  .query()
  .orderBy('createdAt', 'DESC');
```

### **Internal options**

```js
{
  sort: {
    createdAt: 1
  }
}
```

Only `"desc"` and `-1` map to descending. Everything else maps to ascending.

---

## **10.3 `latest()` and `oldest()`**

### **Builder chain**

```js
const latest = User.query().latest();
const oldest = User.query().oldest();
```

### **Internal options**

```js
// latest()
{
  sort: {
    createdAt: -1
  }
}

// oldest()
{
  sort: {
    createdAt: 1
  }
}
```

Both default to the `createdAt` field.

---

## **10.4 Offset and limit**

### **Builder chain**

```js
const q = User
  .query()
  .offset(20)
  .take(10);
```

### **Internal options**

```js
{
  skip: 20,
  limit: 10
}
```

`offset()` aliases `skip()`. `take()` aliases `limit()`.

---

# **11. Native Modifier Translations**

## **11.1 Native find modifiers**

### **Builder chain**

```js
const q = User
  .query()
  .where('active', true)
  .hint({ active: 1 })
  .collation({ locale: 'en' })
  .comment('active-users')
  .maxTimeMS(2000)
  .readConcern('majority');
```

### **Internal options**

```js
{
  hint: { active: 1 },
  collation: { locale: 'en' },
  comment: 'active-users',
  maxTimeMS: 2000,
  readConcern: { level: 'majority' }
}
```

### **Normal `get()` route**

```js
collection.find(
  { active: true },
  {
    hint: { active: 1 },
    collation: { locale: 'en' },
    comment: 'active-users',
    maxTimeMS: 2000,
    readConcern: { level: 'majority' }
  }
).toArray();
```

### **Aggregation route caveat**

When `_isAggregation` is true, `get()` does not pass this full options object into `aggregate()`. It only converts sort, skip, limit, and projection into pipeline stages.

> **Warning**
> Native modifier methods are recorded uniformly, but not applied uniformly across all terminal routes.

---

# **12. Aggregation Helper Translations**

## **12.1 `join()`**

### **Builder chain**

```js
const q = User
  .query()
  .join('profiles', '_id', '=', 'user_id');
```

### **Internal state**

```js
{
  _isAggregation: true,
  _pipeline: [
    {
      $lookup: {
        from: 'profiles',
        localField: '_id',
        foreignField: 'user_id',
        as: 'profiles'
      }
    }
  ]
}
```

The `operator` argument is ignored.

---

## **12.2 `leftJoin()`**

### **Builder chain**

```js
const q = User
  .query()
  .leftJoin('profiles', '_id', '=', 'user_id');
```

### **Internal state**

Same as `join()`.

```js
{
  _isAggregation: true,
  _pipeline: [
    {
      $lookup: {
        from: 'profiles',
        localField: '_id',
        foreignField: 'user_id',
        as: 'profiles'
      }
    }
  ]
}
```

`leftJoin()` is only an alias.

---

## **12.3 `inRandomOrder()` after limit**

### **Builder chain**

```js
const q = User
  .query()
  .limit(5)
  .inRandomOrder();
```

### **Internal state**

```js
{
  _options: {
    limit: 5
  },
  _isAggregation: true,
  _pipeline: [
    {
      $sample: {
        size: 5
      }
    }
  ]
}
```

### **Aggregation `get()` pipeline**

```js
[
  { $match: {} },
  { $sample: { size: 5 } },
  { $limit: 5 }
]
```

---

## **12.4 `inRandomOrder()` before limit**

### **Builder chain**

```js
const q = User
  .query()
  .inRandomOrder()
  .limit(5);
```

### **Internal state**

```js
{
  _options: {
    limit: 5
  },
  _isAggregation: true,
  _pipeline: [
    {
      $sample: {
        size: 100
      }
    }
  ]
}
```

### **Aggregation `get()` pipeline**

```js
[
  { $match: {} },
  { $sample: { size: 100 } },
  { $limit: 5 }
]
```

The result count may still be five, but the sample stage was created with size `100`.

---

# **13. Normal `get()` Translation**

## **13.1 Plain read**

### **Builder chain**

```js
const rows = await User
  .query()
  .where('active', true)
  .select('name', 'email')
  .orderBy('createdAt', 'desc')
  .skip(10)
  .limit(5)
  .get();
```

### **Internal state**

```js
{
  _filter: {
    active: true
  },
  _options: {
    projection: {
      name: 1,
      email: 1
    },
    sort: {
      createdAt: -1
    },
    skip: 10,
    limit: 5
  },
  _isAggregation: false,
  _pipeline: []
}
```

### **Collection call**

```js
collection.find(
  {
    active: true
  },
  {
    projection: {
      name: 1,
      email: 1
    },
    sort: {
      createdAt: -1
    },
    skip: 10,
    limit: 5
  }
).toArray();
```

### **Post-processing**

Because the builder came from `Model.query()`, `get()` hydrates the result array into model instances.

---

# **14. Aggregation `get()` Translation**

## **14.1 Lookup with sort, skip, limit, and projection**

### **Builder chain**

```js
const rows = await User
  .query()
  .where('active', true)
  .join('profiles', '_id', '=', 'user_id')
  .select('name', 'profiles')
  .orderBy('createdAt', 'desc')
  .skip(10)
  .limit(5)
  .get();
```

### **Internal state**

```js
{
  _filter: {
    active: true
  },
  _options: {
    projection: {
      name: 1,
      profiles: 1
    },
    sort: {
      createdAt: -1
    },
    skip: 10,
    limit: 5
  },
  _isAggregation: true,
  _pipeline: [
    {
      $lookup: {
        from: 'profiles',
        localField: '_id',
        foreignField: 'user_id',
        as: 'profiles'
      }
    }
  ]
}
```

### **Aggregation pipeline built by `get()`**

```js
[
  {
    $match: {
      active: true
    }
  },
  {
    $lookup: {
      from: 'profiles',
      localField: '_id',
      foreignField: 'user_id',
      as: 'profiles'
    }
  },
  {
    $sort: {
      createdAt: -1
    }
  },
  {
    $skip: 10
  },
  {
    $limit: 5
  },
  {
    $project: {
      name: 1,
      profiles: 1
    }
  }
]
```

### **Collection call**

```js
collection.aggregate(pipeline).toArray();
```

> **Warning**
> The aggregation call shown by the builder does not receive `_options` as the second `aggregate()` argument. The builder only translates specific option fields into pipeline stages.

---

# **15. Scalar Helper Translations**

## **15.1 `first()`**

### **Builder chain**

```js
const user = await User
  .query()
  .where('active', true)
  .first();
```

### **Translation**

```js
builder.limit(1);
const results = await builder.get();
return results[0] || null;
```

### **Persistent state after execution**

```js
{
  _options: {
    limit: 1
  }
}
```

> **Warning**
> `first()` leaves `limit: 1` on the builder.

---

## **15.2 `firstOrFail()`**

### **Builder chain**

```js
const user = await User
  .query()
  .where('email', 'a@example.com')
  .firstOrFail();
```

### **Translation**

```js
const doc = await builder.first();

if (!doc) {
  throw new Error('DocumentNotFound');
}

return doc;
```

---

## **15.3 `value(column)`**

### **Builder chain**

```js
const email = await User
  .query()
  .where('username', 'ava')
  .value('email');
```

### **Translation**

```js
builder.select('email');
const doc = await builder.first();

if (!doc) return null;

return typeof doc.get === 'function'
  ? doc.get('email')
  : doc['email'];
```

### **Persistent state after execution**

```js
{
  _options: {
    projection: {
      email: 1
    },
    limit: 1
  }
}
```

---

## **15.4 `pluck(column)`**

### **Builder chain**

```js
const emails = await User
  .query()
  .where('active', true)
  .pluck('email');
```

### **Translation**

```js
builder.select('email');
const docs = await builder.get();

return docs.map((doc) =>
  typeof docs[0].get === 'function'
    ? doc.get('email')
    : doc['email']
);
```

### **Persistent state after execution**

```js
{
  _options: {
    projection: {
      email: 1
    }
  }
}
```

---

# **16. Pagination and Streaming Translations**

## **16.1 `paginate()`**

### **Builder chain**

```js
const page = await User
  .query()
  .where('active', true)
  .orderBy('createdAt', 'desc')
  .paginate(10, 3);
```

### **Computed values**

```js
const perPage = 10;
const page = 3;
const skip = (page - 1) * perPage; // 20
```

### **Collection calls**

```js
const total = await collection.countDocuments({
  active: true
});

const rows = await collection.find(
  {
    active: true
  },
  {
    sort: {
      createdAt: -1
    },
    skip: 20,
    limit: 10
  }
).toArray();
```

### **Return shape**

```js
{
  data: rows,
  meta: {
    total,
    per_page: 10,
    current_page: 3,
    last_page: Math.ceil(total / 10),
    from: 21,
    to: 20 + rows.length
  }
}
```

> **Note**
> `paginate()` does not call `get()`. It does not use cache, and it does not use aggregation mode.

---

## **16.2 `chunk()`**

### **Builder chain**

```js
await User
  .query()
  .where('active', true)
  .chunk(500, async (batch) => {
    // process
  });
```

### **Translation**

```js
const cursor = collection.find(
  { active: true },
  builder._options
);

for await (const doc of cursor) {
  // collect docs into arrays of 500
  // hydrate per doc when modelClass exists
  // call callback(batch)
}
```

Returning `false` from the callback closes the cursor and stops early.

---

## **16.3 `lazy()`**

### **Builder chain**

```js
for await (const user of User.query().where('active', true).lazy()) {
  console.log(user);
}
```

### **Translation**

```js
const cursor = collection.find(
  { active: true },
  builder._options
);

for await (const doc of cursor) {
  yield modelClass ? new modelClass(doc) : doc;
}
```

`lazy()` is a direct `find()` cursor path.

---

## **16.4 `chunkById()`**

### **Builder chain**

```js
await User
  .query()
  .where('active', true)
  .chunkById(1000, async (rows) => {
    // process
  });
```

### **Translation**

```js
builder.orderBy('_id', 'asc');
builder.limit(1000);

let lastId = null;

while (true) {
  if (lastId) {
    builder.where('_id', '>', lastId);
  }

  const results = await builder.get();

  if (results.length === 0) break;

  const shouldContinue = await callback(results);

  if (shouldContinue === false) break;
  if (results.length < 1000) break;

  lastId = results[results.length - 1]._id;
}
```

> **Warning**
> `chunkById()` mutates the builder across loop iterations. Do not reuse the same builder afterward unless that state carry-forward is intentional.

---

# **17. Write Helper Translations**

## **17.1 `insert(data)`**

### **Single document**

```js
await User.query().insert({ name: 'Ava' });
```

### **Collection call**

```js
collection.insertOne({ name: 'Ava' });
```

### **Array of documents**

```js
await User.query().insert([
  { name: 'Ava' },
  { name: 'Noah' },
]);
```

### **Collection call**

```js
collection.insertMany([
  { name: 'Ava' },
  { name: 'Noah' },
]);
```

---

## **17.2 `update(data)`**

### **Builder chain**

```js
await User
  .query()
  .where('active', false)
  .update({ active: true });
```

### **Collection call**

```js
collection.updateMany(
  {
    active: false
  },
  {
    $set: {
      active: true
    }
  }
);
```

> **Warning**
> `update(data)` always wraps `data` in `$set`. It is not a generic update-operator helper.

---

## **17.3 `delete()`**

### **Builder chain**

```js
await User
  .query()
  .where('archived', true)
  .delete();
```

### **Collection call**

```js
collection.deleteMany({
  archived: true
});
```

---

## **17.4 `increment()`**

### **Builder chain**

```js
await User
  .query()
  .where('status', 'pending')
  .increment('retries', 1);
```

### **Collection call**

```js
collection.updateMany(
  {
    status: 'pending'
  },
  {
    $inc: {
      retries: 1
    }
  }
);
```

---

## **17.5 `decrement()`**

### **Builder chain**

```js
await User
  .query()
  .where('status', 'pending')
  .decrement('remainingAttempts', 1);
```

### **Collection call**

```js
collection.updateMany(
  {
    status: 'pending'
  },
  {
    $inc: {
      remainingAttempts: -1
    }
  }
);
```

---

# **18. Atomic Helper Translations**

## **18.1 Explicit `findOneAndUpdate(filter, update, options)`**

### **Builder call**

```js
await User
  .query()
  .findOneAndUpdate(
    { email: 'a@example.com' },
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

### **Collection call**

```js
collection.findOneAndUpdate(
  { email: 'a@example.com' },
  { $set: { active: true } },
  { returnDocument: 'after' }
);
```

### **Post-processing**

If the builder has `modelClass` and the result is truthy:

```js
return new modelClass(result);
```

---

## **18.2 Current-filter `findOneAndUpdate(update, options)`**

### **Builder call**

```js
await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { returnDocument: 'after' }
  );
```

### **Collection call**

```js
collection.findOneAndUpdate(
  {
    email: 'a@example.com'
  },
  {
    $set: {
      active: true
    }
  },
  {
    returnDocument: 'after'
  }
);
```

This current-filter interpretation only works because `returnDocument` is one of the recognized option keys.

---

## **18.3 Ambiguous `findOneAndUpdate()`**

### **Builder call**

```js
await User
  .query()
  .where('email', 'a@example.com')
  .findOneAndUpdate(
    { $set: { active: true } },
    { includeResultMetadata: true }
  );
```

### **Builder interpretation**

Because `includeResultMetadata` is not one of the recognized option keys in the two-argument overload check, the builder treats this as:

```js
collection.findOneAndUpdate(
  { $set: { active: true } },
  { includeResultMetadata: true },
  {}
);
```

> **Warning**
> Use the explicit three-argument form when options matter.

---

## **18.4 Explicit `findOneAndDelete(filter, options)`**

### **Builder call**

```js
await User
  .query()
  .findOneAndDelete(
    { email: 'a@example.com' },
    { maxTimeMS: 2000 }
  );
```

### **Collection call**

```js
collection.findOneAndDelete(
  { email: 'a@example.com' },
  { maxTimeMS: 2000 }
);
```

---

# **19. Cache Translation**

## **19.1 Cache-aware `get()`**

### **Builder chain**

```js
const rows = await User
  .query()
  .where('active', true)
  .cache(60)
  .get();
```

### **Internal cache state**

```js
{
  _cacheTTL: 60
}
```

### **Cache key signature**

```js
{
  col: collection.collectionName,
  filter: {
    active: true
  },
  opts: {},
  pipe: []
}
```

### **Cache route**

```js
cacheEngine.getOrFetch(
  key,
  performQuery,
  60
);
```

If no cache engine exists, or `_cacheTTL <= 0`, the builder calls `performQuery()` directly.

---

# **20. Debug Translation**

## **20.1 `dump()`**

### **Builder chain**

```js
User
  .query()
  .where('active', true)
  .latest()
  .dump();
```

### **Output shape**

```text
--- Query Builder Dump ---
Filter: { ... }
Options: { ... }
```

If aggregation mode is enabled, it also prints:

```text
Pipeline: [ ... ]
```

---

## **20.2 `dd()`**

### **Builder chain**

```js
User
  .query()
  .where('active', true)
  .dd();
```

### **Translation**

```js
builder.dump();
process.exit(1);
```

> **Warning**
> `dd()` terminates the Node process.

---

# **21. Practical Translation Checklist**

When reviewing a `QueryBuilder` chain, ask:

| Question                                       | What to inspect                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------- |
| What collection will execute this?             | builder origin: `Model.query()`, `collection.table()`, or `Mongo.table()` |
| What is the Mongo filter?                      | `_filter` after `where*` calls                                            |
| What options are set?                          | projection, sort, skip, limit, native modifiers                           |
| Is aggregation mode enabled?                   | `join()`, `leftJoin()`, or `inRandomOrder()`                              |
| Does the terminal method use `get()`?          | determines cache and aggregation behavior                                 |
| Will results hydrate?                          | depends on `modelClass`                                                   |
| Will the builder mutate before execution?      | `first`, `find`, `value`, `pluck`, `exists`, `chunkById`                  |
| Is the write single-document or many-document? | builder writes are mostly many-document except atomic helpers             |
| Is an atomic overload ambiguous?               | prefer explicit filter/update/options forms                               |

---

# **22. Chapter Summary**

`QueryBuilder` fluency is only surface syntax. Under the hood, every chain becomes a small set of plain JavaScript objects:

* `_filter` for predicates
* `_options` for projection, sort, skip, limit, and recorded modifiers
* `_pipeline` for aggregation helper stages
* `_cacheTTL` for cache-aware `get()`
* terminal-method-specific collection calls

Once you can translate chains into those structures, the module becomes predictable. You can see when a chain is a normal `find()`, when it becomes an aggregation pipeline, when cache can apply, when hydration happens, and when a method bypasses the richer `get()` path entirely.

Reply: “Begin Chapter 19” to continue.
