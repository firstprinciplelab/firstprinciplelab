---
title: Behavioral Invariants
description: CHAPTER 12 — Behavioral Invariants, Contract Tests, and Refactor Safety
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Behavioral Invariants
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]

---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter captures the **behavioral contracts** that matter most when maintaining `protocol.js`. It separates the rules that look **intentional and relied upon by adjacent modules** from the rules that are **merely current-source behavior** and should not be accidentally treated as stable API.

That distinction matters in this file because:

* the class contains **duplicate method definitions**
* the later definitions win at runtime
* `pool.js`, `mongo_client.js`, `collection.js`, and `cursor.js` already depend on a few very specific protocol behaviors

> **Warning**
> A refactor of `protocol.js` is not safe just because the file still “works.” It is safe only if the surrounding driver and cursor layers still observe the same critical contracts.

---

### **1. Two Kinds of Truth in This File**

#### **1.1 Deliberate contracts**

These are behaviors the surrounding code clearly depends on:

| Contract                                                                   | Why it looks deliberate                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `encode()` always writes `OP_MSG`                                          | Both encode and decode are hard-wired to opcode `2013`        |
| outgoing `responseTo` is always `0`                                        | Standard client-request behavior and used consistently        |
| `Connection.command()` correlates replies using `requestId` / `responseTo` | `pool.js` depends on this for promise resolution              |
| non-cursor paths eagerly materialize cursor batches                        | `pool.js` explicitly does this unless `lazyDocuments` is true |
| cursor paths force `lazyDocuments: true`                                   | `cursor.js` sets this on initialize and `getMore()`           |
| `cursor.next()` lazily deserializes one document at a time                 | This is the entire large-read strategy in `cursor.js`         |

#### **1.2 Current-source behavior that should not be promoted casually**

These behaviors are real in the current snapshot, but they do **not** look like polished, intended public contract:

| Current behavior                                                                               | Why it should be treated carefully                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `requestId: 0` is replaced with an auto-generated ID                                           | This comes from a truthy check, not an explicit protocol rule |
| the class comment says “Completely stateless”                                                  | The constructor and `nextRequestId()` prove otherwise         |
| body fields can overwrite `requestId`, `responseTo`, and `flags` in decode output              | This follows from shallow object spread, but it is fragile    |
| the active bottom Kind `1` path references `ID_CURSOR_*` names that are commented out          | This is a source inconsistency, not a design contract         |
| the active bottom reader path no longer normalizes iovec body BSON before `BSON.deserialize()` | This is weaker than the earlier helper-based implementation   |
| duplicate methods determine behavior by file order                                             | This is a maintenance hazard, not a desirable API guarantee   |

> **Note**
> Good maintenance means preserving the deliberate contracts and fixing the accidental ones intentionally, not locking both in equally.

---

### **2. Must-Preserve Behavioral Invariants**

#### **2.1 Encode invariants**

These are the safest encode-side rules to preserve unless you are intentionally redesigning the transport contract.

| Invariant                                                          | Current source behavior                                           |
| ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| opcode is always `2013`                                            | `encode()` writes `OP_MSG` unconditionally                        |
| outgoing `responseTo` is always `0`                                | `encode()` writes `0` into header offset `8`                      |
| Section Kind `0` is always present                                 | `encode()` always writes the BSON body                            |
| at most one Section Kind `1` is written                            | encode supports one optional sequence section                     |
| only `moreToCome` and `exhaustAllowed` are settable outgoing flags | checksum is not written                                           |
| `messageLength` covers the entire frame                            | header, flags, sections, and optional sequence bytes are included |

#### **2.2 Decode invariants**

These are the decode-side rules the transport layer and callers rely on.

| Invariant                                                       | Current source behavior                                                    |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| non-`OP_MSG` messages are rejected                              | explicit error on unsupported opcode                                       |
| frame length sanity is checked                                  | header length is validated and optionally matched against `expectedLength` |
| unknown section kinds are rejected                              | explicit error                                                             |
| checksum bytes are skipped when the checksum-present bit is set | decode tolerates but does not verify checksum trailers                     |
| `decode(buffer)` uses `decodeFromReader()` internally           | then eagerly materializes cursor batches                                   |
| `decodeFromReader()` is destructive                             | it consumes the supplied reader                                            |

#### **2.3 Materialization invariants**

These rules matter for compatibility with ordinary command callers and for cursor laziness.

