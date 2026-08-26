---
title: Inferred Types
description: CHAPTER 17 — Inferred Types, JSDoc Contracts & Static-Analysis Guidance
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/inferred-types
category: Inferred Types
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the **type contract implied by the JavaScript source**. `bucket.js` is plain JavaScript with JSDoc comments, not a TypeScript implementation. The type shapes below are therefore **inferred from executable behavior and visible comments**, not from a shipped `.d.ts` file in the module itself.

> **✅ Confirmed**
> The source exposes a JavaScript class named `GridFSBucket`, imports Node stream classes, uses BSON `ObjectId` and `Binary`, and returns Node `Writable` / `Readable` streams from upload/download methods.

---

### **1. Static Typing Status**

#### **1.1 What the source provides**

| Item                                        | Present? | Notes                                                |
| ------------------------------------------- | -------: | ---------------------------------------------------- |
| JavaScript class export                     |    ✅ Yes | `export class GridFSBucket`                          |
| JSDoc method comments                       |    ✅ Yes | Present on public methods                            |
| Runtime validation                          |     ❌ No | Constructor and method parameters are mostly trusted |
| TypeScript source                           |     ❌ No | The provided module is JavaScript                    |
| Official `.d.ts` declaration in `bucket.js` |     ❌ No | No declaration file is part of this file             |
| Runtime type guards                         |     ❌ No | Callers must validate inputs themselves              |

#### **1.2 What this means for users**

If your project uses TypeScript or static analysis, you should treat the type definitions in this chapter as **consumer-side declarations**. They describe what the source actually expects and returns, but they are not emitted by `bucket.js`.

> **Warning**
> A type declaration can make the API look safer than it is at runtime. The JavaScript implementation does not enforce most of these types.

---

### **2. Public Type Surface**

#### **2.1 Class shape**

```ts picker
class GridFSBucket {
  constructor(db: DbLike, options?: GridFSBucketOptions);

  openUploadStream(filename: string, options?: GridFSUploadOptions): Writable;

  openUploadStreamWithId(
    id: unknown,
    filename: string,
    options?: GridFSUploadOptions
  ): Writable;

  openDownloadStream(id: unknown): Readable;

  openDownloadStreamByName(
    filename: string,
    options?: GridFSDownloadByNameOptions
  ): Readable;

  delete(id: unknown): Promise<void>;

  rename(id: unknown, newName: string): Promise<void>;

  find(filter?: Record<string, unknown>, options?: Record<string, unknown>): FindCursorLike;

  drop(): Promise<void>;
}
```

#### **2.2 Why `id` is shown as `unknown` in the inferred declaration**

The JSDoc comments describe upload/download IDs as `ObjectId`, but the executable code does not validate that. The methods pass `id` directly into documents and filters.

##### **Operationally recommended type**

For real applications, use a stricter application-level alias:

```ts picker
type GridFSFileId = ObjectId;
```

Then wrap the raw class with stricter method signatures.

> **Tip**
> The safest production contract is “`ObjectId` unless your application intentionally supports a custom non-null `_id` type.”

---

### **3. Options Types**

#### **3.1 Bucket constructor options**

```ts picker
interface GridFSBucketOptions {
  bucketName?: string;
  chunkSize?: number;
}
```

#### **3.2 Runtime defaults**

| Option       | Type     | Runtime default | Source behavior                                      |
| ------------ | -------- | --------------: | ---------------------------------------------------- |
| `bucketName` | `string` |          `"fs"` | Uses <code>options.bucketName &#124;&#124; "fs"</code> |
| `chunkSize`  | `number` |    `255 * 1024` | Uses <code>options.chunkSize &#124;&#124; 255 * 1024</code> |

#### **3.3 Important static-analysis warning**

A TypeScript declaration like this:

```ts picker
chunkSize?: number;
```

does not by itself prevent unsafe values such as:

```ts picker
new GridFSBucket(db, { chunkSize: -1 });
new GridFSBucket(db, { chunkSize: 1.5 });
new GridFSBucket(db, { chunkSize: Number.NaN });
```

The runtime code does not validate those cases.

##### **Recommended stricter wrapper type**

```ts picker
interface SafeGridFSBucketOptions {
  bucketName?: string;
  chunkSize?: PositiveInteger;
}
```

`PositiveInteger` would need to be enforced by your own runtime guard because TypeScript cannot prove it for arbitrary runtime values.

---

#### **3.4 Upload options**

