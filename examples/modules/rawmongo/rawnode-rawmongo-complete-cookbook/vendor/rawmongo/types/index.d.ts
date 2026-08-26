export type AnyDocument = Record<string, any>;
export type Filter<TSchema extends AnyDocument = AnyDocument> = Partial<TSchema> & AnyDocument;
export type Sort = Record<string, 1 | -1 | 'asc' | 'desc' | 'ascending' | 'descending' | AnyDocument>;
export type Projection = Record<string, 0 | 1 | boolean | AnyDocument>;
export type ModelClass<TInstance extends Model<any> = Model<any>> = (new (...args: any[]) => TInstance) & Record<string, any>;

export interface RawMongoOperationOptions {
  session?: ClientSession | null;
  signal?: AbortSignal;
  timeoutMS?: number;
  deadlineAt?: number;
  readPreference?: string | AnyDocument;
  readConcern?: string | AnyDocument;
  writeConcern?: string | AnyDocument;
  retry?: boolean;
  retries?: number;
  requestId?: string;
  correlationId?: string;
  operationId?: string;
  traceId?: string;
  spanId?: string;
  tenantId?: string | number;
  postCommitPolicy?: 'isolate' | 'collect' | 'propagate';
  cacheFailurePolicy?: 'isolate' | 'collect' | 'propagate';
  codecFailurePolicy?: 'isolate' | 'collect' | 'propagate';
  destructiveIntent?: DestructiveIntent | DestructiveIntentOptions;
  intent?: DestructiveIntent | DestructiveIntentOptions;
}

export interface RawMongoClientOptions extends RawMongoOperationOptions {
  profile?: 'compat' | 'enterprise' | 'production' | 'strict';
  minPoolSize?: number;
  maxPoolSize?: number;
  maxConnecting?: number;
  waitQueueTimeoutMS?: number;
  maxWaitQueueSize?: number;
  maxIdleTimeMS?: number;
  serverSelectionTimeoutMS?: number;
  connectTimeoutMS?: number;
  socketTimeoutMS?: number;
  retryReads?: boolean;
  retryWrites?: boolean;
  retryBaseDelayMS?: number;
  retryMaxDelayMS?: number;
  verifyChecksum?: boolean;
  requireChecksum?: boolean;
  strictFlags?: boolean;
  segmentedWire?: boolean;
  segmentedThresholdBytes?: number;
  clientMemoryLimitBytes?: number;
  poolMemoryLimitBytes?: number;
  maxInFlightPerConnection?: number;
  tracingEnabled?: boolean;
  flightRecorderEnabled?: boolean;
  destructiveIntentPolicy?: 'allow' | 'warn' | 'audit' | 'require';
  globalModelBinding?: boolean;
  [key: string]: any;
}

export interface InsertOneResult<TSchema extends AnyDocument = AnyDocument> {
  acknowledged: boolean;
  insertedId: TSchema extends { _id: infer TId } ? TId : any;
}
export interface InsertManyResult<TSchema extends AnyDocument = AnyDocument> {
  acknowledged: boolean;
  insertedCount: number;
  insertedIds: Record<number, TSchema extends { _id: infer TId } ? TId : any>;
}
export interface UpdateResult {
  acknowledged: boolean;
  matchedCount: number;
  modifiedCount: number;
  upsertedCount?: number;
  upsertedId?: any;
}
export interface DeleteResult { acknowledged: boolean; deletedCount: number; }