| Invariant                                                                             | Current source behavior                       |
| ------------------------------------------------------------------------------------- | --------------------------------------------- |
| `materializeCursorBatches(msg)` mutates the same `msg` object                         | returns the same message reference            |
| eager materialization only targets `msg.cursor.firstBatch` and `msg.cursor.nextBatch` | not a generic deep walk                       |
| active bottom `_materializeBatch()` fast-bails when `batch[0]` is not a `Buffer`      | already-materialized arrays stay untouched    |
| `decode(buffer)` eagerly materializes top-level cursor batches                        | buffer decode is the eager compatibility path |
| `decodeFromReader()` alone leaves raw batch entries in place                          | pool/cursor layers decide what to do next     |

#### **2.4 Integration invariants**

These are cross-module contracts, not protocol-only details.

| Invariant                                                                                          | Current source behavior                                       |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `MongoClient.executeCommand()` injects `$db` and session/transaction fields before protocol encode | protocol serializes the final command only                    |
| `Collection.insertMany()` decides whether protocol Section Kind `1` is used                        | protocol does not infer batching on its own                   |
| `pool.js` stores `lazyDocuments` per pending request                                               | protocol does not know the caller intent by itself            |
| `cursor.js` forces `lazyDocuments: true`                                                           | large result sets depend on this                              |
| `cursor.next()` handles both `Buffer` and iovec-backed docs lazily                                 | this is the resilient large-read path in the current codebase |

---

### **3. Source Behaviors You May Change, But Only Deliberately**

#### **3.1 “Fixable” source quirks**

| Behavior today                                                           | Safer long-term alternative                                                                            |                       |                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | --------------------- | ---------------------------------------------------------------- |
| `options.requestId                                                       |                                                                                                        | this.nextRequestId()` | explicit undefined/null check so `0` can be preserved if desired |
| decode returns `{ requestId, responseTo, flags, ...body }`               | return `{ header, body }` or otherwise prevent header/body key collisions                              |                       |                                                                  |
| duplicate method bodies                                                  | keep exactly one implementation of each method                                                         |                       |                                                                  |
| active bottom Kind `1` identifier matching uses undefined constant names | align with `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES` or reinstate helper-based identifier parsing |                       |                                                                  |
| active bottom Kind `0` body decode uses raw `reader.readBytes(bsonSize)` | route through `_ensureBsonBuffer()` again for iovec safety                                             |                       |                                                                  |

#### **3.2 The important maintenance rule**

A source quirk is not automatically a stable public promise.

That means you can fix one of these behaviors, but you should:

1. change it intentionally
2. update the documentation
3. run or add contract tests for the surrounding layers

> **Warning**
> The most dangerous refactor is one that “simplifies” `protocol.js` but silently breaks `pool.js` or `cursor.js`.

---

### **4. Contract Test Matrix**

This matrix is the quickest way to decide whether a protocol refactor preserved the behaviors RawMongo currently depends on.

| Test                                                     | What it protects                                           | Expected result in current code                           |
| -------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| body-only encode header test                             | opcode, request ID, responseTo, flags, section kind layout | passes                                                    |
| body-only round-trip decode test                         | basic encode/decode compatibility                          | passes                                                    |
| flag bit test                                            | `moreToCome` / `exhaustAllowed` encoding                   | passes                                                    |
| request counter wrap test                                | `nextRequestId()` masking behavior                         | passes                                                    |
| `decode(buffer)` eager materialization test              | buffer-based decode compatibility                          | passes                                                    |
| `materializeCursorBatches(msg)` in-place mutation test   | mutation semantics                                         | passes                                                    |
| cursor initialize forces `lazyDocuments: true`           | cross-module lazy cursor contract                          | passes                                                    |
| pool eager-vs-lazy branch test                           | request-level materialization policy                       | passes when tested against `pool.js` logic                |
| Section Kind `1` active reader decode test               | reply sequence decode correctness                          | **unsafe / should be treated as broken in this snapshot** |
| reader-based contiguous-vs-iovec body decode parity test | streaming-reader BSON view safety                          | **unsafe / should be treated carefully in this snapshot** |

---

### **5. Copy/Paste Contract Tests**

#### **5.1 Body-only header contract**

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);