```ts picker
interface GridFSUploadOptions {
  metadata?: unknown;
}
```

#### **3.5 Upload option behavior**

| Option        | Runtime behavior                                      |
| ------------- | ----------------------------------------------------- |
| `metadata`    | Stored as <code>options.metadata &#124;&#124; null</code> |
| Any other key | Ignored by `bucket.js`                                |

That means this compiles in a loose structural type system:

```ts picker
bucket.openUploadStream("file.txt", {
  metadata: { ownerId: "u1" },
  contentType: "text/plain"
});
```

But `contentType` is not read unless you store it under `metadata`.

##### **Correct pattern**

```ts picker
bucket.openUploadStream("file.txt", {
  metadata: {
    contentType: "text/plain",
    ownerId: "u1"
  }
});
```

---

#### **3.6 Download-by-name options**

```ts picker
interface GridFSDownloadByNameOptions {
  revision?: number;
}
```

#### **3.7 Download-by-name default**

`revision` uses nullish fallback:

```js
options.revision ?? -1
```

So these are equivalent:

```js
bucket.openDownloadStreamByName("report.pdf");
bucket.openDownloadStreamByName("report.pdf", {});
bucket.openDownloadStreamByName("report.pdf", { revision: undefined });
bucket.openDownloadStreamByName("report.pdf", { revision: null });
```

All select the latest revision.

> **✅ Confirmed**
> Unlike `bucketName`, `chunkSize`, and `metadata`, `revision` uses `??`, so `revision: 0` is preserved.

---

### **4. Minimal Structural Types Required by the Bucket**

`GridFSBucket` does not require a specific concrete `Db` class at construction time. It requires a `db` object that supports the methods the bucket calls.

#### **4.1 Minimal `DbLike`**

```ts picker
interface DbLike {
  collection(name: string): CollectionLike;
}
```

#### **4.2 Minimal `CollectionLike`**

```ts picker
interface CollectionLike {
  insertOne(document: Record<string, unknown>): Promise<InsertOneResultLike>;

  findOne(filter: Record<string, unknown>): Promise<Record<string, unknown> | null>;

  find(
    filter?: Record<string, unknown>,
    options?: Record<string, unknown>
  ): FindCursorLike;

  deleteOne(filter: Record<string, unknown>): Promise<DeleteResultLike>;

  deleteMany(filter: Record<string, unknown>): Promise<DeleteResultLike>;

  updateOne(
    filter: Record<string, unknown>,
    update: Record<string, unknown>
  ): Promise<UpdateResultLike>;

  drop(): Promise<unknown>;
}
```

#### **4.3 Minimal result types used by the bucket**

```ts picker
interface InsertOneResultLike {
  acknowledged: boolean;
  insertedId?: unknown;
}

interface DeleteResultLike {
  deletedCount: number;
}

interface UpdateResultLike {
  matchedCount: number;
}
```

#### **4.4 What fields are ignored**

The bucket ignores most lower-level result fields.

| Result source             | Field used     | Fields ignored by bucket                       |
| ------------------------- | -------------- | ---------------------------------------------- |
| chunk `insertOne(...)`    | none           | all result fields                              |
| metadata `insertOne(...)` | `acknowledged` | `insertedId`                                   |
| `deleteOne(...)`          | `deletedCount` | any other fields                               |
| `deleteMany(...)`         | none           | `deletedCount` and any other fields            |
| `updateOne(...)`          | `matchedCount` | `modifiedCount`, `upsertedId`, `upsertedCount` |

---

### **5. Cursor-Like Type Returned by `find(...)`**

`find(...)` returns the raw metadata cursor from `filesCollection.find(...)`.

A minimal type for the methods used throughout these docs is:

```ts picker
interface FindCursorLike<T = Record<string, unknown>> {
  sort(spec: Record<string, 1 | -1>): this;
  skip(count: number): this;
  limit(count: number): this;
  project(spec: Record<string, unknown>): this;

  next(): Promise<T | null>;
  toArray(): Promise<T[]>;
  close(): Promise<void>;

  [Symbol.asyncIterator](): AsyncIterator<T>;
}
```

#### **5.1 Why the cursor type is intentionally broad**

The actual cursor implementation exposes more methods than the bucket needs. Since `bucket.find(...)` returns the raw cursor, advanced consumers can use cursor features directly. Static declarations should therefore either:

1. import the real cursor type from RawMongo if one exists in your project, or
2. use a broad structural cursor type like the one above.

> **Note**
> The bucket does not wrap or normalize metadata cursor results.

