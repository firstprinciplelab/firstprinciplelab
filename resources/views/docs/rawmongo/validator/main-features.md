---
title: Main Features
description: Complete production reference for RawMongo Validator.
route: /docs/1.x/rawmongo/validator/features
---

RawMongo Validator is the application-level document validation engine used by RawMongo Models. It validates plain JavaScript document objects against model schema definitions, applies defaults, and throws clear errors before invalid documents reach MongoDB.

This page documents the current production API, recommended usage patterns, implementation boundaries, and enterprise practices.

---

### Feature overview

| Feature | Current support |
|---|---|
| Direct document validation | Yes — `Validator.validate(doc, schema)` |
| Model integration | Yes — used by `Model.validate()` before `save()` |
| Default values | Yes — literal values and factory functions |
| Required fields | Yes — rejects `undefined`, `null`, and empty string |
| Type checks | Yes — `String`, `Number`, `Boolean`, `Date`, `Array`, `ObjectId` |
| Enum validation | Yes — exact value membership with `enum` |
| Numeric ranges | Yes — `min` and `max` for numbers |
| Regex validation | Yes — `match` for strings |
| ObjectId validation | Yes — BSON ObjectId validity check |
| External dependencies | No validation package required |
| Database I/O | None during validation |

---

### Importing Validator

In a RawNode project:

```js picker
import { Validator, Model, Mongo } from '#rawmongo';
```

In a standalone RawMongo package:

```js picker
import { Validator, Model, Mongo } from '@rawnode/rawmongo';
```

Use the final npm package name if RawMongo is published under a different scope.

---

### Core API

#### `Validator.validate(doc, schema)`

Validates a document object against a schema definition.

```js picker
const validated = Validator.validate(document, schema);
```

Parameters:

| Parameter | Type | Description |
|---|---|---|
| `doc` | `Object` | The document data to validate. |
| `schema` | `Object|null` | The validation schema. If no schema is provided, the original document is returned. |

Returns:

| Return | Description |
|---|---|
| `Object` | A shallow copy of the document with default values applied. |

Throws:

| Error | Description |
|---|---|
| `Error` | Thrown when a required field, type check, enum, range, or regex rule fails. |

Example:

```js picker
import { Validator, Mongo } from '#rawmongo';

const schema = {
  title: { type: String, required: true },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  author_id: { type: Mongo.ObjectId, required: true },
  created_at: { type: Date, default: () => new Date() },
};

const doc = Validator.validate({
  title: 'RawMongo in Production',
  author_id: Mongo.objectId(),
}, schema);

console.log(doc.status); // draft
```

---

### Schema definition styles

RawMongo Validator supports two primary schema styles: shorthand rules and detailed rule objects.

#### Shorthand type rules

```js picker
const schema = {
  name: String,
  age: Number,
  active: Boolean,
  created_at: Date,
  tags: Array,
  owner_id: Mongo.ObjectId,
};
```

Shorthand constructor values are normalized internally into `{ type: Constructor }`.

#### Detailed rule objects

```js picker
const schema = {
  name: {
    type: String,
    required: true,
  },

  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user',
  },

  score: {
    type: Number,
    min: 0,
    max: 100,
  },
};
```

Detailed objects are the recommended production format because they are readable, extensible, and self-documenting.

---

### Model integration

Validator is most powerful when used through RawMongo Models.

```js picker
import { Model, Mongo } from '#rawmongo';

export class User extends Model {
  static get collectionName() {
    return 'users';
  }

  static get schema() {
    return {
      name: { type: String, required: true },
      email: {
        type: String,
        required: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      },
      role: { type: String, enum: ['user', 'admin'], default: 'user' },
      active: { type: Boolean, default: true },
      created_at: { type: Date, default: () => new Date() },
      organization_id: { type: Mongo.ObjectId, required: true },
    };
  }
}
```

When a model saves, the validation flow is:

```txt picker
new User(data)
    │
    ▼
user.save()
    │
    ▼
user.validate()
    │
    ▼
Validator.validate(user._doc, User.schema)
    │
    ├── apply defaults
    ├── enforce required fields
    ├── check supported types
    ├── validate enums
    ├── validate numeric ranges
    └── validate string regex rules
    │
    ▼
collection insert/update
```

Example:

```js picker
const user = await User.create({
  name: 'Alice',
  email: 'alice@example.com',
  organization_id: Mongo.objectId(),
});

console.log(user.get('role'));   // user
console.log(user.get('active')); // true
```

---

### Defaults

Defaults are applied when the field value is strictly `undefined`.

```js picker
const schema = {
  active: { type: Boolean, default: true },
  created_at: { type: Date, default: () => new Date() },
};

const doc = Validator.validate({}, schema);

console.log(doc.active);     // true
console.log(doc.created_at); // Date instance
```

#### Literal defaults

Use literal defaults for static values:

```js picker
role: { type: String, default: 'user' }
```

#### Function defaults

Use function defaults for values that should be generated per validation call:

```js picker
created_at: { type: Date, default: () => new Date() }
```

```js picker
_id: { type: Mongo.ObjectId, default: () => Mongo.objectId() }
```

#### Important default behavior

Defaults do not replace `null`, empty strings, `false`, or `0`.

```js picker
const schema = {
  active: { type: Boolean, default: true },
};

Validator.validate({ active: false }, schema).active; // false
Validator.validate({ active: null }, schema).active;  // null, then skipped if not required
Validator.validate({}, schema).active;                // true
```

This behavior is useful because explicit values stay explicit.

---

### Required fields

`required: true` rejects:

- `undefined`
- `null`
- `''`

```js picker
const schema = {
  email: { type: String, required: true },
};

Validator.validate({}, schema);
// Error: Validation Error: Field 'email' is required.
```

`0` and `false` are valid required values:

```js picker
Validator.validate({ active: false }, {
  active: { type: Boolean, required: true },
});

Validator.validate({ quantity: 0 }, {
  quantity: { type: Number, required: true },
});
```

---

### Optional fields

If a field is `undefined` or `null` and not required, Validator skips type checks and other validations for that field.

```js picker
const schema = {
  nickname: { type: String },
};

Validator.validate({}, schema);                  // ok
Validator.validate({ nickname: null }, schema);  // ok
```

Use `required: true` when `null` should not be accepted.

---

### Type validation

#### String

```js picker
name: { type: String, required: true }
```

Passes when the value is a JavaScript string.

```js picker
Validator.validate({ name: 'Alice' }, { name: String });
```

Fails when the value is not a string.

```js picker
Validator.validate({ name: 123 }, { name: String });
// Error: Validation Error: 'name' must be a String.
```

#### Number

```js picker
age: { type: Number, min: 13, max: 120 }
```

Passes when the value is a JavaScript number.

```js picker
Validator.validate({ age: 30 }, { age: Number });
```

#### Boolean

```js picker
active: { type: Boolean, default: true }
```

Passes only for real booleans:

```js picker
Validator.validate({ active: true }, { active: Boolean });
Validator.validate({ active: false }, { active: Boolean });
```

Strings like `'true'` are not booleans.

#### Date

```js picker
created_at: { type: Date, default: () => new Date() }
```

Passes when the value is a `Date` instance.

```js picker
Validator.validate({ created_at: new Date() }, { created_at: Date });
```

A date string is not a `Date` instance:

```js picker
Validator.validate({ created_at: '2026-04-27' }, { created_at: Date });
// Error: Validation Error: 'created_at' must be a Date.
```

#### Array

```js picker
tags: { type: Array, default: () => [] }
```

Passes when the value is an array.

```js picker
Validator.validate({ tags: ['rawnode', 'mongo'] }, { tags: Array });
```

For the current implementation, prefer `Array` for array validation. Array element subtype validation such as `[String]` is not currently enforced.

#### ObjectId

```js picker
owner_id: { type: Mongo.ObjectId, required: true }
```

Passes when the value is a valid BSON ObjectId value or valid ObjectId string.