export class MongoClient {
  constructor(uri: string, options?: RawMongoClientOptions);
  readonly url: string;
  readonly options: RawMongoClientOptions;
  readonly state: 'idle' | 'connecting' | 'ready' | 'draining' | 'closed' | 'failed';
  readonly connected: boolean;
  readonly topology: any;
  readonly resourceBudgets: RawMongoResourceBudgets;
  readonly commandDescriptors: CommandDescriptorRegistry;
  readonly tracer: RawMongoTracer;
  readonly flightRecorder: RawMongoFlightRecorder;
  connect(options?: RawMongoOperationOptions): Promise<this>;
  close(options?: { timeoutMS?: number; force?: boolean }): Promise<any>;
  db(name?: string, options?: AnyDocument): Db;
  startSession(options?: AnyDocument): ClientSession;
  withSession<T>(callback: (session: ClientSession) => Promise<T> | T, options?: AnyDocument): Promise<T>;
  watch<TSchema extends AnyDocument = AnyDocument>(pipeline?: AnyDocument[], options?: AnyDocument): ChangeStream<TSchema>;
  model<TModel extends ModelClass>(ModelClass: TModel, options?: { connection?: string; database?: string; manager?: RawMongoManager }): TModel;
  createManager(name?: string, options?: AnyDocument): RawMongoManager;
  registerCommandDescriptor(name: string, descriptor: CommandDescriptor | CommandDescriptorInput, options?: { replace?: boolean }): this;
  health(options?: AnyDocument): Promise<any>;
  diagnostics(): any;
  metrics(): any;
  exportPrometheus(): string;
  startup(): any;
  flight(options?: AnyDocument): any;
  traces(): any;
  on(event: string, listener: (...args: any[]) => void): this;
  once(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
  [Symbol.asyncDispose](): Promise<void>;
}

export class Db {
  readonly client: MongoClient;
  readonly databaseName: string;
  collection<TSchema extends AnyDocument = AnyDocument>(name: string, options?: AnyDocument): Collection<TSchema>;
  command<TResult extends AnyDocument = AnyDocument>(command: AnyDocument, options?: RawMongoOperationOptions): Promise<TResult>;
  createCollection(name: string, options?: AnyDocument): Promise<Collection>;
  dropCollection(name: string, options?: RawMongoOperationOptions & { intent?: DestructiveIntent | DestructiveIntentOptions }): Promise<boolean>;
  listCollections(filter?: AnyDocument, options?: AnyDocument): AbstractCursor<AnyDocument>;
  aggregate<T = AnyDocument>(pipeline?: AnyDocument[], options?: AnyDocument): AggregationCursor<T>;
  watch<T = AnyDocument>(pipeline?: AnyDocument[], options?: AnyDocument): ChangeStream<T>;
  admin(): Admin;
}

export class Collection<TSchema extends AnyDocument = AnyDocument> {
  readonly db: Db;
  readonly dbName: string;
  readonly collectionName: string;
  readonly namespace: string;
  find<TProjection = TSchema>(filter?: Filter<TSchema>, options?: AnyDocument): FindCursor<TProjection>;
  findOne<TProjection = TSchema>(filter?: Filter<TSchema>, options?: AnyDocument): Promise<TProjection | null>;
  insertOne(document: TSchema, options?: RawMongoOperationOptions): Promise<InsertOneResult<TSchema>>;
  insertMany(documents: TSchema[], options?: RawMongoOperationOptions): Promise<InsertManyResult<TSchema>>;
  updateOne(filter: Filter<TSchema>, update: AnyDocument | AnyDocument[], options?: RawMongoOperationOptions & AnyDocument): Promise<UpdateResult>;
  updateMany(filter: Filter<TSchema>, update: AnyDocument | AnyDocument[], options?: RawMongoOperationOptions & AnyDocument): Promise<UpdateResult>;
  replaceOne(filter: Filter<TSchema>, replacement: TSchema, options?: RawMongoOperationOptions & AnyDocument): Promise<UpdateResult>;
  deleteOne(filter: Filter<TSchema>, options?: RawMongoOperationOptions): Promise<DeleteResult>;
  deleteMany(filter: Filter<TSchema>, options?: RawMongoOperationOptions & { intent?: DestructiveIntent | DestructiveIntentOptions }): Promise<DeleteResult>;
  aggregate<T = AnyDocument>(pipeline?: AnyDocument[], options?: AnyDocument): AggregationCursor<T>;
  countDocuments(filter?: Filter<TSchema>, options?: AnyDocument): Promise<number>;
  distinct<TKey extends keyof TSchema>(field: TKey | string, filter?: Filter<TSchema>, options?: AnyDocument): Promise<Array<TSchema[TKey]>>;
  bulkWrite(operations: AnyDocument[], options?: AnyDocument): Promise<any>;
  watch<T = AnyDocument>(pipeline?: AnyDocument[], options?: AnyDocument): ChangeStream<T>;
  write(filter?: Filter<TSchema>, options?: AnyDocument): WritePlan<TSchema>;
  mutate(filter?: Filter<TSchema>, options?: AnyDocument): WritePlan<TSchema>;
}

export class Admin {
  constructor(db: Db);
  command<TResult extends AnyDocument = AnyDocument>(command: AnyDocument, options?: RawMongoOperationOptions): Promise<TResult>;
  ping(options?: RawMongoOperationOptions): Promise<any>;
  serverStatus(options?: RawMongoOperationOptions): Promise<any>;
}

export class AbstractCursor<T = AnyDocument> implements AsyncIterable<T> {
  readonly closed: boolean;
  readonly state: string;
  isClosed(): boolean;
  next(): Promise<T | null>;
  tryNext(): Promise<T | null>;
  hasNext(): Promise<boolean>;
  toArray(): Promise<T[]>;
  forEach(callback: (value: T) => void | Promise<void>): Promise<void>;
  toArraySafe(options?: { maxDocuments?: number; maxBytes?: number }): Promise<T[]>;
  batch(size?: number): AsyncIterable<T[]>;
  close(options?: AnyDocument): Promise<this>;
  stream(options?: AnyDocument): any;
  snapshot(): any;
  [Symbol.asyncIterator](): AsyncIterator<T>;
  [Symbol.asyncDispose](): Promise<void>;
}
export class FindCursor<T = AnyDocument> extends AbstractCursor<T> {
  sort(value: Sort): this;
  project<TProjection = AnyDocument>(value: Projection): FindCursor<TProjection>;
  skip(value: number): this;
  limit(value: number): this;
  batchSize(value: number): this;
}
export class AggregationCursor<T = AnyDocument> extends AbstractCursor<T> {}
export class ChangeStream<T = AnyDocument> extends AbstractCursor<T> { readonly resumeToken: any; }

export class ClientSession {
  readonly transactionState: string;
  readonly inTransaction: boolean;
  readonly hasEnded: boolean;
  startTransaction(options?: AnyDocument): this;
  commitTransaction(options?: AnyDocument): Promise<any>;
  abortTransaction(options?: AnyDocument): Promise<any>;
  withTransaction<T>(callback: (session: this) => Promise<T>, options?: AnyDocument): Promise<T>;
  afterCommit(callback: (result?: any, session?: this) => void | Promise<void>, options?: { name?: string; policy?: 'isolate' | 'collect' | 'propagate' }): this;
  afterRollback(callback: (result?: any, session?: this) => void | Promise<void>, options?: { name?: string; policy?: 'isolate' | 'collect' | 'propagate' }): this;
  endSession(options?: AnyDocument): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}
export const TRANSACTION_STATES: Readonly<Record<string, string>>;

export class Model<TAttributes extends AnyDocument = AnyDocument> {
  constructor(data?: Partial<TAttributes>, options?: AnyDocument);
  static collectionName: string;
  static database: string | null;
  static connection: string | null;
  static timestamps: boolean;
  static softDeletes: boolean;
  static versionKey: string | null;
  static tenantKey: string | null;
  static fieldProtection: AnyDocument | null;
  static setClient(client: MongoClient): void;
  static setManager(manager: RawMongoManager): typeof Model;
  static setFieldProtector(protector: FieldProtector | null): typeof Model;
  static describe(options?: AnyDocument): ModelDefinition;
  static invalidateDefinition(): typeof Model;
  static query<TModel extends Model = Model>(): QueryBuilder<TModel>;
  static where<TModel extends Model = Model>(field: string | AnyDocument, operator?: any, value?: any): QueryBuilder<TModel>;
  static find<TModel extends Model = Model>(id: any, options?: AnyDocument): Promise<TModel | null>;
  static findOne<TModel extends Model = Model>(filter?: AnyDocument, options?: AnyDocument): Promise<TModel | null>;
  static create<TModel extends Model = Model>(data: AnyDocument, options?: AnyDocument): Promise<TModel>;
  static onDatabase(name: string): typeof Model;
  static onConnection(name: string, options?: AnyDocument): typeof Model;
  static write(filter?: AnyDocument, options?: AnyDocument): WritePlan;
  static mutate(filter?: AnyDocument, options?: AnyDocument): WritePlan;
  readonly exists: boolean;
  get<TKey extends keyof TAttributes>(path: TKey | string): TAttributes[TKey];
  set<TKey extends keyof TAttributes>(path: TKey | string, value: TAttributes[TKey], options?: AnyDocument): this;
  fill(values: Partial<TAttributes>): this;
  toObject(options?: AnyDocument): TAttributes;
  toJSON(options?: AnyDocument): AnyDocument;
  save(options?: RawMongoOperationOptions): Promise<this>;
  delete(options?: RawMongoOperationOptions): Promise<this | boolean>;
  forceDelete(options?: RawMongoOperationOptions): Promise<boolean>;
  restore(options?: RawMongoOperationOptions): Promise<this>;
  refresh(options?: RawMongoOperationOptions): Promise<this>;
  isDirty(path?: keyof TAttributes | string): boolean;
}

export interface QueryExecutionPolicy extends RawMongoOperationOptions {
  maxTimeMS?: number;
  requiredIndex?: string | AnyDocument;
  prohibitCollectionScan?: boolean;
  maxExaminedRatio?: number;
}
export class QueryBuilder<TResult = AnyDocument> implements AsyncIterable<TResult> {
  where(field: string | AnyDocument, operator?: any, value?: any): this;
  orWhere(field: string | AnyDocument, operator?: any, value?: any): this;
  whereIn(field: string, values: any[]): this;
  whereNotIn(field: string, values: any[]): this;
  whereNull(field: string): this;
  whereNotNull(field: string): this;
  select(...fields: Array<string | string[]>): this;
  sort(field: string | Sort, direction?: 1 | -1 | 'asc' | 'desc'): this;
  orderBy(field: string, direction?: 1 | -1 | 'asc' | 'desc'): this;
  skip(value: number): this;
  limit(value: number): this;
  with(...relations: Array<string | AnyDocument>): this;
  withCount(...relations: Array<string | AnyDocument>): this;
  scope(name: string, ...args: any[]): this;
  executionPolicy(policy: QueryExecutionPolicy): this;
  toAst(): QueryAst;
  fingerprint(): string;
  inspect(): any;
  first(): Promise<TResult | null>;
  firstOrFail(): Promise<TResult>;
  sole(): Promise<TResult>;
  get(): Promise<TResult[]>;
  collect(options?: { maxDocuments?: number; maxBytes?: number }): Promise<TResult[]>;
  pluck<T = any>(field: string, key?: string): Promise<T[] | Map<any, T>>;
  value<T = any>(field: string): Promise<T | null>;
  count(): Promise<number>;
  exists(): Promise<boolean>;
  doesntExist(): Promise<boolean>;
  cursor(): AbstractCursor<TResult>;
  stream(options?: AnyDocument): any;
  write(options?: AnyDocument): WritePlan;
  mutate(options?: AnyDocument): WritePlan;
  [Symbol.asyncIterator](): AsyncIterator<TResult>;
}

export interface ModelDefinitionJson extends AnyDocument {
  kind: 'rawmongo-model';
  id: string;
  version: string;
  collection: string;
  fingerprint?: string;
}
export class ModelDefinition {
  readonly id: string;
  readonly collection: string;
  readonly fingerprint: string;
  readonly fields: Readonly<AnyDocument>;
  readonly relations: Readonly<AnyDocument>;
  readonly hooks: Readonly<AnyDocument>;
  readonly validation: Readonly<AnyDocument>;
  toJSON(options?: { includeRuntime?: boolean; fingerprint?: boolean }): ModelDefinitionJson;
  static compile(ModelClass: ModelClass, options?: AnyDocument): ModelDefinition;
  static invalidate(ModelClass: ModelClass): boolean;
}
export function compileModelDefinition(ModelClass: ModelClass, options?: AnyDocument): ModelDefinition;

export class ModelIdentityPlanner {
  constructor(model: Model, options?: AnyDocument);
  prepareNewDocument(options?: AnyDocument): AnyDocument;
  build(options?: AnyDocument): Readonly<{ filter: Readonly<AnyDocument>; id: any; tenantId: any; expectedVersion: number | null; operation: string }>;
  assertResult(result: AnyDocument, plan: AnyDocument, options?: AnyDocument): AnyDocument;
}
export function buildModelIdentityFilter(model: Model, options?: AnyDocument): AnyDocument;

export class QueryAst {
  readonly kind: string;
  readonly fingerprint: string;
  readonly security: readonly AnyDocument[];
  readonly predicate: Readonly<AnyDocument>;
  constructor(input?: AnyDocument);
  effectivePredicate(): AnyDocument;
  compile(): AnyDocument;
  withPredicate(predicate: AnyDocument, options?: { mode?: 'and' | 'or' }): QueryAst;
  withExecution(policy: QueryExecutionPolicy): QueryAst;
  toJSON(options?: AnyDocument): AnyDocument;
  static fromBuilder(builder: QueryBuilder): QueryAst;
}
export class QuerySpecification {
  constructor(input?: AnyDocument);
  readonly name: string;
  readonly fingerprint: string;
  apply<T>(builder: QueryBuilder<T>, ...args: any[]): QueryBuilder<T>;
  toJSON(): AnyDocument;
}
export function defineSpecification(name: string, predicate: AnyDocument | ((...args: any[]) => AnyDocument), options?: AnyDocument): QuerySpecification;

export interface DestructiveIntentOptions {
  reason: string;
  actor?: string;
  operation?: string;
  namespace?: string;
  deploymentId?: string;
  maxAffected?: number;
  ttlMS?: number;
  expiresAt?: number;
  metadata?: AnyDocument;
}
export class DestructiveIntent {
  constructor(options: DestructiveIntentOptions);
  readonly id: string;
  readonly reason: string;
  readonly actor: string | null;
  readonly operation: string | null;
  readonly namespace: string | null;
  readonly expiresAt: number;
  assert(context?: AnyDocument): true;
  toJSON(): AnyDocument;
  static issue(options: DestructiveIntentOptions): DestructiveIntent;
}
export function assertDestructiveIntent(options?: AnyDocument): DestructiveIntent | AnyDocument | null;
export function isEmptyMongoFilter(filter: unknown): boolean;

export class WritePlan<TSchema extends AnyDocument = AnyDocument> {
  constructor(collection: Collection<TSchema>, filter?: Filter<TSchema>, options?: AnyDocument);
  clone(): WritePlan<TSchema>;
  fork(): WritePlan<TSchema>;
  set(path: string, value: any): this;
  setMany(values: AnyDocument): this;
  setOnInsert(path: string, value: any): this;
  unset(...paths: Array<string | string[]>): this;
  increment(path: string, amount?: number): this;
  decrement(path: string, amount?: number): this;
  multiply(path: string, amount: number): this;
  minimum(path: string, value: any): this;
  maximum(path: string, value: any): this;
  push(path: string, value: any, options?: AnyDocument): this;
  pull(path: string, predicate: any): this;
  addToSet(path: string, value: any, options?: AnyDocument): this;
  rename(from: string, to: string): this;
  currentDate(path: string, type?: true | 'date' | 'timestamp'): this;
  pipeline(stages: AnyDocument[]): this;
  upsert(enable?: boolean): this;
  many(enable?: boolean): this;
  one(): this;
  destructive(intent: DestructiveIntent | DestructiveIntentOptions): this;
  allowAll(reason: string, options?: Omit<DestructiveIntentOptions, 'reason'>): this;
  expectMatches(value: number | { exact?: number; minimum?: number; maximum?: number }): this;
  expectAtLeast(value: number): this;
  expectAtMost(value: number): this;
  audit(reason: string, options?: AnyDocument): this;
  idempotency(key: string): this;
  compile(): Readonly<AnyDocument>;
  execute(options?: { dryRun?: boolean; pretend?: boolean }): Promise<UpdateResult | AnyDocument>;
  static fromUpdate<TSchema extends AnyDocument = AnyDocument>(collection: Collection<TSchema>, filter: Filter<TSchema>, update: AnyDocument | AnyDocument[], options?: AnyDocument): WritePlan<TSchema>;
}
export function writePlan<TSchema extends AnyDocument = AnyDocument>(collection: Collection<TSchema>, filter?: Filter<TSchema>, options?: AnyDocument): WritePlan<TSchema>;

export interface FieldProtectionKey { id?: string; kid?: string; secret?: string | Uint8Array; key?: string | Uint8Array; primary?: boolean; }
export class FieldProtector {
  constructor(options?: { secret?: string | Uint8Array; keyId?: string; keys?: FieldProtectionKey[]; primaryKeyId?: string; purpose?: string; minimumKeyBytes?: number });
  addKey(id: string, secret: string | Uint8Array, options?: { primary?: boolean }): this;
  encrypt(value: any, options?: AnyDocument): AnyDocument;
  decrypt(envelope: any, options?: AnyDocument): any;
  blindIndex(value: any, options?: AnyDocument): string | null;
  compareBlindIndex(value: any, index: string, options?: AnyDocument): boolean;
  protectDocument(document: AnyDocument, definition?: AnyDocument, options?: AnyDocument): AnyDocument;
  decryptDocument(document: AnyDocument, definition?: AnyDocument, options?: AnyDocument): AnyDocument;
  protectUpdate(update: AnyDocument, definition?: AnyDocument, options?: AnyDocument): AnyDocument;
  rotate(envelope: AnyDocument, options?: AnyDocument): AnyDocument;
  isProtected(value: any): boolean;
  snapshot(): AnyDocument;
}

export interface AuditChainOptions {
  secret?: string | Uint8Array;
  key?: string | Uint8Array;
  keyId?: string;
  kid?: string;
  stream?: string;
  minimumKeyBytes?: number;
  previousHash?: string;
  sequence?: number;
}
export class RawMongoAuditVerificationError extends RawMongoTransactionError {}
export class RawMongoAuditChainConflictError extends RawMongoTransactionError {}
export class RawMongoAuditChain {
  constructor(options: AuditChainOptions);
  readonly keyId: string;
  readonly stream: string;
  head(stream?: string): Readonly<{ hash: string; sequence: number }>;
  setHead(stream: string, hash: string, sequence?: number): Readonly<{ hash: string; sequence: number }>;
  seal<T extends AnyDocument>(record: T, options?: AnyDocument): T & { integrity: AnyDocument };
  sealBatch<T extends AnyDocument>(records: T[], options?: AnyDocument): Array<T & { integrity: AnyDocument }>;
  verify(record: AnyDocument, options?: { throw?: boolean }): boolean;
  verifyChain(records: AnyDocument[], options?: AnyDocument): boolean;
  snapshot(): AnyDocument;
  close(): void;
  [Symbol.dispose](): void;
}
export class RawMongoAuditLedger {
  constructor(clientOrDb: MongoClient | Db, options: AnyDocument & { chain: RawMongoAuditChain | AuditChainOptions });
  append<T extends AnyDocument>(records: T | T[], options?: { session?: ClientSession; stream?: string }): Promise<Array<T & { integrity: AnyDocument }>>;
  verify(options?: AnyDocument): Promise<Readonly<{ ok: boolean; records: number; stream: string; firstSequence: number | null; lastSequence: number | null }>>;
  snapshot(): AnyDocument;
}
export const RAWMONGO_AUDIT_GENESIS_HASH: string;

export class DomainEvent {
  constructor(name: string, payload?: AnyDocument, options?: AnyDocument);
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly payload: AnyDocument;
  toJSON(): AnyDocument;
}
export class AuditTrail {
  constructor(client: MongoClient, options?: AnyDocument);
  createRecord(model: Model, action: string, before?: AnyDocument | null, after?: AnyDocument | null, options?: AnyDocument): AnyDocument;
  persist(records: AnyDocument | AnyDocument[], options?: AnyDocument): Promise<number>;
  record(model: Model, action: string, before?: AnyDocument | null, after?: AnyDocument | null, options?: AnyDocument): Promise<AnyDocument>;
  snapshot(): AnyDocument;
}
export class UnitOfWork {
  constructor(client: MongoClient, options?: AnyDocument);
  attach<TModel extends Model>(model: TModel): TModel;
  detach(model: Model): boolean;
  clear(options?: AnyDocument): this;
  registerNew(model: Model): Model;
  registerDirty(model: Model): Model;
  registerDeleted(model: Model): Model;
  event(name: string | DomainEvent, payload?: AnyDocument, options?: AnyDocument): DomainEvent;
  afterCommit(callback: (unitOfWork: this) => any): this;
  afterRollback(callback: (unitOfWork: this) => any): this;
  flush(options?: AnyDocument): Promise<AnyDocument>;
  transaction<T>(callback: (unitOfWork: this, session: ClientSession) => Promise<T> | T, options?: AnyDocument): Promise<T>;
  run<T>(callback: (unitOfWork: this) => Promise<T> | T, options?: AnyDocument): Promise<T>;
  snapshot(): AnyDocument;
}
export function createUnitOfWork(client: MongoClient, options?: AnyDocument): UnitOfWork;
export function currentUnitOfWork(): UnitOfWork | null;
export class OutboxDispatcher {
  constructor(collection: Collection, handler: ((record: AnyDocument, context: AnyDocument) => any) | Record<string, (...args: any[]) => any> | Map<string, (...args: any[]) => any>, options?: AnyDocument);
  claim(options?: AnyDocument): Promise<AnyDocument | null>;
  renew(record: AnyDocument, options?: AnyDocument): Promise<boolean>;
  workOne(options?: AnyDocument): Promise<AnyDocument | null>;
  run(options?: { signal?: AbortSignal; concurrency?: number; maxItems?: number }): Promise<AnyDocument>;
  snapshot(): AnyDocument;
}

export class RawMongoTypeGenerator {
  constructor(options?: { root?: string; output?: string; enforceRoot?: boolean; maxDefinitions?: number; maxOutputBytes?: number; objectIdType?: string; longType?: string; decimalType?: string; typeMap?: Record<string, string> });
  generate(input: ModelClass | ModelDefinition | AnyDocument | Array<ModelClass | ModelDefinition | AnyDocument>, options?: AnyDocument): Readonly<{ source: string; bytes: number; count: number; models: readonly string[]; digest: string }>;
  write(input: ModelClass | ModelDefinition | AnyDocument | Array<ModelClass | ModelDefinition | AnyDocument>, options?: AnyDocument): Promise<Readonly<{ source: string; bytes: number; count: number; models: readonly string[]; digest: string; output: string; changed: boolean; written: boolean; dryRun: boolean }>>;
  resolveOutput(output?: string, options?: AnyDocument): string;
  exists(output?: string): Promise<boolean>;
}
export function generateRawMongoTypes(input: ModelClass | ModelDefinition | AnyDocument | Array<ModelClass | ModelDefinition | AnyDocument>, options?: AnyDocument): Readonly<{ source: string; bytes: number; count: number; models: readonly string[]; digest: string }>;

export class RelationBatchRegistry {
  constructor(options?: AnyDocument);
  load<TValue = any, TRow = any>(options: { signature?: string; shape?: AnyDocument; keys: TValue[]; loader(keys: TValue[]): Promise<TRow[]> | TRow[]; keyOf(row: TRow): any }): Promise<TRow[]>;
  clear(): void;
  snapshot(): AnyDocument;
}
export function getRelationBatchRegistry(options?: AnyDocument): RelationBatchRegistry | null;
export function relationBatchSignature(input?: AnyDocument): string;

export class RawMongoManager {
  constructor(options?: AnyDocument);
  defaultConnection: string;
  add(name: string, client: MongoClient, options?: AnyDocument): this;
  factory(name: string, callback: (context: AnyDocument) => MongoClient | Promise<MongoClient>, options?: AnyDocument): this;
  has(name?: string): boolean;
  client(name?: string | null): MongoClient;
  connect(name?: string | null, options?: AnyDocument): Promise<MongoClient>;
  db(name?: string | null, database?: string | null, options?: AnyDocument): Db | Promise<Db>;
  model<TModel extends ModelClass>(ModelClass: TModel, options?: AnyDocument): TModel;
  run<T>(name: string, callback: (client: MongoClient, manager: this) => T, options?: AnyDocument): T;
  setDefault(name: string): this;
  snapshot(): AnyDocument;
  close(options?: AnyDocument): Promise<AnyDocument>;
  [Symbol.asyncDispose](): Promise<void>;
}

export const OperationPhase: Readonly<Record<string, string>>;
export class OperationExecutionRecord {
  constructor(context: AnyDocument, options?: AnyDocument);
  readonly phaseName: string;
  readonly currentPhase: string;
  phase(phase: string, details?: AnyDocument): this;
  readonly committed: boolean;
  readonly delivery: string;
  transition(phase: string, details?: AnyDocument): this;
  markDelivery(delivery: string, details?: AnyDocument): this;
  markAcknowledged(details?: AnyDocument): this;
  canRetry(): boolean;
  assertRetryAllowed(): true;
  complete(details?: AnyDocument): this;
  fail(error: Error, details?: AnyDocument): this;
  snapshot(): AnyDocument;
}

export interface CommandDescriptorInput extends AnyDocument { name?: string; category?: string; retryableRead?: boolean; retryableWrite?: boolean; idempotent?: boolean; primaryRequired?: boolean; }
export class CommandDescriptor {
  constructor(name: string, options?: CommandDescriptorInput);
  readonly name: string;
  readonly category: string;
  toJSON(): AnyDocument;
}
export class CommandDescriptorRegistry {
  constructor(options?: AnyDocument);
  register(name: string, descriptor: CommandDescriptor | CommandDescriptorInput, options?: { replace?: boolean }): this;
  resolve(command: string): CommandDescriptor | null;
  classify(command: string, document?: AnyDocument, options?: AnyDocument): AnyDocument;
  has(name: string): boolean;
  freeze(): this;
  snapshot(): AnyDocument;
}
export function registerBuiltInCommandDescriptors(registry?: CommandDescriptorRegistry): CommandDescriptorRegistry;
export const defaultCommandDescriptors: CommandDescriptorRegistry;

export class ResourceReservation { readonly bytes: number; readonly released: boolean; release(): boolean; snapshot(): AnyDocument; }
export class ResourceBudget {
  constructor(options: number | { name?: string; limitBytes: number; parent?: ResourceBudget });
  readonly name: string;
  readonly limit: number;
  readonly used: number;
  readonly available: number;
  tryReserve(bytes: number, label?: string, metadata?: AnyDocument): AnyDocument;
  reserve(bytes: number, label?: string, metadata?: AnyDocument, options?: AnyDocument): ResourceReservation;
  child(name: string, limitBytes: number): ResourceBudget;
  assertDrained(options?: AnyDocument): boolean;
  close(options?: AnyDocument): AnyDocument;
  snapshot(): AnyDocument;
}
export class RawMongoResourceBudgets {
  constructor(options?: AnyDocument);
  readonly client: ResourceBudget;
  child(name: string, limitBytes?: number): ResourceBudget;
  snapshot(): AnyDocument;
  close(options?: AnyDocument): AnyDocument;
}

export class PostAcknowledgementCoordinator {
  constructor(options?: AnyDocument);
  run<TResult>(result: TResult, context: AnyDocument, actions?: Array<{ kind?: string; policy?: string; replaceResult?: boolean; run(result: TResult, context: AnyDocument): any }>, options?: AnyDocument): Promise<TResult | AnyDocument>;
}

export class SchemaManifest {
  constructor(input?: AnyDocument);
  readonly digest: string;
  toJSON(options?: AnyDocument): AnyDocument;
  sign(secret: string | Uint8Array, options?: AnyDocument): AnyDocument;
  verify(secret: string | Uint8Array, signature?: AnyDocument, options?: AnyDocument): boolean;
  diff(other: SchemaManifest | AnyDocument): AnyDocument;
  static compile(input?: AnyDocument): SchemaManifest;
}
export class DeploymentCompatibilityBarrier {
  constructor(db: Db, options?: AnyDocument);
  ensureIndexes(): Promise<any>;
  heartbeat(record?: AnyDocument): Promise<any>;
  assertCompatible(options?: AnyDocument): Promise<any>;
  drain(options?: AnyDocument): Promise<any>;
  snapshot(): Promise<any>;
}
export const OnlineMigrationPhase: Readonly<Record<string, string>>;
export class OnlineMigrationCoordinator {
  constructor(repository: Collection, options?: AnyDocument);
  run(definition: AnyDocument, options?: AnyDocument): Promise<any>;
  resume(id: string, definition: AnyDocument, options?: AnyDocument): Promise<any>;
  pause(id: string, options?: AnyDocument): Promise<any>;
  rollback(id: string, definition: AnyDocument, options?: AnyDocument): Promise<any>;
  inspect(id: string): Promise<any>;
}
export class DurableBackfillJob {
  constructor(repository: Collection, options?: AnyDocument);
  run(definition: AnyDocument, options?: AnyDocument): Promise<any>;
  pause(id: string, options?: AnyDocument): Promise<any>;
  resume(id: string, definition: AnyDocument, options?: AnyDocument): Promise<any>;
  inspect(id: string): Promise<any>;
}

export class RawMongoTracer {
  constructor(options?: AnyDocument);
  startSpan(name: string, options?: AnyDocument): RawMongoSpan;
  snapshot(): AnyDocument;
}
export class RawMongoSpan {
  readonly traceId: string;
  readonly spanId: string;
  setAttribute(name: string, value: any): this;
  addEvent(name: string, attributes?: AnyDocument): this;
  end(status?: AnyDocument): AnyDocument;
}
export const RawMongoSpanStatus: Readonly<Record<string, string>>;
export class RawMongoFlightRecorder {
  constructor(options?: AnyDocument);
  record(type: string, payload?: AnyDocument, options?: AnyDocument): AnyDocument | null;
  snapshot(options?: AnyDocument): AnyDocument;
  clear(): void;
}
export class RawMongoMetrics { snapshot(): AnyDocument; prometheus(): string; }
export function rawMongoHealth(client: MongoClient, options?: AnyDocument): Promise<AnyDocument>;

export class Migrator { constructor(client: MongoClient, options?: AnyDocument); run(options?: AnyDocument): Promise<any>; rollback(options?: AnyDocument): Promise<any>; status(): Promise<any>; schemaManifest(options?: AnyDocument): Promise<SchemaManifest>; }
export class MigrationLease { assertOwned(): Promise<true>; release(): Promise<boolean>; }
export class SchemaManager { constructor(client: MongoClient, options?: AnyDocument); }
export class Blueprint { index(keys: AnyDocument | string, options?: AnyDocument): this; }
export class GridFSBucket { constructor(db: Db, options?: AnyDocument); }

export function normalizeRawMongoOptions(options?: RawMongoClientOptions): RawMongoClientOptions;
export function rawMongoProfile(name?: string): RawMongoClientOptions;
export const RAWMONGO_PROFILES: Readonly<Record<string, RawMongoClientOptions>>;

export class RawMongoError extends Error { code: string; retryable: boolean; delivery?: string; phase?: string; committed?: boolean; details?: AnyDocument; }
export class RawMongoTransactionError extends RawMongoError {}
export class RawMongoConfigurationError extends RawMongoError {}
export class RawMongoBackpressureError extends RawMongoError {}
export class RawMongoPostCommitError extends RawMongoError {}
export class RawMongoCacheInvalidationError extends RawMongoPostCommitError {}
export class RawMongoResultCodecError extends RawMongoPostCommitError {}
export class RawMongoObserverError extends RawMongoPostCommitError {}
export class RawMongoIdentityConflictError extends RawMongoError {}
export class RawMongoWritePlanError extends RawMongoError { result: any; }
export class RawMongoMigrationError extends RawMongoError {}

export default MongoClient;

export interface RawMongoCommandIo {
  log?(message: string): void;
  info?(message: string): void;
  success?(message: string): void;
  warn?(message: string): void;
  error?(message: string): void;
}
export class RawMongoCommand {
  constructor(clientOrResolver?: any, options?: AnyDocument);
  readonly clientOrResolver: any;
  readonly options: AnyDocument;
  signature?: string;
  description?: string;
  root(args?: AnyDocument): string;
  resolveClient(args?: AnyDocument): Promise<MongoClient | null>;
  migrator(args?: AnyDocument): Promise<Migrator>;
  schema(args?: AnyDocument): Promise<SchemaManager>;
}
export class RawMongoHealthCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoAuditVerifyCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoOutboxStatusCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoTypesCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoMetricsCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument | string>; }
export class RawMongoFlightCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoTracesCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoResourcesCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoConnectionsCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export class RawMongoDescriptorsCommand extends RawMongoCommand { handle(args?: AnyDocument, io?: RawMongoCommandIo): Promise<AnyDocument>; }
export function createRawMongoCommands(clientOrResolver?: any, options?: AnyDocument): RawMongoCommand[];
export class RawMongoConsoleServiceProvider {
  static dependencies: readonly string[];
  static priority: number;
  constructor(app: any, options?: AnyDocument);
  register(): void;
}