---

### **6. Stored Document Types**

These are not exported as formal types by `bucket.js`, but they are useful for application code.

#### **6.1 File metadata document**

```ts picker
interface GridFSFileDocument<Metadata = unknown, Id = ObjectId> {
  _id: Id;
  length: number;
  chunkSize: number;
  uploadDate: Date;
  filename: string;
  metadata: Metadata | null;
}
```

#### **6.2 Runtime caveat**

The source does not enforce `filename: string` or `metadata: object`. This type represents the **recommended contract**, not a runtime guarantee.

#### **6.3 Chunk document**

```ts picker
interface GridFSChunkDocument<Id = ObjectId> {
  files_id: Id;
  n: number;
  data: Binary;
}
```

#### **6.4 Important relationship**

```ts picker
GridFSChunkDocument.files_id === GridFSFileDocument._id
```

That relationship is created by upload code when `id` is non-null and stable.

> **Warning**
> If `openUploadStreamWithId(undefined, ...)` or `openUploadStreamWithId(null, ...)` is used, adjacent insert behavior can break the intended relationship between chunk `files_id` and metadata `_id`.

---

### **7. Recommended Consumer-Side Declaration File**

If your TypeScript project needs a local declaration shim, use this as a starting point and adjust module specifiers to your project.

```ts picker
import type { Readable, Writable } from "node:stream";

export interface GridFSBucketOptions {
  bucketName?: string;
  chunkSize?: number;
}

export interface GridFSUploadOptions<Metadata = unknown> {
  metadata?: Metadata;
}

export interface GridFSDownloadByNameOptions {
  revision?: number;
}

export interface GridFSFileDocument<Metadata = unknown, Id = unknown> {
  _id: Id;
  length: number;
  chunkSize: number;
  uploadDate: Date;
  filename: string;
  metadata: Metadata | null;
}

export interface GridFSChunkDocument<Id = unknown, BinaryType = unknown> {
  files_id: Id;
  n: number;
  data: BinaryType;
}

export interface FindCursorLike<T = Record<string, unknown>> {
  sort(spec: Record<string, 1 | -1>): this;
  skip(count: number): this;
  limit(count: number): this;
  project(spec: Record<string, unknown>): this;

  next(): Promise<T | null>;
  toArray(): Promise<T[]>;
  close(): Promise<void>;

  [Symbol.asyncIterator](): AsyncIterator<T>;
}

export interface DbLike {
  collection(name: string): unknown;
}

export declare class GridFSBucket {
  readonly db: DbLike;
  readonly bucketName: string;
  readonly chunkSize: number;
  readonly filesCollection: unknown;
  readonly chunksCollection: unknown;

  constructor(db: DbLike, options?: GridFSBucketOptions);

  openUploadStream<Metadata = unknown>(
    filename: string,
    options?: GridFSUploadOptions<Metadata>
  ): Writable;

  openUploadStreamWithId<Id = unknown, Metadata = unknown>(
    id: Id,
    filename: string,
    options?: GridFSUploadOptions<Metadata>
  ): Writable;

  openDownloadStream<Id = unknown>(id: Id): Readable;

  openDownloadStreamByName(
    filename: string,
    options?: GridFSDownloadByNameOptions
  ): Readable;

  delete<Id = unknown>(id: Id): Promise<void>;

  rename<Id = unknown>(id: Id, newName: string): Promise<void>;

  find<Metadata = unknown, Id = unknown>(
    filter?: Record<string, unknown>,
    options?: Record<string, unknown>
  ): FindCursorLike<GridFSFileDocument<Metadata, Id>>;

  drop(): Promise<void>;
}
```

#### **7.1 Why `filesCollection` and `chunksCollection` are typed as `unknown`**

They are visible instance properties, but they are lower-level collection handles. A declaration can type them more strongly if your project imports the actual RawMongo `Collection` type.

Conservative declaration:

```ts picker
readonly filesCollection: unknown;
readonly chunksCollection: unknown;
```

Project-specific declaration:

```ts picker
readonly filesCollection: Collection<GridFSFileDocument>;
readonly chunksCollection: Collection<GridFSChunkDocument>;
```

> **⚠️ Needs project-specific verification**
> Use concrete collection generics only if your RawMongo type system defines them. The JavaScript source itself does not.

---

### **8. Safer Application-Level Types**

The raw bucket accepts broad values. Your app usually should not.

#### **8.1 Branded positive integer**