```js picker
const id = Mongo.objectId();

Validator.validate({ owner_id: id }, {
  owner_id: { type: Mongo.ObjectId, required: true },
});
```

Use this for relationships, ownership, tenant ids, organization ids, and foreign document references.

---

### Enum validation

Use `enum` for finite business states.

```js picker
const schema = {
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  },
};

Validator.validate({ status: 'approved' }, schema); // ok
Validator.validate({ status: 'deleted' }, schema);  // error
```

Enums are exact-value checks. They are ideal for:

- User roles.
- Account plans.
- Workflow states.
- Payment status.
- Visibility rules.
- Moderation status.

---

### Numeric range validation

Use `min` and `max` for numeric values.

```js picker
const schema = {
  seats: { type: Number, min: 1, max: 100000 },
};

Validator.validate({ seats: 10 }, schema); // ok
Validator.validate({ seats: 0 }, schema);  // error
```

Current behavior:

- `min` and `max` run only when the value is a number.
- They are not currently used for string length, array length, or date ranges.

---

### Regex validation

Use `match` for string format rules.

```js picker
const schema = {
  slug: {
    type: String,
    required: true,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },
};

Validator.validate({ slug: 'rawmongo-validator' }, schema); // ok
Validator.validate({ slug: 'RawMongo Validator!' }, schema); // error
```

Use anchored regexes for production validation:

```js picker
// Good: validates the entire string
/^[a-z0-9-]+$/

// Risky: may match a substring
/[a-z0-9-]+/
```

---

### Full production model example

```js picker
import { Model, Mongo } from '#rawmongo';

export class Subscription extends Model {
  static get collectionName() {
    return 'subscriptions';
  }

  static get schema() {
    return {
      account_id: {
        type: Mongo.ObjectId,
        required: true,
      },

      plan: {
        type: String,
        enum: ['free', 'pro', 'business', 'enterprise'],
        default: 'free',
      },

      status: {
        type: String,
        enum: ['trialing', 'active', 'past_due', 'cancelled'],
        default: 'trialing',
      },

      seat_count: {
        type: Number,
        min: 1,
        max: 100000,
        default: 1,
      },

      billing_email: {
        type: String,
        required: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      },

      trial_ends_at: {
        type: Date,
      },

      created_at: {
        type: Date,
        default: () => new Date(),
      },

      updated_at: {
        type: Date,
        default: () => new Date(),
      },
    };
  }
}
```

Usage:

```js picker
const subscription = await Subscription.create({
  account_id: Mongo.objectId(),
  billing_email: 'billing@example.com',
  seat_count: 25,
});

console.log(subscription.get('plan'));   // free
console.log(subscription.get('status')); // trialing
```

---

### Error handling pattern

Validator throws normal `Error` instances with readable validation messages.

In a controller or service, catch validation errors and return a structured response:

```js picker
export class UserController {
  async store(req, res) {
    try {
      const user = await User.create(req.body);
      return res.status(201).json({ data: user.toJSON() });
    } catch (error) {
      if (String(error.message || '').startsWith('Validation Error:')) {
        return res.status(422).json({
          error: 'validation_failed',
          message: error.message,
        });
      }

      throw error;
    }
  }
}
```

For larger applications, centralize this logic in an exception handler or HTTP middleware.

---

### Service-layer validation

Model validation is enough for most writes, but service-layer validation is useful when you want to validate before building models.

```js picker
import { Validator } from '#rawmongo';

export class AccountService {
  async createAccount(input) {
    const data = Validator.validate(input, Account.schema);

    return Account.create(data);
  }
}
```

This keeps business services explicit and testable.

---

### Seeder and factory validation

Use Validator in seeders to catch bad sample data before it pollutes development or staging databases.

```js picker
const users = [
  { name: 'Alice', email: 'alice@example.com' },
  { name: 'Bob', email: 'bob@example.com' },
];

for (const user of users) {
  await User.create(user);
}
```

Because `User.create()` calls model validation before saving, seeders inherit the same production rules.

---

### Testing Validator rules

