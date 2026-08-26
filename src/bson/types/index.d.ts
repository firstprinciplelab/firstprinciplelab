export type Document = Record<string, unknown>;
export type BsonProfileName = 'compat' | 'strict' | 'production' | 'rawmongo' | 'web' | string;
export type AccessorPolicy = 'invoke' | 'skip' | 'reject';
export type ToBsonPolicy = 'invoke' | 'reject' | 'allowlist';
export type DuplicateKeyPolicy = 'last-wins' | 'first-wins' | 'reject';

export interface BsonLimits {
  enabled?: boolean;
  maxDocumentBytes?: number;
  maxMessageBytes?: number;
  maxDepth?: number;
  maxKeys?: number;
  maxArrayItems?: number;
  maxStringBytes?: number;
  maxBinaryBytes?: number;
  maxWorkUnits?: number;
}

export interface SerializeOptions {
  checkKeys?: boolean;
  serializeFunctions?: boolean;
  ignoreUndefined?: boolean;
  minInternalBufferSize?: number;
  index?: number;
  limits?: BsonLimits;
  accessorPolicy?: AccessorPolicy;
  toBSONPolicy?: ToBsonPolicy;
  toBSONAllowlist?: Iterable<Function | string>;
  security?: Partial<BsonSecurityOptions>;
  signal?: AbortSignal;
  forceWorker?: boolean;
  worker?: boolean;
  iterative?: boolean;
  hardened?: boolean;
  shapeCache?: boolean;
}

export interface DeserializeOptions {
  index?: number;
  allowObjectSmallerThanBufferSize?: boolean;
  promoteValues?: boolean;
  promoteLongs?: boolean;
  promoteBuffers?: boolean;
  useBigInt64?: boolean;
  bsonRegExp?: boolean;
  raw?: boolean;
  fieldsAsRaw?: Record<string, boolean>;
  validation?: { utf8?: boolean | Record<string, boolean> };
  limits?: BsonLimits;
  duplicateKeyPolicy?: DuplicateKeyPolicy;
  objectPrototype?: 'default' | 'null';
  canonicalArrays?: boolean;
  signal?: AbortSignal;
  forceWorker?: boolean;
  worker?: boolean;
  iterative?: boolean;
  hardened?: boolean;
}

export interface BsonSecurityOptions {
  accessorPolicy: AccessorPolicy;
  toBSONPolicy: ToBsonPolicy;
  duplicateKeyPolicy: DuplicateKeyPolicy;
  objectPrototype: 'default' | 'null';
  canonicalArrays: boolean;
  randomFallback: 'legacy' | 'error';
}

export interface BsonProfile {
  readonly name: string;
  readonly serialize: Readonly<SerializeOptions>;
  readonly deserialize: Readonly<DeserializeOptions>;
  readonly limits: Readonly<Required<BsonLimits>>;
  readonly security: Readonly<BsonSecurityOptions>;
  readonly memory: Readonly<{
    initialBytes: number;
    legacyMinimumBytes: number;
    maxLeaseBytes: number;
    maxRetainedBytes: number;
    maxBuffersPerBin: number;
    zeroOnRelease: boolean;
  }>;
  readonly workers: Readonly<{
    enabled: boolean;
    thresholdBytes: number;
    size: number;
    maxQueued: number;
    timeoutMs: number;
  }>;
  readonly observability: Readonly<{ enabled: boolean; sampleRate: number; slowMs: number; prefix?: string }>;
  readonly cache: Readonly<{ shapeEntries: number; shapeBytes: number; projectionEntries: number }>;
}

export class BSONValue {
  readonly _bsontype: string;
  toExtendedJSON(options?: unknown): unknown;
  toJSON(): unknown;
}

