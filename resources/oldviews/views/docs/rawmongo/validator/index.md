---
title: RawMongo Validator
description: Production-grade model validation for RawMongo documents.
route: /docs/1.x/rawmongo/validator
---


**RawMongo Validator** is the document validation engine behind RawMongo Models. It gives MongoDB applications a clean, Laravel-inspired way to enforce application-level structure before documents are persisted — without sacrificing MongoDB’s flexible document model.

RawMongo Validator answers a simple production question:

> “How do we keep MongoDB flexible while still making our application data predictable, safe, and consistent?”

It validates model documents against a schema definition, applies defaults, checks required fields, verifies supported JavaScript/BSON types, enforces enums, validates numeric ranges, and matches string formats with regular expressions.

```js picker
import { Model, Mongo } from '#rawmongo';

class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: {
        type: String,
        required: true,
      },

      email: {
        type: String,
        required: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      },

      role: {
        type: String,
        enum: ['user', 'admin', 'editor'],
        default: 'user',
      },

      active: {
        type: Boolean,
        default: true,
      },

      age: {
        type: Number,
        min: 13,
        max: 120,
      },

      organization_id: {
        type: Mongo.ObjectId,
        required: true,
      },

      created_at: {
        type: Date,
        default: () => new Date(),
      },
    };
  }
}

const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
  organization_id: Mongo.objectId(),
});
```

The model is still a MongoDB document. The database is still flexible. But your application now has a reliable validation contract.

---

### Definition

**RawMongo Validator is the in-memory application validation layer for RawMongo model documents.**

It runs before model persistence, returns a validated document copy with defaults applied, and throws clear validation errors when a document violates the model schema.

It is not a database migration system, index builder, or server-side MongoDB JSON Schema validator. For database structure and indexes, use **RawMongo Schema**. For document validation before writes, use **RawMongo Validator** through `Model.schema` or directly through `Validator.validate()`.

---

### Why RawMongo Validator exists

MongoDB is intentionally flexible. That flexibility is powerful, but production applications still need predictable data contracts.

RawMongo Validator gives teams a lightweight validation layer that fits MongoDB instead of fighting it.

```txt picker
MongoDB flexibility
+ Model-level validation
+ Defaults
+ Type checks
+ ObjectId awareness
+ Fail-fast errors
= predictable production documents
```

It helps teams prevent common application data problems:

- Missing required fields.
- Invalid types before persistence.
- Invalid ObjectId references.
- Unsupported enum values.
- Out-of-range numeric values.
- Badly formatted strings.
- Missing timestamps or status defaults.

---

### The fastest way to understand it

RawMongo Validator is usually used through a model:

```js picker
class Product extends Model {
  static get collectionName() {
    return 'products';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      sku: { type: String, required: true, match: /^[A-Z0-9-]+$/ },
      price: { type: Number, min: 0 },
      status: { type: String, enum: ['draft', 'active', 'archived'], default: 'draft' },
      created_at: { type: Date, default: () => new Date() },
    };
  }
}

await Product.create({
  name: 'RawNode Hoodie',
  sku: 'RN-HOODIE-001',
  price: 49.99,
});
```

Before the document is saved, RawMongo validates it and applies defaults:

```js picker
{
  name: 'RawNode Hoodie',
  sku: 'RN-HOODIE-001',
  price: 49.99,
  status: 'draft',
  created_at: 2026-04-27T00:00:00.000Z
}
```

When a document is invalid, RawMongo fails early:

```js picker
await Product.create({
  sku: 'bad sku with spaces',
  price: -10,
});

// Error: Validation Error: Field 'name' is required.
```

---

### Direct Validator usage

You can also validate documents directly without a model:

```js picker
import { Validator, Mongo } from '#rawmongo';

const schema = {
  title: { type: String, required: true },
  visibility: { type: String, enum: ['public', 'private'], default: 'private' },
  owner_id: { type: Mongo.ObjectId, required: true },
  created_at: { type: Date, default: () => new Date() },
};

const document = Validator.validate(
  {
    title: 'Enterprise RawMongo Guide',
    owner_id: Mongo.objectId(),
  },
  schema
);

console.log(document.visibility); // private
```

This is useful in scripts, seeders, factories, custom repositories, tests, and internal services that want the same validation behavior without instantiating a model class.

---

### Strongest selling points

#### 1. Model-native validation

Define your contract next to the model it protects.

```js picker
class Invoice extends Model {
  static get schema() {
    return {
      invoice_number: { type: String, required: true },
      amount: { type: Number, min: 0, required: true },
      status: { type: String, enum: ['open', 'paid', 'void'], default: 'open' },
    };
  }
}
```

No external validation library. No separate dependency tree. No hidden runtime magic.

#### 2. Default values before persistence

Defaults are applied only when the field is strictly `undefined`.

```js picker
created_at: { type: Date, default: () => new Date() }
```

This keeps insert behavior predictable while avoiding accidental replacement of explicit `null` values.

#### 3. Fail-fast required fields

Required fields reject `undefined`, `null`, and empty strings.

```js picker
email: { type: String, required: true }
```

`0` and `false` remain valid values, which is important for numeric and boolean fields.

#### 4. JavaScript and BSON type awareness

RawMongo Validator understands the core types applications use every day:

```js picker
{
  name: String,
  age: Number,
  active: Boolean,
  created_at: Date,
  tags: Array,
  user_id: Mongo.ObjectId,
}
```

The ObjectId check uses RawMongo’s BSON ObjectId support, so string ObjectIds and BSON ObjectId values can be validated consistently.

#### 5. Enum validation

Constrain business states clearly:

```js picker
status: {
  type: String,
  enum: ['pending', 'approved', 'rejected'],
  default: 'pending',
}
```

Enums are excellent for roles, statuses, visibility modes, workflow states, payment states, and environment flags.

#### 6. Numeric boundaries

Protect numeric fields with `min` and `max`:

```js picker
quantity: { type: Number, min: 1, max: 999 }
```

This helps catch invalid business values before they reach the database.

#### 7. Regex-backed format rules

Use `match` for strings that need a specific shape:

```js picker
slug: {
  type: String,
  required: true,
  match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
}
```

Use anchored expressions for production formats so partial matches do not pass unexpectedly.

#### 8. Zero I/O validation path

Validator performs in-memory checks only. It does not read files, query databases, open sockets, or block on external services.

That makes it safe to run before every model save.

---

### Where Validator fits in RawMongo

```txt picker
HTTP Request / Service Input
        │
        ▼
RawMongo Model
        │
        ├── static schema
        │
        ▼
RawMongo Validator
        │
        ├── apply defaults
        ├── enforce required fields
        ├── check supported types
        ├── validate enums
        ├── validate numeric min/max
        └── validate string regex matches
        │
        ▼
RawMongo Collection Write
        │
        ▼
MongoDB
```

Validator protects the application boundary. Collection writes still use RawMongo’s driver layer, sessions, write concern, transactions, and native MongoDB semantics.

---

### Rule cheat sheet

| Rule | Purpose | Example |
|---|---|---|
| `type` | Enforce supported type | `{ type: String }` |
| `required` | Require non-empty value | `{ required: true }` |
| `default` | Apply value when field is `undefined` | `{ default: () => new Date() }` |
| `enum` | Restrict value to a list | `{ enum: ['user', 'admin'] }` |
| `min` | Minimum numeric value | `{ type: Number, min: 0 }` |
| `max` | Maximum numeric value | `{ type: Number, max: 100 }` |
| `match` | Regex format validation for strings | `{ match: /^[a-z0-9-]+$/ }` |

---

### Supported type checks