assert.equal(wire.readInt32LE(4), 42);
assert.equal(wire.readInt32LE(8), 0);
assert.equal(wire.readInt32LE(12), 2013);
assert.equal(wire.readUInt32LE(16), 0);
assert.equal(wire.readUInt8(20), 0);
```

##### **What this locks down**

* fixed opcode
* fixed outgoing `responseTo`
* no surprise outgoing flags
* Section Kind `0` starts at byte `20`

---

#### **5.2 Flag encoding contract**

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  {
    requestId: 1,
    moreToCome: true,
    exhaustAllowed: true
  }
);

const flags = wire.readUInt32LE(16);

assert.equal((flags & (1 << 1)) !== 0, true);
assert.equal((flags & (1 << 16)) !== 0, true);
assert.equal((flags & 1) !== 0, false); // checksum flag is not written by encode()
```

##### **What this locks down**

* only the two supported outgoing flags are set
* checksum is still encode-disabled

---

#### **5.3 Request counter contract**

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

assert.equal(protocol.nextRequestId(), 1);
assert.equal(protocol.nextRequestId(), 2);

protocol.requestCounter = 0x7ffffffe;
assert.equal(protocol.nextRequestId(), 0x7fffffff);
assert.equal(protocol.nextRequestId(), 0);
```

##### **What this locks down**

* increment behavior
* 31-bit masking
* wraparound semantics

> **Note**
> This test reaches into source-level instance state. That is acceptable for maintenance tests on this module.

---

#### **5.4 Body-only round-trip contract**

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);

const msg = protocol.decode(wire);

assert.equal(msg.requestId, 7);
assert.equal(msg.responseTo, 0);
assert.equal(msg.flags, 0);
assert.equal(msg.ping, 1);
assert.equal(msg.$db, 'admin');
```

##### **What this locks down**

* contiguous buffer decode still works
* body-only encode/decode compatibility remains intact

---

#### **5.5 In-place materialization contract**

```js picker
import assert from 'node:assert/strict';
import BSON from '#bson';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const msg = {
  cursor: {
    firstBatch: [
      BSON.serialize({ _id: 1, name: 'Ada' })
    ]
  }
};

const out = protocol.materializeCursorBatches(msg);

assert.equal(out, msg);
assert.equal(msg.cursor.firstBatch[0].name, 'Ada');
```

##### **What this locks down**

* same-object return
* same-array mutation
* eager BSON materialization for `Buffer[]`

---

#### **5.6 `decode(buffer)` eager-materialization contract**

```js picker
import assert from 'node:assert/strict';
import BSON from '#bson';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const msg = {
  cursor: {
    firstBatch: [
      BSON.serialize({ _id: 1, n: 'x' })
    ]
  }
};

protocol.materializeCursorBatches(msg);

assert.equal(typeof msg.cursor.firstBatch[0], 'object');
assert.equal(msg.cursor.firstBatch[0].n, 'x');
```

##### **Why this test still matters**

`decode(buffer)` calls `materializeCursorBatches(msg)` automatically. This helper test isolates that eager-materialization policy without needing to construct a full cursor reply frame.

---

#### **5.7 Cursor lazy-doc contract**

```js picker
import assert from 'node:assert/strict';
import { FindCursor } from '#rawmongo';

let seen = null;

const fakeClient = {
  async executeCommand(dbName, cmd, options) {
    seen = { dbName, cmd, options };
    return {
      ok: 1,
      cursor: {
        id: { toString() { return '0'; } },
        firstBatch: []
      }
    };
  }
};

const cursor = new FindCursor(fakeClient, 'app.users', { active: true });
await cursor.hasNext();

assert.equal(seen.dbName, 'app');
assert.equal(seen.options.lazyDocuments, true);
```

##### **What this locks down**

* cursor initialization still forces lazy documents
* the lazy BSON strategy remains coordinated above the protocol layer

---

### **6. Known Broken or Snapshot-Specific Contracts**

These should be documented and tested as **expected failures** or **todo tests**, not promoted as correct stable behavior.

#### **6.1 Active bottom Section Kind `1` decode mismatch**

The active bottom `decodeFromReader()` compares identifier bytes against:

```js picker
ID_CURSOR_FIRST_BATCH
ID_CURSOR_NEXT_BATCH
```

But the file defines:

```js picker
ID_FIRST_BATCH_BYTES
ID_NEXT_BATCH_BYTES
```

##### **Maintenance implication**

A real Section Kind `1` decode contract test should currently be marked as:

* expected to fail
* blocked on source cleanup
* not part of the “must-pass stable core” until fixed

---

