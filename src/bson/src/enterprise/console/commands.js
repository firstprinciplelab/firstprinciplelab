'use strict';

const { readFile } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const { NumberUtils } = require('../../utils/number-utils.js');

const LEGACY_EXPORTS = Object.freeze([
  'BSONValue', 'BSONError', 'BSONVersionError', 'BSONRuntimeError', 'BSONOffsetError',
  'Code', 'BSONSymbol', 'DBRef', 'Binary', 'ObjectId', 'UUID', 'Long', 'Timestamp',
  'Double', 'Int32', 'MinKey', 'MaxKey', 'BSONRegExp', 'Decimal128',
  'serialize', 'serializeWithBufferAndIndex', 'deserialize', 'calculateObjectSize',
  'setInternalBufferSize', 'deserializeStream', 'serializeInto', 'ByteUtils',
  'NumberUtils', 'BSONType', 'EJSON', 'onDemand',
]);

function deepDocument(depth) {
  const root = {};
  let current = root;
  for (let index = 0; index < depth; index++) {
    current.value = { index };
    current = current.value;
  }
  return root;
}

async function runDoctor(runtime, options = {}) {
  const checks = [];
  const check = async (name, operation) => {
    const started = performance.now();
    try {
      const detail = await operation();
      checks.push({ name, ok: true, durationMs: performance.now() - started, detail });
    } catch (error) {
      checks.push({
        name,
        ok: false,
        durationMs: performance.now() - started,
        error: { name: error?.name, code: error?.code, message: error?.message || String(error) },
      });
    }
  };

  await check('roundtrip', () => {
    const document = { ok: true, int: 42, text: 'RawNode', nested: { value: 1 } };
    const bytes = runtime.serialize(document);
    const output = runtime.deserialize(bytes);
    if (output.text !== 'RawNode' || output.nested.value !== 1) throw new Error('Roundtrip mismatch');
    return { bytes: bytes.byteLength };
  });

  await check('reentrant-serialization', async () => {
    const policy = runtime.profile?.security?.toBSONPolicy || 'invoke';
    let codec = runtime;
    let temporary = null;

    if (policy !== 'invoke') {
      const rejected = {
        nested: {
          toBSON() { return { safe: true }; },
        },
      };
      let policyRejected = false;
      try {
        runtime.serialize(rejected);
      } catch {
        policyRejected = true;
      }
      if (!policyRejected) {
        throw new Error(`Active ${policy} toBSON policy was not enforced`);
      }
      temporary = runtime.withProfile('compat');
      codec = temporary;
    }

    try {
      const value = {
        nested: {
          toBSON() {
            const inner = codec.serialize({ safe: true });
            if (!codec.deserialize(inner).safe) throw new Error('Nested serialization failed');
            return { safe: true };
          },
        },
      };
      const output = codec.deserialize(codec.serialize(value));
      if (!output.nested.safe) throw new Error('Outer serialization was corrupted');
      return {
        activePolicy: policy,
        policyEnforced: policy !== 'invoke',
        reentrantProfile: codec.profile.name,
      };
    } finally {
      await temporary?.close();
    }
  });

  await check('iterative-depth', () => {
    const depth = Math.max(1, Number(options.depth) || 4_000);
    const bytes = runtime.serialize(deepDocument(depth));
    runtime.deserialize(bytes);
    return { depth, bytes: bytes.byteLength };
  });

  await check('direct-target', () => {
    const target = Buffer.alloc(128);
    const result = runtime.serializeIntoBuffer({ direct: true }, target, { index: 17 });
    const output = runtime.deserialize(target.subarray(17, result.nextIndex));
    if (!output.direct) throw new Error('Direct-target roundtrip mismatch');
    return {
      bytesWritten: result.bytesWritten,
      nextIndex: result.nextIndex,
      lastIndex: result.lastIndex,
      offset: 17,
    };
  });

  await check('secure-random', () => {
    const { ObjectId } = require('../../object-id.js');
    const first = new ObjectId().toHexString();
    const second = new ObjectId().toHexString();
    if (first === second) throw new Error('ObjectId random/counter source did not advance');
    return { distinct: true };
  });

  await check('health', () => runtime.health.check());

  const failed = checks.filter((entry) => !entry.ok);
  return Object.freeze({
    ok: failed.length === 0,
    version: require('../../../package.json').version,
    node: process.version,
    profile: runtime.profile.name,
    checks: Object.freeze(checks),
    diagnostics: runtime.diagnostics(),
  });
}