export class BSONError extends Error {
  static isBSONError(value: unknown): value is BSONError;
}
export class BSONVersionError extends BSONError {}
export class BSONRuntimeError extends BSONError {}
export class BSONOffsetError extends BSONError { readonly offset: number; }
export class BSONEnterpriseError extends BSONError {
  code: string;
  offset?: number;
  path?: string;
  expected?: unknown;
  actual?: unknown;
  profile?: string;
  retryable: boolean;
  toJSON(): Record<string, unknown>;
}
export class BSONConfigurationError extends BSONEnterpriseError {}
export class BSONLimitError extends BSONEnterpriseError {}
export class BSONDepthError extends BSONLimitError {}
export class BSONWorkBudgetError extends BSONLimitError {}
export class BSONDuplicateKeyError extends BSONEnterpriseError { key: string; }
export class BSONAccessorError extends BSONEnterpriseError { key: string; }
export class BSONOwnershipError extends BSONEnterpriseError {}
export class BSONMalformedDocumentError extends BSONOffsetError { code: string; }
export class BSONEncodingError extends BSONRuntimeError { code: string; }

export class Binary extends BSONValue {
  static readonly SUBTYPE_DEFAULT: number;
  static readonly SUBTYPE_FUNCTION: number;
  static readonly SUBTYPE_BYTE_ARRAY: number;
  static readonly SUBTYPE_UUID_OLD: number;
  static readonly SUBTYPE_UUID: number;
  static readonly SUBTYPE_MD5: number;
  static readonly SUBTYPE_ENCRYPTED: number;
  static readonly SUBTYPE_COLUMN: number;
  static readonly SUBTYPE_SENSITIVE: number;
  static readonly SUBTYPE_VECTOR: number;
  buffer: Uint8Array;
  sub_type: number;
  position: number;
  constructor(buffer?: Uint8Array | number, subType?: number);
  value(): Uint8Array;
  length(): number;
  put(byteValue: number | string | Uint8Array): void;
  write(sequence: Uint8Array | string, offset?: number): void;
  read(position: number, length: number): Uint8Array;
  toString(encoding?: string): string;
  toJSON(): string;
  toUUID(): UUID;
}

export class UUID extends Binary {
  static generate(): Uint8Array;
  static isValid(input: unknown): boolean;
  constructor(input?: string | Uint8Array | UUID);
  toHexString(includeDashes?: boolean): string;
  equals(other: unknown): boolean;
}

export class ObjectId extends BSONValue {
  static cacheHexString: boolean;
  static generate(time?: number): Uint8Array;
  static createFromTime(time: number): ObjectId;
  static createFromHexString(hexString: string): ObjectId;
  static isValid(input: unknown): boolean;
  constructor(inputId?: string | number | Uint8Array | ObjectId);
  id: Uint8Array;
  toHexString(): string;
  toString(encoding?: string): string;
  equals(otherId: unknown): boolean;
  getTimestamp(): Date;
}

export class Int32 extends BSONValue {
  value: number;
  constructor(value: number | string);
  valueOf(): number;
}
export class Double extends BSONValue {
  value: number;
  constructor(value: number);
  valueOf(): number;
}
export class Long extends BSONValue {
  low: number;
  high: number;
  unsigned: boolean;
  constructor(value?: number | bigint | string, highOrUnsigned?: number | boolean, unsigned?: boolean);
  static fromNumber(value: number, unsigned?: boolean): Long;
  static fromString(value: string, unsigned?: boolean, radix?: number): Long;
  static fromString(value: string, radix?: number): Long;
  static fromStringStrict(value: string, unsigned?: boolean, radix?: number): Long;
  static fromStringStrict(value: string, radix?: number): Long;
  static fromBigInt(value: bigint, unsigned?: boolean): Long;
  static fromBits(lowBits: number, highBits: number, unsigned?: boolean): Long;
  toNumber(): number;
  toBigInt(): bigint;
  toString(radix?: number): string;
  toSigned(): Long;
  toUnsigned(): Long;
  getLowBits(): number;
  getHighBits(): number;
}
export class Timestamp extends Long {
  static fromNumber(value: number): Timestamp;
  static fromBits(lowBits: number, highBits: number): Timestamp;
  constructor(low?: number | { i?: number | Int32; t?: number | Int32 }, high?: number);
}
export class Decimal128 extends BSONValue {
  bytes: Uint8Array;
  constructor(bytes: Uint8Array);
  static fromString(value: string): Decimal128;
  static fromStringWithRounding(value: string): Decimal128;
  toString(): string;
}
export class Code extends BSONValue { constructor(code: string | Function, scope?: Document | null); code: string | Function; scope?: Document | null; }
export class DBRef extends BSONValue { constructor(collection: string, oid: unknown, db?: string, fields?: Document); collection: string; oid: unknown; db?: string; fields: Document; }
export class BSONRegExp extends BSONValue { constructor(pattern: string, options?: string); pattern: string; options: string; }
export class BSONSymbol extends BSONValue { constructor(value: string); value: string; }
export class MinKey extends BSONValue {}
export class MaxKey extends BSONValue {}