Example using a minimal assertion style:

```js picker
import assert from 'node:assert/strict';
import { Validator, Mongo } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  age: { type: Number, min: 13 },
  owner_id: { type: Mongo.ObjectId, required: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
};

const valid = Validator.validate({
  name: 'Alice',
  age: 20,
  owner_id: Mongo.objectId(),
}, schema);

assert.equal(valid.role, 'user');

assert.throws(() => {
  Validator.validate({ age: 10 }, schema);
}, /Field 'name' is required/);
```

Recommended tests for each model:

- Valid minimal payload.
- Required field failure.
- Type failure.
- Default application.
- Enum failure.
- Range failure.
- Regex failure.
- ObjectId failure.

---

### Validation and database indexes

Validator is application-level. It should be paired with database-level indexes and constraints.

```js picker
await Schema.create('users', (collection) => {
  collection.unique('email');
  collection.index('organization_id');
  collection.index('role');
});
```

Use Validator for shape and business rules. Use indexes for database guarantees and query performance.

| Need | Use |
|---|---|
| Required field before save | Validator |
| Type safety before save | Validator |
| Default timestamps | Validator |
| Unique email | Schema unique index |
| Query performance | Schema index |
| TTL expiration | Schema TTL index |
| Server-side JSON schema | MongoDB validation command |

---

### Validation and security

Validator improves data safety, but it is not a complete security system.

Use it with:

- Auth guards for identity.
- Policies/gates for authorization.
- Request parsers for body size limits.
- Input allow-lists for mass assignment.
- Indexes for uniqueness and lookup safety.
- Escaping/sanitization at rendering boundaries.

Recommended model practice:

```js picker
class User extends Model {
  static fillable = ['name', 'email', 'role'];

  static get schema() {
    return {
      name: { type: String, required: true },
      email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
      role: { type: String, enum: ['user', 'admin'], default: 'user' },
    };
  }
}
```

Validation makes sure values are acceptable. Fillable/guarded patterns make sure only intended fields are accepted.

---

### Performance posture

Validator performs simple in-memory checks:

- No database queries.
- No filesystem reads.
- No network calls.
- No external validation package.
- No async I/O.

The validation path is deterministic and small enough to run before every model save.

Performance guidance:

- Prefer simple schema objects.
- Prefer anchored regexes.
- Avoid complex catastrophic-backtracking regexes.
- Validate only the fields your model owns.
- Use database indexes for uniqueness and lookup validation.

---

### Production recipes

#### User schema

```js picker
static get schema() {
  return {
    name: { type: String, required: true },
    email: { type: String, required: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    active: { type: Boolean, default: true },
    created_at: { type: Date, default: () => new Date() },
  };
}
```

#### Multi-tenant document schema

```js picker
static get schema() {
  return {
    tenant_id: { type: Mongo.ObjectId, required: true },
    owner_id: { type: Mongo.ObjectId, required: true },
    title: { type: String, required: true },
    visibility: { type: String, enum: ['private', 'team', 'public'], default: 'private' },
    created_at: { type: Date, default: () => new Date() },
  };
}
```

#### Order schema

```js picker
static get schema() {
  return {
    user_id: { type: Mongo.ObjectId, required: true },
    status: {
      type: String,
      enum: ['pending', 'paid', 'fulfilled', 'cancelled'],
      default: 'pending',
    },
    amount: { type: Number, min: 0, required: true },
    currency: { type: String, enum: ['USD', 'EUR', 'GBP'], default: 'USD' },
    created_at: { type: Date, default: () => new Date() },
  };
}
```

#### API token schema

```js picker
static get schema() {
  return {
    user_id: { type: Mongo.ObjectId, required: true },
    name: { type: String, required: true },
    token_hash: { type: String, required: true },
    scopes: { type: Array, default: () => [] },
    revoked: { type: Boolean, default: false },
    expires_at: { type: Date },
    created_at: { type: Date, default: () => new Date() },
  };
}
```

---

### Current boundaries

The current Validator is intentionally lean. These behaviors are important for accurate production usage.