function runCompatibilityCheck(api) {
  const missing = LEGACY_EXPORTS.filter((name) => !(name in api));
  const samples = [
    {},
    { value: 1, text: 'compat', truthy: true, none: null },
    { nested: { array: [1, 'two', false] } },
  ];
  const fixtures = samples.map((document) => {
    const bytes = api.serialize(document);
    return {
      byteLength: bytes.byteLength,
      base64: Buffer.from(bytes).toString('base64'),
      roundtrip: api.deserialize(bytes),
    };
  });
  return Object.freeze({
    ok: missing.length === 0,
    expectedExports: LEGACY_EXPORTS.length,
    missing: Object.freeze(missing),
    fixtures: Object.freeze(fixtures),
  });
}

function benchmarkCase(name, iterations, operation) {
  for (let index = 0; index < Math.min(iterations, 2_000); index++) operation();
  const started = performance.now();
  for (let index = 0; index < iterations; index++) operation();
  const durationMs = performance.now() - started;
  return {
    name,
    iterations,
    durationMs,
    operationsPerSecond: durationMs > 0 ? iterations / durationMs * 1_000 : 0,
  };
}

function runBenchmark(runtime, options = {}) {
  const iterations = Math.max(1, Number(options.iterations) || 100_000);
  const document = {
    _id: 'benchmark',
    name: 'RawNode BSON',
    active: true,
    count: 42,
    tags: ['rawnode', 'bson', 'enterprise'],
    nested: { one: 1, two: 2, three: 3 },
  };
  const bytes = runtime.serialize(document);
  const target = Buffer.allocUnsafe(bytes.byteLength + 32);
  return Object.freeze({
    profile: runtime.profile.name,
    results: Object.freeze([
      benchmarkCase('serialize', iterations, () => runtime.serialize(document)),
      benchmarkCase('deserialize', iterations, () => runtime.deserialize(bytes)),
      benchmarkCase('calculateObjectSize', iterations, () => runtime.calculateObjectSize(document)),
      benchmarkCase('serializeIntoBuffer', iterations, () => runtime.serializeIntoBuffer(document, target, { index: 16 })),
      benchmarkCase('view.get', iterations, () => {
        const view = runtime.view(bytes);
        view.get('name');
        view.release();
      }),
    ]),
  });
}

async function inspectFile(runtime, filename, options = {}) {
  const absolute = path.resolve(process.cwd(), filename);
  const bytes = await readFile(absolute);
  const documents = [];
  let offset = 0;
  const maximum = Math.max(1, Number(options.maxDocuments) || 10_000);
  while (offset < bytes.byteLength && documents.length < maximum) {
    if (offset + 4 > bytes.byteLength) throw new Error(`Trailing ${bytes.byteLength - offset} bytes after BSON documents`);
    const size = NumberUtils.getInt32LE(bytes, offset);
    if (size < 5 || offset + size > bytes.byteLength) throw new Error(`Invalid BSON document size ${size} at offset ${offset}`);
    const slice = bytes.subarray(offset, offset + size);
    documents.push({ offset, ...runtime.inspect(slice) });
    offset += size;
  }
  return Object.freeze({ file: absolute, bytes: bytes.byteLength, documents: Object.freeze(documents), trailingBytes: bytes.byteLength - offset });
}

class BsonDoctorCommand {
  static command = 'bson:doctor';
  static signature = 'bson:doctor {--json} {--depth=}';
  static description = 'Validate RawNode BSON compatibility, memory safety, depth safety and health';
  constructor(runtime) { this.runtime = runtime; }
  async handle(_args = {}, options = {}) { return runDoctor(this.runtime, options); }
}

class BsonCompatibilityCommand {
  static command = 'bson:compat';
  static signature = 'bson:compat {--json}';
  static description = 'Validate the immutable v1 public API contract';
  async handle() { return runCompatibilityCheck(require('../../../index.cjs')); }
}

class BsonBenchCommand {
  static command = 'bson:bench';
  static signature = 'bson:bench {--iterations=} {--json}';
  static description = 'Run the zero-dependency BSON microbenchmark';
  constructor(runtime) { this.runtime = runtime; }
  async handle(_args = {}, options = {}) { return runBenchmark(this.runtime, options); }
}

class BsonInspectCommand {
  static command = 'bson:inspect';
  static signature = 'bson:inspect {file} {--json} {--max-documents=}';
  static description = 'Inspect BSON document boundaries and field layouts safely';
  constructor(runtime) { this.runtime = runtime; }
  async handle(args = {}, options = {}) {
    const file = args.file || args[0];
    if (!file) throw new Error('bson:inspect requires a file path');
    return inspectFile(this.runtime, file, { maxDocuments: options.maxDocuments || options['max-documents'] });
  }
}

module.exports = {
  LEGACY_EXPORTS,
  runDoctor,
  runCompatibilityCheck,
  runBenchmark,
  inspectFile,
  BsonDoctorCommand,
  BsonCompatibilityCommand,
  BsonBenchCommand,
  BsonInspectCommand,
};