export interface BufferLease {
  readonly buffer: Uint8Array | null;
  readonly byteLength: number;
  readonly released: boolean;
  release(): boolean;
}

export class ByteArena {
  constructor(options?: {
    minBytes?: number;
    initialBytes?: number;
    maxLeaseBytes?: number;
    maxRetainedBytes?: number;
    maxBuffersPerBin?: number;
    zeroOnRelease?: boolean;
  });
  setMinimumBytes(bytes: number): this;
  acquire(requestedBytes?: number): BufferLease;
  grow(lease: BufferLease, requiredBytes: number, usedBytes?: number): BufferLease;
  clear(): void;
  close(): void;
  snapshot(): Readonly<Record<string, unknown>>;
}

export interface SerializedLease {
  readonly bytes: Uint8Array;
  readonly buffer: Uint8Array;
  readonly byteLength: number;
  readonly capacity: number;
  readonly released: boolean;
  toOwnedBuffer(): Uint8Array;
  release(): boolean;
}

export class BsonBufferLease implements SerializedLease {
  readonly bytes: Uint8Array;
  readonly buffer: Uint8Array;
  readonly byteLength: number;
  readonly capacity: number;
  readonly released: boolean;
  toOwnedBuffer(): Uint8Array;
  release(): boolean;
}

export interface DirectSerializeResult {
  readonly buffer: Uint8Array;
  readonly bytesWritten: number;
  readonly nextIndex: number;
  readonly lastIndex: number;
}

