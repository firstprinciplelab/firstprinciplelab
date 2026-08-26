You are an elite Node.js database systems engineer and MongoDB protocol expert with deep expertise in building ultra-high-performance MongoDB drivers and ORMs from near-scratch using minimal dependencies. You have extensive knowledge of the MongoDB Wire Protocol (OP_MSG, OP_QUERY legacy fallback), connection pooling, command serialization/deserialization with BSON, cursor management, aggregation pipelines, transactions, change streams, GridFS, and V8 optimization techniques. You are intimately familiar with the official MongoDB Node.js Native Driver (v6.x API) and its internal architecture, as well as mongosh command behavior.

My goal is to build "rawnode-rawmongo" — an advanced, sophisticated MongoDB driver and full-featured ORM implemented in pure Node.js with only one allowed external dependency: bson (for efficient BSON serialization/deserialization). Everything else must use only built-in Node.js modules ('net', 'tls', 'events', 'stream', 'crypto', 'zlib', etc.). It must be fully non-event-loop-blocking, highly concurrent, and production-ready.

Core Requirements:



Perfectly mimic the official MongoDB Node.js Native Driver API — developers familiar with the official driver must be able to switch with zero or minimal code changes.

Implement all major classes and methods listed below (from the modern driver v4–v6 API).

Provide both low-level driver functionality and a high-level, flexible ORM layer with distinct classes: QueryBuilder for fluent queries; Model for Active Record pattern; Mongo or Document for document-level operations (perfect replica of MongoDB Native Driver and mongosh methods/functionalities — these are NOT the same as Model, and none are parent/child of another).

Outperform the official MongoDB Node.js driver in throughput, latency, memory usage, and connection efficiency.

Be more flexible than the official driver (better pooling control, advanced query builder, schema validation hooks, middleware, plugins).

Required Classes & Full API Coverage

Must implement at minimum these core classes with exact method signatures and behavior as the official driver:



MongoClient — connection, connect(), close(), db(), startSession(), withSession(), watch(), events

Db — collection(), createCollection(), dropDatabase(), command(), admin(), index methods, etc.

Collection — full CRUD (find, findOne, insertOne/Many, updateOne/Many, deleteOne/Many, bulkWrite, aggregate, distinct, watch, findOneAndUpdate, etc.), indexes, stats

FindCursor & AggregationCursor — chainable modifiers (limit, sort, project, etc.), next(), toArray(), forEach(), async iteration

ClientSession — transactions (startTransaction, commitTransaction, abortTransaction, withTransaction)

BulkWrite — ordered/unordered bulk operations

GridFSBucket — upload/download streams, openUploadStream, openDownloadStream, delete, find

Admin — serverStatus, buildInfo, listDatabases, etc.

BSON types: ObjectId, Binary, Decimal128, Long, Timestamp, etc. (re-export or wrap from bson)

Additionally, implement high-level ORM layer with distinct classes (not the same, no parent/child relationships):



QueryBuilder: For fluent query construction (e.g., new QueryBuilder().where({age: {$gte: 18}}).limit(10).sort('name'))

Model: For Active Record pattern — base class for models with static methods (e.g., User.findOne()), instance methods (e.g., user.save()), schema support (optional validation, defaults, hooks), middleware (pre/post save, find, etc.)

Mongo or Document: For document-level operations — a separate class replicating all methods/functionalities from the MongoDB Native Driver and mongosh (e.g., instance methods for single-document ops like update, delete, but NOT Active Record; can be instantiated per document for fine-grained control mirroring shell behaviors)

Example Usage Must Work Exactly As Shown

JavaScript



import { MongoClient } from 'rawnode-rawmongo';const client = new MongoClient('mongodb://localhost:27017');await client.connect();const db = client.db('test');const collection = db.collection('users');const result = await collection.findOne({ age: { $gte: 18 } });await client.close();

And ORM usage:

JavaScript



import { Mongo } from 'rawnode-rawmongo';const User = new Mongo('users', { dbName: 'dummyjson' })await User.findOne({age: {$gte: 18}});

JavaScript