#### No recursive nested validation yet

A nested object-like rule is currently treated flexibly rather than deeply validated.

```js picker
const schema = {
  profile: {
    name: String,
    timezone: String,
  },
};
```

For current strict validation, keep top-level fields explicit:

```js picker
const schema = {
  profile: { type: Object },
  profile_name: { type: String },
};
```

Or validate nested structures manually at the service layer.

#### No array element validation yet

Use `Array` for array type validation:

```js picker
tags: { type: Array, default: () => [] }
```

Array-of-subtype validation like `[String]` is not currently enforced by the type checker.

#### No async custom rules yet

Rules that require database queries, such as unique checks, should use database indexes or explicit service logic.

```js picker
await Schema.create('users', (collection) => {
  collection.unique('email');
});
```

#### No automatic coercion

Validator checks types. It does not coerce strings to numbers or strings to dates.

```js picker
// Not automatically converted:
{ age: '30' }
{ created_at: '2026-04-27' }
```

Normalize input before validation when needed.

---

### Common mistakes

#### Mistake: expecting defaults to replace null

```js picker
const schema = {
  active: { type: Boolean, default: true },
};

Validator.validate({ active: null }, schema).active; // null
```

Use `required: true` if null should be rejected.

#### Mistake: using date strings with `Date`

```js picker
Validator.validate({ created_at: '2026-04-27' }, {
  created_at: Date,
});
```

Use real `Date` objects:

```js picker
Validator.validate({ created_at: new Date('2026-04-27') }, {
  created_at: Date,
});
```

#### Mistake: using unanchored regexes

```js picker
match: /admin/
```

Prefer full-format expressions:

```js picker
match: /^(user|admin)$/
```

#### Mistake: relying on Validator for uniqueness

Validator cannot guarantee uniqueness across concurrent writes. Use unique indexes.

```js picker
await Schema.create('users', (collection) => {
  collection.unique('email');
});
```

---

### API reference

#### `Validator.validate(doc, schema)`

```js picker
Validator.validate(doc, schema);
```

Validates a document and returns a shallow validated copy.

#### `_normalizeRule(rule)`

Internal helper that normalizes shorthand schema rules.

```js picker
String       -> { type: String }
Number       -> { type: Number }
Boolean      -> { type: Boolean }
Date         -> { type: Date }
Array        -> { type: Array }
Mongo.ObjectId -> { type: ObjectId }
```

This method is internal and should not be treated as the public extension API.

#### `_checkType(field, value, type)`

Internal helper that enforces supported type checks.

This method is internal and should not be called directly by application code.

---

### Recommended production checklist

For every important model:

- Add a `static get schema()` definition.
- Mark business-required fields with `required: true`.
- Use `default` for statuses, booleans, timestamps, and arrays.
- Use `enum` for finite states.
- Use `Mongo.ObjectId` for references.
- Use `min` and `max` for numeric business constraints.
- Use anchored `match` regexes for formats.
- Pair `email`, `slug`, and external identifiers with unique indexes when needed.
- Add tests for each validation rule.
- Handle `Validation Error:` messages as `422 Unprocessable Entity` in HTTP APIs.

---

### Suggested future roadmap

RawMongo Validator can be extended in future versions with:

- Recursive nested object schemas.
- Array element validation.
- Custom synchronous validators.
- Async validators with explicit opt-in.
- Field-level coercion.
- Sanitizers and transformers.
- Error bags instead of first-error throwing.
- Conditional rules.
- `requiredIf` / `requiredUnless` helpers.
- String length rules.
- Date range rules.

The current implementation is intentionally minimal and stable, which makes it easy to reason about today while leaving room for future enterprise validation features.

---

### Summary

RawMongo Validator gives RawMongo Models a clear data contract without turning MongoDB into SQL and without adding a validation dependency.

It is best used as:

```txt picker
Model schema contract
+ application-level validation
+ database indexes
+ service-layer business rules
```

Together, those layers create predictable, production-grade MongoDB applications in RawNode.