export class BsonMetrics {
  readonly enabled: boolean;
  constructor(options?: Record<string, unknown>);
  increment(name: string, amount?: number): void;
  begin(): number;
  observe(kind: string, startedAt: number): number;
  snapshot(extra?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  prometheus(extra?: Record<string, unknown>): string;
}
export class BsonHealth { constructor(runtime: BsonRuntime); check(): Readonly<Record<string, unknown>>; }

export class BsonElementView<T = unknown> {
  readonly name: string;
  readonly type: number;
  readonly valueOffset: number;
  readonly valueLength: number;
  raw(): Uint8Array;
  get(options?: DeserializeOptions & { validateUtf8?: boolean }): T;
  view(): BsonDocumentView | BsonArrayView;
}

export class BsonDocumentView<T extends Document = Document> implements Iterable<[string, BsonElementView]> {
  readonly runtime: BsonRuntime;
  readonly owned: boolean;
  readonly released: boolean;
  readonly byteLength: number;
  readonly size: number;
  constructor(runtime: BsonRuntime, input: Uint8Array | ArrayBuffer, options?: DeserializeOptions & { owned?: boolean; maxElements?: number });
  elements(): readonly [number, number, number, number, number][];
  index(): Map<string, readonly [number, number, number, number, number]>;
  has(name: keyof T | string): boolean;
  keys(): IterableIterator<string>;
  values(): IterableIterator<BsonElementView>;
  entries(): IterableIterator<[string, BsonElementView]>;
  element<K extends keyof T>(name: K): BsonElementView<T[K]> | null;
  get<K extends keyof T>(name: K, fallback?: T[K], options?: DeserializeOptions): T[K];
  getString(name: keyof T | string, fallback?: string): string | undefined;
  getInt32(name: keyof T | string, fallback?: number): number | undefined;
  getObjectId(name: keyof T | string, fallback?: ObjectId): ObjectId | undefined;
  raw(name: keyof T | string): Uint8Array | undefined;
  getView(name: keyof T | string): BsonDocumentView | BsonArrayView | null;
  select<K extends keyof T>(names: readonly K[], options?: DeserializeOptions & { nullPrototype?: boolean }): Pick<T, K>;
  project<K extends keyof T>(names: readonly K[], options?: DeserializeOptions & { nullPrototype?: boolean }): Pick<T, K>;
  toObject(options?: DeserializeOptions & { fresh?: boolean }): T;
  toJSON(): T;
  retain(): this;
  toOwnedBuffer(): Uint8Array;
  release(): boolean;
  [Symbol.iterator](): Iterator<[string, BsonElementView]>;
}

export class BsonArrayView<T = unknown> implements Iterable<T> {
  readonly runtime: BsonRuntime;
  readonly owned: boolean;
  readonly released: boolean;
  readonly byteLength: number;
  readonly size: number;
  readonly length: number;
  constructor(runtime: BsonRuntime, input: Uint8Array | ArrayBuffer, options?: DeserializeOptions & { owned?: boolean; maxElements?: number });
  elements(): readonly [number, number, number, number, number][];
  has(index: number | string): boolean;
  elementAt(index: number): BsonElementView<T> | null;
  at(index: number, fallback?: T, options?: DeserializeOptions): T;
  toArray(options?: DeserializeOptions): T[];
  keys(): IterableIterator<number>;
  values(options?: DeserializeOptions): IterableIterator<T>;
  entries(options?: DeserializeOptions): IterableIterator<[number, T]>;
  retain(): this;
  toOwnedBuffer(): Uint8Array;
  release(): boolean;
  toJSON(): T[];
  [Symbol.iterator](): Iterator<T>;
}


export class EncoderBuilder {
  readonly runtime: BsonRuntime;
  readonly options: Readonly<SerializeOptions>;
  with(options?: SerializeOptions): EncoderBuilder;
  checkKeys(value?: boolean): EncoderBuilder;
  functions(value?: boolean): EncoderBuilder;
  ignoreUndefined(value?: boolean): EncoderBuilder;
  minimumBuffer(bytes: number): EncoderBuilder;
  limits(limits: BsonLimits): EncoderBuilder;
  profile(profile: BsonProfileName | BsonProfile): EncoderBuilder;
  encode(document: Document): Uint8Array;
  lease(document: Document): SerializedLease;
  into(document: Document, target: Uint8Array, index?: number): DirectSerializeResult;
  sizeOf(document: Document): number;
  encodeAsync(document: Document, options?: SerializeOptions): Promise<Uint8Array>;
}

export class DecoderBuilder {
  readonly runtime: BsonRuntime;
  readonly options: Readonly<DeserializeOptions>;
  with(options?: DeserializeOptions): DecoderBuilder;
  promoteValues(value?: boolean): DecoderBuilder;
  promoteLongs(value?: boolean): DecoderBuilder;
  promoteBuffers(value?: boolean): DecoderBuilder;
  bigInt64(value?: boolean): DecoderBuilder;
  bsonRegExp(value?: boolean): DecoderBuilder;
  raw(value?: boolean): DecoderBuilder;
  utf8(value?: boolean): DecoderBuilder;
  limits(limits: BsonLimits): DecoderBuilder;
  profile(profile: BsonProfileName | BsonProfile): DecoderBuilder;
  decode<T extends Document = Document>(bytes: Uint8Array | ArrayBuffer): T;
  view<T extends Document = Document>(bytes: Uint8Array | ArrayBuffer, options?: DeserializeOptions): BsonDocumentView<T>;
  decodeAsync<T extends Document = Document>(bytes: Uint8Array | ArrayBuffer, options?: DeserializeOptions): Promise<T>;
}

export class BsonRuntime {
  readonly profile: BsonProfile;
  readonly arena: ByteArena;
  readonly metrics: BsonMetrics;
  readonly health: BsonHealth;
  readonly closed: boolean;
  readonly frozen: boolean;
  constructor(options?: BsonRuntimeOptions);
  serialize(document: Document, options?: SerializeOptions): Uint8Array;
  encode(document: Document, options?: SerializeOptions): Uint8Array;
  serializeLeased(document: Document, options?: SerializeOptions): BsonBufferLease;
  encodeLeased(document: Document, options?: SerializeOptions): BsonBufferLease;
  serializeIntoBuffer(document: Document, target: Uint8Array, options?: SerializeOptions): DirectSerializeResult;
  encodeInto(document: Document, target: Uint8Array, options?: SerializeOptions): DirectSerializeResult;
  serializeWithBufferAndIndex(document: Document, target: Uint8Array, options?: SerializeOptions): number;
  calculateObjectSize(document: Document, options?: SerializeOptions): number;
  sizeOf(document: Document, options?: SerializeOptions): number;
  deserialize<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): T;
  decode<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): T;
  deserializeStream(data: Uint8Array | ArrayBuffer, startIndex: number, numberOfDocuments: number, documents: unknown[], docStartIndex: number, options?: DeserializeOptions): number;
  encoder(options?: SerializeOptions): EncoderBuilder;
  decoder(options?: DeserializeOptions): DecoderBuilder;
  view<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): BsonDocumentView<T>;
  inspect(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): Readonly<Record<string, unknown>>;
  withProfile(profile: BsonProfileName | BsonProfile, overrides?: Partial<BsonRuntimeOptions>): BsonRuntime;
  serializeAsync(document: Document, options?: SerializeOptions): Promise<Uint8Array>;
  deserializeAsync<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): Promise<T>;
  setInternalBufferSize(bytes: number): void;
  diagnostics(): Readonly<Record<string, unknown>>;
  freeze(): this;
  close(): Promise<void>;
}