#### **6.2 Active bottom body decode does not restore contiguous BSON views**

The earlier helper-based reader path used `_ensureBsonBuffer()` before deserializing the body. The active bottom path does not.

##### **Maintenance implication**

A streaming-reader test where the body BSON spans chunk boundaries should currently be treated as:

* a bug-catching regression test
* not a stable “this already works” contract

---

#### **6.3 Duplicate method shadowing is not a contract**

The file currently depends on later definitions overriding earlier ones. That is true JavaScript behavior, but it should not be treated as a desirable protocol contract.

##### **Maintenance implication**

A cleanup that removes duplicate methods is healthy **if** it preserves the real behaviors the surrounding modules depend on.

> **Warning**
> “The later duplicate wins” is a source fact, not a product guarantee.

---

### **7. Recommended Test Buckets for Future Refactors**

#### **7.1 Keep these tests green at all times**

| Bucket                | Minimum coverage                                         |
| --------------------- | -------------------------------------------------------- |
| header encode         | opcode, requestId, responseTo, flags, first section kind |
| body-only decode      | contiguous full-frame decode                             |
| request IDs           | increment + wraparound                                   |
| eager materialization | `materializeCursorBatches()` on `Buffer[]`               |
| cursor laziness       | `lazyDocuments: true` from cursor initialization         |

#### **7.2 Add these tests before changing the decode path**

| Bucket                               | Why it matters                                                           |
| ------------------------------------ | ------------------------------------------------------------------------ |
| chunk-split body BSON test           | catches missing `_ensureBsonBuffer()` behavior                           |
| Section Kind `1` reply decode test   | catches identifier parsing mismatches                                    |
| mixed raw batch materialization test | catches `Buffer` vs iovec vs object array behavior                       |
| pool reply integration test          | proves request correlation and eager/lazy branch behavior remain correct |

---

### **8. Refactor Approval Checklist**

A `protocol.js` edit is safer to merge when all of the following are true:

| Check                                                                    | Why                                         |
| ------------------------------------------------------------------------ | ------------------------------------------- |
| one definitive `decodeFromReader()` remains                              | removes shadowing ambiguity                 |
| one definitive `materializeCursorBatches()` remains                      | removes eager-materialization ambiguity     |
| body-only encode/decode tests pass                                       | protects the most stable core behavior      |
| cursor lazy-doc tests pass                                               | protects large-read behavior                |
| pending request correlation still works in `pool.js`                     | protects core request/response routing      |
| documented known defects are either fixed or still explicitly documented | prevents silent drift between code and docs |

---

### **9. Source Anchor Map for This Chapter**

| File              | Key lines   | Why they matter here                                             |
| ----------------- | ----------- | ---------------------------------------------------------------- |
| `protocol.js`     | 50–69       | instance state and request ID generation                         |
| `protocol.js`     | 82–159      | encode layout and outgoing flags                                 |
| `protocol.js`     | 179–439     | earlier helper-rich decode/materialization path                  |
| `protocol.js`     | 471–657     | active bottom materialization and active bottom decode path      |
| `pool.js`         | 11, 129–157 | shared protocol instance and request storage                     |
| `pool.js`         | 236–254     | eager-vs-lazy materialization decision                           |
| `pool.js`         | 355–519     | reader contract and iovec-returning reads                        |
| `cursor.js`       | 70–104      | lazy per-document BSON parse                                     |
| `cursor.js`       | 163–231     | cursor initialize/getMore forcing `lazyDocuments: true`          |
| `collection.js`   | 91–127      | `insertMany()` decides when protocol document sequences are used |
| `mongo_client.js` | 128–161     | final command shaping before protocol encode                     |

---

### **10. Chapter Summary**

The safest way to maintain `protocol.js` is to think in **contracts**, not just in code blocks.

Preserve these behaviors unless you are intentionally redesigning them:

* `OP_MSG`-only framing
* body-only encode/decode stability
* request/reply correlation via request ID and `responseTo`
* eager batch materialization for ordinary command paths
* lazy batch preservation for cursor paths

Treat these as **current-source issues**, not stable guarantees:

* duplicate method shadowing
* `requestId: 0` fallback
* header/body key collisions in decode output
* the active bottom Section Kind `1` constant mismatch
* the missing iovec-body normalization in the active bottom reader path

That separation gives maintainers a clear rule: **keep the real driver contracts stable, and fix the accidental source quirks deliberately rather than inheriting them by accident**.

