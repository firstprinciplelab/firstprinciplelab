# Security Architecture

Security is profile-driven and additive. The compatibility profile keeps existing behavior; strict profiles activate input budgets and execution policies.

## Bounded resources

`BsonBudget` accounts for document bytes, depth, keys, array items, string bytes, binary bytes, and work units. Limit failures produce structured errors before unbounded traversal or allocation.

## Host JavaScript execution

The serializer treats getters and `toBSON()` as explicit policy boundaries. Production mode rejects accessors and requires an allowlist for custom BSON conversion.

## Binary parsing

The decoder validates:

- Container-relative lengths.
- Final terminators.
- String lengths and null terminators.
- Binary subtype lengths.
- UTF-8 according to the selected validation policy.
- Duplicate keys and canonical arrays where enabled.

## Wire parsing

RawMongo validates the OP_MSG header, signed message length, opcode, sections, identifiers, embedded BSON boundaries, negotiated server limits, and optional CRC-32C.