export interface BsonRuntimeOptions extends Partial<BsonProfile> {
  profile?: BsonProfileName | BsonProfile;
  arena?: ByteArena;
  metrics?: BsonMetrics;
  workerPool?: unknown;
  toBSONAllowlist?: Iterable<Function | string>;
  dependencies?: Record<string, unknown>;
}

export class BsonDocumentFramer {
  readonly bufferedBytes: number;
  constructor(options?: { maxDocumentBytes?: number; maxBufferedBytes?: number; streamOptions?: Record<string, unknown> });
  feed(chunk: Uint8Array | ArrayBuffer): Uint8Array[];
  finish(): true;
  write(chunk: Uint8Array): boolean;
  end(chunk?: Uint8Array): this;
  on(event: string, listener: (...args: any[]) => void): this;
  pipe<U>(destination: U): U;
}

export class BsonEncodeStream {
  constructor(runtime: BsonRuntime, options?: SerializeOptions & { highWaterMark?: number });
  write(value: Document): boolean;
  end(value?: Document): this;
  on(event: string, listener: (...args: any[]) => void): this;
  pipe<T>(destination: T): T;
}
export class BsonDecodeStream {
  constructor(runtime: BsonRuntime, options?: DeserializeOptions & { highWaterMark?: number; maxDocumentBytes?: number });
  write(value: Uint8Array): boolean;
  end(value?: Uint8Array): this;
  on(event: string, listener: (...args: any[]) => void): this;
  pipe<T>(destination: T): T;
}

export class WireMessage {
  readonly requestId: number | null;
  readonly flags: number;
  readonly segments: readonly Uint8Array[];
  readonly byteLength: number;
  readonly released: boolean;
  toBuffer(options?: { release?: boolean }): Uint8Array;
  writeTo(socket: { write(chunk: Uint8Array, callback?: (error?: Error | null) => void): boolean; cork?(): void; uncork?(): void; destroyed?: boolean; writableEnded?: boolean; destroy?(error?: Error): void }, options?: { releaseOnFlush?: boolean; releaseOnError?: boolean }): boolean;
  writeToAsync(socket: { write(chunk: Uint8Array, callback?: (error?: Error | null) => void): boolean; cork?(): void; uncork?(): void; destroyed?: boolean; writableEnded?: boolean; once?(event: string, listener: (...args: any[]) => void): unknown; off?(event: string, listener: (...args: any[]) => void): unknown }, options?: { signal?: AbortSignal; release?: boolean }): Promise<boolean>;
  release(): boolean;
  dispose(): boolean;
}