```ts picker
type PositiveInteger = number & { readonly __brand: "PositiveInteger" };

function asPositiveInteger(value: number): PositiveInteger {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("Expected a positive integer");
  }

  return value as PositiveInteger;
}
```

#### **8.2 Branded file id**

```ts picker
type GridFSFileId = ObjectId & { readonly __brand: "GridFSFileId" };

function asGridFSFileId(id: ObjectId): GridFSFileId {
  return id as GridFSFileId;
}
```

#### **8.3 Strict metadata type**

```ts picker
interface UploadMetadata {
  ownerId: string;
  contentType: string;
  purpose: "avatar" | "document" | "archive";
}
```

#### **8.4 Strict wrapper interface**

```ts picker
interface StrictFileStore {
  upload(
    filename: string,
    bytes: Buffer,
    metadata: UploadMetadata
  ): Promise<GridFSFileId>;

  openDownload(id: GridFSFileId): Readable;

  delete(id: GridFSFileId): Promise<void>;
}
```

> **Tip**
> Keep `GridFSBucket` flexible underneath, but expose stricter types at your application boundary.

---

### **9. Runtime Guards That Match the Type Contract**

TypeScript declarations do not change JavaScript runtime behavior. Use guards for the values the bucket does not validate.

#### **9.1 Constructor guard**

```js
export function validateGridFSBucketOptions(options = {}) {
  if (options.bucketName != null && typeof options.bucketName !== "string") {
    throw new Error("bucketName must be a string");
  }

  if (options.bucketName === "") {
    throw new Error("bucketName must not be empty");
  }

  if (options.chunkSize != null) {
    if (!Number.isInteger(options.chunkSize) || options.chunkSize <= 0) {
      throw new Error("chunkSize must be a positive integer");
    }
  }
}
```

#### **9.2 Upload guard**

```js
export function validateUploadInput(id, filename, options = {}) {
  if (id == null) {
    throw new Error("file id must not be null or undefined");
  }

  if (typeof filename !== "string" || filename.length === 0) {
    throw new Error("filename must be a non-empty string");
  }

  if (
    options.metadata != null &&
    (typeof options.metadata !== "object" || Array.isArray(options.metadata))
  ) {
    throw new Error("metadata must be an object or null");
  }
}
```

#### **9.3 Download-by-name guard**

```js
export function validateDownloadByNameInput(filename, options = {}) {
  if (typeof filename !== "string" || filename.length === 0) {
    throw new Error("filename must be a non-empty string");
  }

  if (options.revision != null && !Number.isInteger(options.revision)) {
    throw new Error("revision must be an integer");
  }
}
```

#### **9.4 Why these guards are stricter than the bucket**

They enforce the contract most production applications actually want:

* real string bucket names
* positive integer chunk sizes
* non-null file ids
* string filenames
* object metadata
* integer revisions

The bucket does not enforce these rules by itself.

---

### **10. Type-Driven Wrapper Example**

This example shows how to expose a stricter interface while still using the raw bucket correctly.

```ts picker
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Readable as NodeReadable } from "node:stream";
import { GridFSBucket, ObjectId } from "#rawmongo";

interface UploadMetadata {
  ownerId: string;
  contentType: string;
}

interface StoredFile {
  id: ObjectId;
  filename: string;
  length: number;
  uploadDate: Date;
  metadata: UploadMetadata | null;
}

export class TypedFileStore {
  private readonly bucket: GridFSBucket;

  constructor(db: unknown) {
    this.bucket = new GridFSBucket(db, {
      bucketName: "uploads",
      chunkSize: 255 * 1024
    });
  }

  async uploadBuffer(
    filename: string,
    buffer: Buffer,
    metadata: UploadMetadata
  ): Promise<ObjectId> {
    if (typeof filename !== "string" || filename.length === 0) {
      throw new Error("filename must be a non-empty string");
    }

    const id = new ObjectId();

    await pipeline(
      NodeReadable.from([buffer]),
      this.bucket.openUploadStreamWithId(id, filename, { metadata })
    );

    return id;
  }

  openDownload(id: ObjectId): Readable {
    return this.bucket.openDownloadStream(id);
  }

  async listByOwner(ownerId: string): Promise<StoredFile[]> {
    const docs = await this.bucket
      .find({ "metadata.ownerId": ownerId })
      .sort({ uploadDate: -1 })
      .project({
        _id: 1,
        filename: 1,
        length: 1,
        uploadDate: 1,
        metadata: 1
      })
      .toArray();

    return docs as StoredFile[];
  }
}
```