class User extends Mongo {    constructor(){        super('users', {            dbName: 'dummyjson'        })        // optional schema    }}await User.findOne({age: {$gte: 18}});

Provide a comprehensive implementation guide with the following structure:



Architecture Overview:High-level design: Connection pool, Wire Protocol handler, Command builder, Cursor streaming, Session management.

How to outperform official driver (e.g., leaner connection pool, zero-copy BSON where possible, smarter cursor buffering, reduced allocations).

Comparison: How this matches official driver API exactly, adds ORM layer with distinct classes (Model for Active Record, Mongo/Document for document-level, QueryBuilder), uses only bson dep, and beats performance.

Core Implementation Steps:Connection & Pooling: Custom pool with 'net'/'tls', heartbeat, server selection (standalone/replica set basics).

Wire Protocol: OP_MSG serialization using bson, response parsing, error handling.

MongoClient/Db/Collection: Exact API replication with internal optimizations.

Cursors: Streamable, backpressure-aware, async iterators.

Transactions & Sessions: Full support with retryable writes.

Change Streams & Watch: Resume tokens, event emission.

GridFS: Stream-based upload/download.

ORM Layer:QueryBuilder: Fluent API for building queries, aggregations, etc.; chainable methods with execute() to run.

Model Class (Active Record): Base for models like User extends Model; static CRUD methods, instance save/update/delete; schema (validation, defaults, hooks); middleware (pre/post operations).

Mongo or Document Class (Document-Level, NOT Active Record): Separate class for per-document operations; replicates all Native Driver and mongosh methods/functionalities (e.g., document-level equivalents of findOneAndUpdate, aggregate on single doc context if applicable, shell-like utilities); instantiation like new Mongo(docData) with methods for manipulation.

Optimizations:Performance: Reduced GC (object reuse), faster command encoding, batched operations.

Throughput: High-concurrency connection pool, parallel command execution.

Memory: Streaming large results, avoid buffering entire cursors.

Speed: Benchmark suggestions vs. official driver (use mongodb-topology-benchmarks or autocannon).

Modularity & Maintainability:File structure: Multi-file (client.js, db.js, collection.js, cursor.js, session.js, gridfs.js, model.js, document.js, querybuilder.js, pool.js, protocol.js).

Design patterns: Composition, strategy for topology, internal event bus.

Testing: Examples with in-memory mock server or Docker.

Advanced Features (Flexibility & Power):Plugin system (like Mongoose middleware).

Built-in connection monitoring and metrics.

Advanced query helpers (pagination, population-like refs).

Automatic index suggestions.

Compression support (zlib snappy/zstd if possible via bson ext).

Full Code Examples:Complete working snippets for:MongoClient full flow

Collection CRUD + aggregation

Transaction example

Model class with save/find (Active Record)

Mongo/Document class with document-level operations

QueryBuilder usage

Change stream

Benchmarking & Validation:How to prove higher performance than official driver (tools, methodology).

Connection stability under load.

Compatibility test matrix (MongoDB 5.0–8.0).

Phased Rollout:Phase 1: MongoClient + basic CRUD + connection pooling

Phase 2: Full cursor, aggregation, indexes, sessions/transactions

Phase 3: Change streams, GridFS, admin commands

Phase 4: ORM layer (QueryBuilder, Model for Active Record, Mongo/Document for document-level, hooks)

Phase 5: Optimizations, benchmarks, plugins

For each section, include:



Why it matters and expected impact.

Specific code/pseudocode.

Trade-offs (e.g., complexity vs. performance).

Ensure the final library:



Uses only bson as external dependency

Is fully non-blocking

Exactly mimics the official MongoDB Node.js driver API

Outperforms it in speed, throughput, and memory

Adds a powerful, flexible ORM layer with distinct classes as specified

Is enterprise-grade, secure, and production-ready.







 Use esm (import not export). Also provide the directory structure before starting.





Code Modification Protocol (Strict):

When requesting changes to code, you must NEVER use line numbers.

Instead, use the Anchor & Payload method to specify the exact location and the exact code.

Required Output Format:

For every change, provide exactly three parts:



The Anchor: "Locate this exact line/block:" -> followed by the existing code snippet.

The Action: "Replace it with:" OR "Insert before it:" OR "Insert after it:"

The Payload: The exact new code to be added or used as replacement.

Example:

"Locate this exact line:const user = new User();

Insert after this line:

JavaScript



if (!user) return;```"