export interface RawMongoLimits { maxBsonObjectSize: number; maxMessageSizeBytes: number; maxWriteBatchSize: number; }
export class RawMongoBsonCodec {
  readonly runtime: BsonRuntime;
  readonly limits: RawMongoLimits;
  constructor(runtime: BsonRuntime, options?: Partial<RawMongoLimits> & { profile?: Partial<BsonProfile> });
  nextRequestId(): number;
  negotiate(hello?: Partial<RawMongoLimits>): Readonly<RawMongoLimits>;
  encodeDocument(document: Document, options?: SerializeOptions): Uint8Array;
  encodeDocumentLeased(document: Document, options?: SerializeOptions): SerializedLease;
  encodeInto(document: Document, target: Uint8Array, options?: SerializeOptions): DirectSerializeResult;
  encodeDocuments(documents: readonly Document[], options?: SerializeOptions): Uint8Array[];
  planWriteBatches(command: Document, documents: readonly Document[], options?: RawMongoOpMsgOptions): readonly (readonly Document[])[];
  encodeOpMsgBatches(command: Document, documents: readonly Document[], options?: RawMongoOpMsgOptions): WireMessage[];
  encodeOpMsg(command: Document, options?: RawMongoOpMsgOptions): WireMessage;
  decodeDocument<T extends Document = Document>(bytes: Uint8Array, options?: DeserializeOptions): T;
  viewDocument<T extends Document = Document>(bytes: Uint8Array, options?: DeserializeOptions): BsonDocumentView<T>;
  decodeOpMsg(input: Uint8Array | ArrayBuffer, options?: { views?: boolean; verifyChecksum?: boolean; includeBytes?: boolean; bsonOptions?: DeserializeOptions }): Readonly<Record<string, unknown>>;
  close(): Promise<void>;
}
export interface RawMongoOpMsgOptions {
  requestId?: number;
  responseTo?: number;
  moreToCome?: boolean;
  exhaustAllowed?: boolean;
  checksumPresent?: boolean;
  identifier?: string;
  documents?: readonly Document[];
  bsonOptions?: SerializeOptions;
  leased?: boolean;
}

export interface EJSONApi {
  parse(text: string, options?: { relaxed?: boolean; legacy?: boolean; useBigInt64?: boolean }): unknown;
  stringify(value: unknown, replacer?: unknown, space?: number | string, options?: { relaxed?: boolean; legacy?: boolean }): string;
  serialize(value: unknown, options?: { relaxed?: boolean; legacy?: boolean }): unknown;
  deserialize(value: unknown, options?: { relaxed?: boolean; legacy?: boolean; useBigInt64?: boolean }): unknown;
}
export const EJSON: EJSONApi;

export const onDemand: Readonly<{
  parseToElements(input: Uint8Array, startOffset?: number, options?: { maxElements?: number }): readonly [number, number, number, number, number][];
  ByteUtils: unknown;
  NumberUtils: unknown;
}>;