> **Note**
> The cast in `listByOwner()` reflects a TypeScript limitation at the wrapper boundary. Runtime correctness still depends on the upload path storing metadata in the expected shape.

---

### **11. JSDoc Usage for JavaScript Consumers**

If you stay in JavaScript but want editor support, use JSDoc around your wrappers.

#### **11.1 JSDoc metadata type**

```js
/**
 * @typedef {Object} UploadMetadata
 * @property {string} ownerId
 * @property {string} contentType
 */
```

#### **11.2 JSDoc wrapper method**

```js
/**
 * Upload a Buffer to GridFSBucket with a caller-visible ObjectId.
 *
 * @param {GridFSBucket} bucket
 * @param {string} filename
 * @param {Buffer} buffer
 * @param {UploadMetadata} metadata
 * @returns {Promise<ObjectId>}
 */
export async function uploadBuffer(bucket, filename, buffer, metadata) {
  const id = new ObjectId();

  await pipeline(
    Readable.from([buffer]),
    bucket.openUploadStreamWithId(id, filename, { metadata })
  );

  return id;
}
```

#### **11.3 Why JSDoc is useful here**

The bucket source already includes JSDoc comments, but application wrappers can add stricter domain-level typing without changing RawMongo itself.

---

### **12. Static-Analysis Anti-Patterns**

#### **12.1 Anti-pattern matrix**

| Anti-pattern                                                    | Why it is unsafe                                                     | Better pattern                              |
| --------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| Typing `openUploadStream(...)` as returning a stream with `.id` | The source does not attach the generated id                          | Generate the id yourself                    |
| Typing `metadata` as always an object                           | Runtime stores any truthy value and collapses falsy values to `null` | Validate metadata before upload             |
| Typing `drop()` as a verified destructive success               | It swallows drop errors                                              | Type and document it as “attempted” cleanup |
| Typing `find(...)` as returning file bytes                      | It returns metadata cursor only                                      | Use download streams for bytes              |
| Typing `revision` as optional but not checking integer-ness     | Non-integers are not rejected by bucket code                         | Validate `revision` in your wrapper         |
| Typing `chunkSize` as any number                                | Negative and non-integer values are not rejected                     | Runtime guard positive integers             |

#### **12.2 Especially misleading type**

Avoid this:

```ts picker
interface UploadStream extends Writable {
  id: ObjectId;
}
```

The source does not support that.

Use this instead:

```ts picker
const id = new ObjectId();
const stream = bucket.openUploadStreamWithId(id, filename);
```

---

### **13. Recommended Type Policy for RawMongo Applications**

#### **13.1 Public application boundary**

Use strict types.

| Field       | Recommended type                                       |
| ----------- | ------------------------------------------------------ |
| bucket name | non-empty string                                       |
| chunk size  | positive integer                                       |
| file id     | `ObjectId` or a deliberate project-wide custom id type |
| filename    | non-empty string                                       |
| metadata    | object or `null`                                       |
| revision    | integer                                                |

#### **13.2 Raw bucket boundary**

Keep the source behavior visible.

| Bucket behavior               | Wrapper responsibility            |            |                                               |
| ----------------------------- | --------------------------------- | ---------- | --------------------------------------------- |
| accepts broad `id` values     | reject nullish or unsupported ids |            |                                               |
| accepts broad filename values | require string filenames          |            |                                               |
| stores broad truthy metadata  | require object metadata           |            |                                               |
| accepts broad revision values | require integer revisions         |            |                                               |
| uses `                        |                                   | ` defaults | guard constructor options before construction |

#### **13.3 Operational typing rule**

> **Type the wrapper strictly; document the raw bucket accurately.**

That gives application developers a safe interface without pretending the underlying JavaScript class enforces rules it does not.

---

### **14. Summary**

`GridFSBucket` has a clear implied type surface:

* constructor takes a `Db`-like object and optional `{ bucketName, chunkSize }`
* upload methods return `Writable`
* download methods return `Readable`
* `delete`, `rename`, and `drop` return `Promise<void>`
* `find(...)` returns a raw metadata cursor
* stored file documents contain `_id`, `length`, `chunkSize`, `uploadDate`, `filename`, and `metadata`
* stored chunk documents contain `files_id`, `n`, and BSON `Binary` data

The important static-analysis boundary is that these types are **descriptive**, not **enforced**. Production applications should usually add runtime guards and stricter wrapper types around the raw bucket.