| Type | Passes when |
|---|---|
| `String` | Value is a JavaScript string |
| `Number` | Value is a JavaScript number |
| `Boolean` | Value is a JavaScript boolean |
| `Date` | Value is a `Date` instance |
| `Array` | Value is an array |
| `ObjectId` | Value passes RawMongo BSON `ObjectId.isValid(value)` |

---

### Recommended model pattern

```js picker
import { Model, Mongo } from '#rawmongo';

export class Account extends Model {
  static get collectionName() {
    return 'accounts';
  }

  static get schema() {
    return {
      owner_id: { type: Mongo.ObjectId, required: true },
      name: { type: String, required: true },
      plan: { type: String, enum: ['free', 'pro', 'enterprise'], default: 'free' },
      seat_count: { type: Number, min: 1, max: 100000, default: 1 },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
      updated_at: { type: Date, default: () => new Date() },
    };
  }
}
```

This pattern gives teams a stable place to document business data rules while still allowing MongoDB to store flexible document structures.

---

### Production usage patterns

#### Validate at the model layer

Let `Model.save()` and `Model.create()` enforce the schema before persistence.

```js picker
await Account.create({
  owner_id: Mongo.objectId(),
  name: 'RawNode Cloud',
});
```

#### Validate at service boundaries

Use direct validation for service-level input before building a model.

```js picker
const payload = Validator.validate(input, Account.schema);
const account = await Account.create(payload);
```

#### Combine with database indexes

Validator protects the application layer. Indexes protect the database layer.

```js picker
await Schema.create('accounts', (collection) => {
  collection.unique('name');
  collection.index('owner_id');
  collection.index('plan');
});
```

#### Combine with transactions

Validation happens before the write command is sent, so invalid data fails before transactional writes begin doing work.

```js picker
await Mongo.transaction(async (session) => {
  await Account.create({
    owner_id: Mongo.objectId(),
    name: 'Enterprise Account',
  }, { session });
});
```

---

### What RawMongo Validator is not

RawMongo Validator is intentionally lean. It does not currently replace:

- Database unique indexes.
- MongoDB server-side JSON Schema validation.
- Asynchronous uniqueness checks.
- Nested object validation.
- Array element validation.
- Input sanitization.
- Authorization policies.
- Request body parsing.

Use Validator for **document shape and business constraints before persistence**. Use indexes, policies, middleware, and database commands for the rest.

---

### Current implementation notes

The current Validator is deliberately small and predictable:

- `default` only applies when the field value is `undefined`.
- Optional `undefined` and `null` values skip type checks.
- `required` rejects `undefined`, `null`, and `''`.
- `min` and `max` currently apply to numbers.
- `match` currently applies to strings.
- Use `Array` for array type validation.
- Object/nested schema definitions are currently treated flexibly rather than recursively validated.

These notes are useful because they make the current API easy to reason about in production.

---

### Best-fit use cases

RawMongo Validator is ideal for:

- Model schema enforcement.
- Required business fields.
- Default timestamps and statuses.
- Status and role enums.
- ObjectId relationship references.
- Numeric business boundaries.
- String format checks.
- Test fixtures and seeders.
- Service-level validation before model persistence.

---

### Enterprise checklist

Before using Validator in production models:

- Define a schema for every critical model.
- Add `required: true` for all business-required fields.
- Use defaults for timestamps, statuses, and booleans.
- Use enums for finite workflow states.
- Use `ObjectId` for document references.
- Use anchored regexes for string formats.
- Pair validation with unique indexes for uniqueness rules.
- Catch validation errors at controller/service boundaries.
- Add tests for valid payloads, invalid payloads, and default application.

---

### Summary

RawMongo Validator gives RawMongo the best of both worlds:

```txt picker
MongoDB flexibility
+ RawNode structure
+ Laravel-like model contracts
+ BSON-aware validation
+ no external validation package
```

It is simple enough to understand instantly and strong enough to protect production model writes.