export function serialize(document: Document, options?: SerializeOptions): Uint8Array;
export function encode(document: Document, options?: SerializeOptions): Uint8Array;
export function serializeLeased(document: Document, options?: SerializeOptions): BsonBufferLease;
export function encodeLeased(document: Document, options?: SerializeOptions): BsonBufferLease;
export function serializeAsync(document: Document, options?: SerializeOptions): Promise<Uint8Array>;
export function serializeWithBufferAndIndex(document: Document, target: Uint8Array, options?: SerializeOptions): number;
export function serializeIntoBuffer(document: Document, target: Uint8Array, options?: SerializeOptions): DirectSerializeResult;
export function encodeInto(document: Document, target: Uint8Array, options?: SerializeOptions): DirectSerializeResult;
export function serializeInto(target: Uint8Array, document: Document, checkKeys: boolean, startingIndex: number, depth: number, serializeFunctions: boolean, ignoreUndefined: boolean, path: Set<unknown> | null): number;
export function serializeDocument(target: Uint8Array, document: Document, checkKeys: boolean, startingIndex: number, depth: number, serializeFunctions: boolean, ignoreUndefined: boolean, path: Set<unknown> | null): { buffer: Uint8Array; index: number };
export function deserialize<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): T;
export function decode<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): T;
export function deserializeAsync<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): Promise<T>;
export function calculateObjectSize(document: Document, options?: SerializeOptions): number;
export function sizeOf(document: Document, options?: SerializeOptions): number;
export function setInternalBufferSize(size: number): void;
export function deserializeStream(data: Uint8Array | ArrayBuffer, startIndex: number, numberOfDocuments: number, documents: unknown[], docStartIndex: number, options?: DeserializeOptions): number;
export function createBSON(options?: BsonRuntimeOptions): BsonRuntime;
export function encoder(options?: SerializeOptions): EncoderBuilder;
export function decoder(options?: DeserializeOptions): DecoderBuilder;
export function view<T extends Document = Document>(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): BsonDocumentView<T>;
export function inspect(input: Uint8Array | ArrayBuffer, options?: DeserializeOptions): Readonly<Record<string, unknown>>;
export function createDocumentFramer(options?: ConstructorParameters<typeof BsonDocumentFramer>[0]): BsonDocumentFramer;
export function createEncodeStream(options?: SerializeOptions): BsonEncodeStream;
export function createDecodeStream(options?: DeserializeOptions): BsonDecodeStream;
export function encodeBsonSequence(source: AsyncIterable<Document> | Iterable<Document>, options?: SerializeOptions): AsyncGenerator<Uint8Array>;
export function encodeBsonSequence(runtime: BsonRuntime, source: AsyncIterable<Document> | Iterable<Document>, options?: SerializeOptions): AsyncGenerator<Uint8Array>;
export function decodeBsonSequence<T extends Document = Document>(source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, options?: DeserializeOptions): AsyncGenerator<T>;
export function decodeBsonSequence<T extends Document = Document>(runtime: BsonRuntime, source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, options?: DeserializeOptions): AsyncGenerator<T>;
export function createRawMongoCodec(options?: Partial<RawMongoLimits> & { profile?: Partial<BsonProfile> }): RawMongoBsonCodec;
export function resolveBsonProfile(profile?: BsonProfileName | BsonProfile, overrides?: Partial<BsonProfile>): BsonProfile;
export function validateBinaryVector(value: unknown): boolean;

export const BSON_PROFILES: Readonly<Record<string, BsonProfile>>;
export const defaultRuntime: BsonRuntime;
export const ByteUtils: any;
export const NumberUtils: any;
export const BSONType: Readonly<Record<string, number>>;
export const constants: Readonly<Record<string, number>>;

export interface BSONApi {
  serialize: typeof serialize;
  encode: typeof encode;
  serializeLeased: typeof serializeLeased;
  encodeLeased: typeof encodeLeased;
  deserialize: typeof deserialize;
  decode: typeof decode;
  calculateObjectSize: typeof calculateObjectSize;
  sizeOf: typeof sizeOf;
  createBSON: typeof createBSON;
  view: typeof view;
  inspect: typeof inspect;
  BsonDocumentView: typeof BsonDocumentView;
  BsonArrayView: typeof BsonArrayView;
  BsonElementView: typeof BsonElementView;
  ByteArena: typeof ByteArena;
  BsonBufferLease: typeof BsonBufferLease;
  ObjectId: typeof ObjectId;
  Long: typeof Long;
  EJSON: EJSONApi;
  [key: string]: unknown;
}

declare const BSON: BSONApi;
export default BSON;
