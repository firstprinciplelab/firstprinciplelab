/// <reference types="node" />

import type { Readable, Writable } from 'node:stream';
import { EventEmitter } from 'node:events';

export type RandomMode = 'secure' | 'deterministic' | 'hybrid' | 'sequence';
export type Generator<T> = (context: GenerationContext) => T | Promise<T>;

export interface FakerOptions {
  locale?: string;
  fallbackLocale?: string;
  mode?: RandomMode;
  seed?: unknown;
  tenant?: string | null;
  now?: Date | string | number | (() => Date);
  referenceDate?: Date | string | number;
  persistence?: unknown;
  externalCache?: unknown;
  memoPrefix?: string;
  safety?: { allowSensitive?: boolean; syntheticMarkers?: boolean };
  cache?: { maxItems?: number; maxBytes?: number; ttlMs?: number; cloneValues?: boolean };
  memo?: { prefix?: string; ttlMs?: number; failOpen?: boolean };
  unique?: {
    driver?: 'memory' | 'local' | 'none' | 'cache' | 'redis';
    binding?: string;
    prefix?: string;
    ttlMs?: number;
    maxRetries?: number;
    maxItemsPerScope?: number;
    adapter?: UniqueAdapter;
  };
  events?: {
    maxListeners?: number;
    historyLimit?: number;
    maxHistoryEvents?: number;
    maxHistoryBytes?: number;
    maxPayloadBytes?: number;
    historyAllow?: string[];
    historyDeny?: string[];
    external?: unknown;
  };
  metrics?: { enabled?: boolean; prefix?: string; slowMs?: number; historyLimit?: number };
  stream?: { highWaterMark?: number; budgetMs?: number; maxPerSlice?: number };
  uniqueRegistry?: UniqueRegistry;
}

export interface FakerCloneOptions extends FakerOptions {
  copyExtensions?: boolean;
  copyDomains?: boolean;
  copySchemas?: boolean;
  copyFactories?: boolean;
  copyScenarios?: boolean;
  shareDatasets?: boolean;
}

export interface GenerationContext<TRecord = Record<string, unknown>> {
  faker: Faker;
  index: number;
  sequence?: number;
  record?: TRecord;
  root?: unknown;
  parent?: unknown;
  path?: string;
  params?: Record<string, unknown>;
  tenant?: string | null;
  [key: string]: unknown;
}

export interface Person {
  firstName: string;
  lastName: string;
  fullName: string;
  initials: string;
  nickname?: string;
}

export interface Location {
  streetAddress: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  countryCode: string;
  coordinates: { latitude: number; longitude: number };
  formatted: string;
}

export interface SyntheticUser extends Person {
  id: string;
  email: string;
  username: string;
  phone: string;
  address: Location;
  birthday: Date;
  age: number;
  bio: string;
  role: string;
  permissions: string[];
  synthetic: true;
  [key: string]: unknown;
}

export class RandomEngine {
  constructor(options?: { mode?: RandomMode; seed?: unknown; sequenceStart?: number });
  mode: RandomMode;
  initialSeed: unknown;
  readonly deterministic: boolean;
  next(): number;
  int(min?: number | { min?: number; max?: number; inclusive?: boolean }, max?: number): number;
  float(min?: number | { min?: number; max?: number; decimals?: number }, max?: number, decimals?: number): number;
  boolean(probability?: number): boolean;
  pick<T>(items: readonly T[]): T;
  weighted<T>(items: readonly (T | { value: T; weight: number })[], selector?: (value: T, index: number) => number): T;
  sample<T>(items: readonly T[], count?: number): T[];
  shuffle<T>(items: readonly T[]): T[];
  string(length?: number, characters?: string): string;
  bytes(length?: number, options?: { secure?: boolean }): Buffer;
  uuid(options?: { secure?: boolean }): string;
  token(length?: number, encoding?: BufferEncoding, options?: { secure?: boolean }): string;
  sequence(step?: number): number;
  fork(label: unknown, options?: Partial<FakerOptions>): RandomEngine;
  clone(): RandomEngine;
  reset(seed?: unknown): this;
  snapshot(): RandomSnapshot;
  restore(snapshot: RandomSnapshot): this;
}

export interface RandomSnapshot {
  version: 1;
  mode: RandomMode;
  seed: unknown;
  state: number[];
  draws: number;
  sequence: number;
}

export interface UniqueAdapter {
  has?(scope: string, key: string): boolean | Promise<boolean>;
  add?(scope: string, key: string): boolean | Promise<boolean>;
  reserve?(scope: string, key: string): boolean | Promise<boolean>;
}

export class UniqueRegistry {
  constructor(options?: { maxRetries?: number; maxItemsPerScope?: number; adapter?: UniqueAdapter });
  generate<T>(generator: (attempt: number) => T, options?: UniqueOptions<T>): T;
  generateAsync<T>(generator: (attempt: number) => T | Promise<T>, options?: UniqueOptions<T>): Promise<T>;
  reset(scope?: string): this;
  stats(): Record<string, unknown>;
}

export interface UniqueOptions<T = unknown> {
  scope?: string;
  maxRetries?: number;
  count?: number;
  selector?: (value: T) => unknown;
  onCollision?: (context: Record<string, unknown>) => void | Promise<void>;
}

export class CacheUniqueAdapter implements UniqueAdapter {
  constructor(cache: unknown, options?: { prefix?: string; ttlMs?: number });
  has(scope: string, key: string): Promise<boolean>;
  add(scope: string, key: string): Promise<boolean>;
  reserve(scope: string, key: string): Promise<boolean>;
}
export class RedisUniqueAdapter extends CacheUniqueAdapter {}
export class BloomUniqueAdapter implements UniqueAdapter {
  constructor(options?: { bits?: number; hashes?: number });
  items: number;
  has(scope: string, key: string): Promise<boolean>;
  add(scope: string, key: string): Promise<boolean>;
  reserve(scope: string, key: string): Promise<boolean>;
  clear(): void;
  estimatedFalsePositiveRate(): number;
}

export class BoundedCache<K = string, V = unknown> {
  constructor(options?: { maxItems?: number; maxBytes?: number; ttlMs?: number; cloneValues?: boolean });
  readonly size: number;
  readonly bytes: number;
  has(key: K): boolean;
  get(key: K, fallback?: V): V | undefined;
  set(key: K, value: V, options?: { ttlMs?: number; namespace?: string }): V;
  delete(key: K): boolean;
  clear(namespace?: string): void;
  getOrSet(key: K, producer: () => V | Promise<V>, options?: { ttlMs?: number; namespace?: string }): Promise<V>;
  metrics(): Record<string, number>;
}

export interface MemoOptions {
  ttlMs?: number;
  namespace?: string;
  tenant?: string | null;
  locale?: string;
  seedAware?: boolean;
  localOnly?: boolean;
  failOpen?: boolean;
  fallback?: unknown;
}

export class FakerMemoizer {
  constructor(options: { local: BoundedCache; external?: unknown; prefix?: string; context?: () => Record<string, unknown> });
  key(key: unknown, options?: MemoOptions): string;
  get<T = unknown>(key: unknown, options?: MemoOptions): Promise<T | undefined>;
  set<T = unknown>(key: unknown, value: T, options?: MemoOptions): Promise<T>;
  remember<T = unknown>(key: unknown, producer: (context: { key: unknown; resolvedKey: string; options: MemoOptions }) => T | Promise<T>, options?: MemoOptions): Promise<T>;
  forget(key: unknown, options?: MemoOptions): Promise<boolean>;
  stats(): Record<string, unknown>;
  close(): void;
}

export class FakerField<T = unknown> {
  readonly kind: string;
  optional(probability?: number): FakerField<T | undefined>;
  required(): FakerField<Exclude<T, undefined>>;
  nullable(probability?: number): FakerField<T | null>;
  nonNullable(): FakerField<Exclude<T, null>>;
  default(value: T | ((context: GenerationContext) => T)): FakerField<T>;
  transform<U>(transformer: (value: T, context: GenerationContext) => U): FakerField<U>;
  refine(validator: (value: T, context: GenerationContext) => boolean, message?: string): FakerField<T>;
  unique(options?: string | UniqueOptions<T>): FakerField<T>;
  dependsOn(...paths: string[]): FakerField<T>;
  min(value: number | Date): FakerField<T>;
  max(value: number | Date): FakerField<T>;
  length(value: number): FakerField<T>;
  pattern(value: RegExp): FakerField<T>;
  describe(description: string): FakerField<T>;
  metadata(metadata: Record<string, unknown>): FakerField<T>;
  describeDefinition(): Record<string, unknown>;
}

export const field: {
  any<T = unknown>(value?: T): FakerField<T>;
  string(options?: Record<string, unknown> | Generator<string>): FakerField<string>;
  number(options?: Record<string, unknown> | Generator<number>): FakerField<number>;
  integer(options?: Record<string, unknown>): FakerField<number>;
  float(options?: Record<string, unknown>): FakerField<number>;
  boolean(options?: Record<string, unknown>): FakerField<boolean>;
  date(options?: Record<string, unknown>): FakerField<Date>;
  email(generator?: Generator<string>): FakerField<string>;
  uuid(generator?: Generator<string>): FakerField<string>;
  url(generator?: Generator<string>): FakerField<string>;
  enum<T>(values: readonly T[]): FakerField<T>;
  literal<T>(value: T): FakerField<T>;
  custom<T>(generator: Generator<T>, options?: Record<string, unknown>): FakerField<T>;
  computed<T>(dependencies: string[] | ((context: GenerationContext) => T), compute?: (context: GenerationContext) => T): FakerField<T>;
  object<T extends object>(schema: FakerSchema<T>): FakerField<T>;
  array<T>(item: FakerField<T>, options?: { min?: number; max?: number; length?: number }): FakerField<T[]>;
};

export type SchemaShape<T extends object> = { [K in keyof T]: FakerField<T[K]> | Generator<T[K]> | unknown };

export class FakerSchema<T extends object = Record<string, unknown>> {
  static define<T extends object = Record<string, unknown>>(name: string, fields: SchemaShape<T>, options?: Record<string, unknown>): FakerSchema<T>;
  static from<T extends object = Record<string, unknown>>(name: string, contract: SchemaShape<T>, options?: Record<string, unknown>): FakerSchema<T>;
  static fromJSONSchema<T extends object = Record<string, unknown>>(name: string, contract: Record<string, unknown>, options?: JsonSchemaOptions): FakerSchema<T>;
  constructor(name: string, fields: SchemaShape<T>, options?: { strict?: boolean; version?: string; transform?: (value: T) => T });
  constructor(fields: SchemaShape<T>, options?: { name?: string; strict?: boolean; version?: string });
  name: string;
  fields: Record<string, FakerField>;
  jsonSchema?: Record<string, unknown>;
  compile(): { name: string; version: string; order: readonly string[] };
  generate(faker: Faker, context?: Partial<GenerationContext<T>>): T;
  generateAsync(faker: Faker, context?: Partial<GenerationContext<T>>): Promise<T>;
  validate(value: unknown, options?: { path?: string; throw?: boolean }): { ok: boolean; value: unknown; issues: SchemaIssue[] };
  validateAsync(value: unknown, options?: { path?: string; throw?: boolean }): Promise<{ ok: boolean; value: unknown; issues: SchemaIssue[] }>;
  refine(validator: (value: T, context: GenerationContext<T>) => boolean | Promise<boolean>, message?: string): this;
  extend<U extends object>(name: string, fields: SchemaShape<U>): FakerSchema<T & U>;
  pick<K extends keyof T>(...keys: K[]): FakerSchema<Pick<T, K>>;
  omit<K extends keyof T>(...keys: K[]): FakerSchema<Omit<T, K>>;
  describe(): Record<string, unknown>;
  clone(name?: string): FakerSchema<T>;
}

export interface SchemaIssue { path: string; code: string; message: string; value?: unknown }
export interface JsonSchemaOptions {
  optionalProbability?: number;
  nullableProbability?: number;
  useDefaults?: boolean;
  strict?: boolean;
  version?: string;
  schemaOptions?: Record<string, unknown>;
}
export function fromJsonSchema<T extends object = Record<string, unknown>>(name: string, contract: Record<string, unknown>, options?: JsonSchemaOptions): FakerSchema<T>;
export function generatePatternString(faker: Faker, pattern: string | RegExp): string;
export function defineSchema<T extends object>(name: string, fields: SchemaShape<T>, options?: Record<string, unknown>): FakerSchema<T>;

export class Sequence<T = Record<string, unknown>> {
  constructor(...states: (T | ((context: GenerationContext) => T))[]);
}

export class FakerFactory<T extends object = Record<string, unknown>> {
  readonly faker: Faker;
  readonly name: string;
  count(count: number): FakerFactory<T>;
  state(nameOrResolver: string | Partial<T> | ((context: GenerationContext<T>) => Partial<T>), ...args: unknown[]): FakerFactory<T>;
  defineState(name: string, resolver: Partial<T> | Generator<Partial<T>>): this;
  sequence(...states: (Partial<T> | Generator<Partial<T>>)[]): FakerFactory<T>;
  for(parent: FakerFactory | object | Generator<object>, relationship?: string, options?: Record<string, unknown>): FakerFactory<T>;
  has<U extends object>(child: FakerFactory<U>, relationship?: string, options?: { count?: number; foreignKey?: string; ownerKey?: string; persist?: boolean; attach?: boolean }): FakerFactory<T>;
  afterMaking(callback: (record: T, context: GenerationContext<T>) => T | void | Promise<T | void>): FakerFactory<T>;
  afterCreating(callback: (record: T, context: GenerationContext<T>) => void | Promise<void>): FakerFactory<T>;
  transient(values: Record<string, unknown>): FakerFactory<T>;
  with(overrides: Partial<T>): FakerFactory<T>;
  tenant(value: string): FakerFactory<T>;
  persistWith(adapter: unknown): FakerFactory<T>;
  recycle(...records: T[]): FakerFactory<T>;
  make(overrides?: Partial<T>): T | T[];
  makeAsync(overrides?: Partial<T>): Promise<T | T[]>;
  create(overrides?: Partial<T>): Promise<T | T[]>;
  createMany(count: number, overrides?: Partial<T>): Promise<T[]>;
  stream(options?: StreamOptions & { overrides?: Partial<T> }): FakerReadable<T>;
  createChunked(options?: ChunkedCreateOptions<T>): Promise<{ count: number; chunks: number; elapsedMs: number; records: T[] | null }>;
  describe(): Record<string, unknown>;
}

export interface ChunkedCreateOptions<T extends object = Record<string, unknown>> {
  count?: number;
  chunkSize?: number;
  collect?: boolean;
  overrides?: Partial<T>;
  signal?: AbortSignal;
  maxCount?: number;
  persistence?: unknown;
  onRecord?: (record: T, context: { index: number; factory: FakerFactory<T>; faker: Faker }) => void | Promise<void>;
  onProgress?: (progress: { factory: FakerFactory<T>; chunk: number; created: number; total: number }) => void | Promise<void>;
}

export class MemoryPersistenceAdapter<T = unknown> {
  persist(record: T, context?: Record<string, unknown>): Promise<T>;
  persistMany(records: T[], context?: Record<string, unknown>): Promise<T[]>;
  all(name: string): T[];
  clear(name?: string): void;
}
export class RawMongoPersistenceAdapter<T = unknown> {
  constructor(target: unknown, options?: { collection?: string; chunkSize?: number });
  persist(record: T, context?: Record<string, unknown>): Promise<T>;
  persistMany(records: T[], context?: Record<string, unknown>): Promise<T[]>;
}

export interface StreamOptions {
  count?: number;
  highWaterMark?: number;
  budgetMs?: number;
  maxPerSlice?: number;
  signal?: AbortSignal;
  objectMode?: boolean;
}

export class FakerReadable<T = unknown> extends Readable {
  constructor(faker: Faker, source: Generator<T> | FakerSchema<T & object> | FakerFactory<T & object> | string, options?: StreamOptions);
  index: number;
  count: number;
}

export class Faker {
  constructor(options?: FakerOptions);
  options: FakerOptions;
  locale: string;
  tenant: string | null;
  persistence: unknown;
  closed: boolean;
  randomEngine: RandomEngine;
  random: {
    int(min?: number, max?: number): number;
    float(min?: number, max?: number, decimals?: number): number;
    boolean(probability?: number): boolean;
    choice<T>(items: readonly T[]): T;
    sample<T>(items: readonly T[], count?: number): T[];
    shuffle<T>(items: readonly T[]): T[];
    weighted<T>(items: readonly (T | { value: T; weight: number })[]): T;
    string(length?: number, characters?: string): string;
    token(length?: number, encoding?: BufferEncoding): string;
    hexadecimal(length?: number): string;
    sequence(step?: number): number;
  };
  name: { firstName(): string; lastName(): string; fullName(options?: Record<string, unknown>): string; initials(options?: string | Record<string, unknown>): string; nickname(): string; person(options?: Record<string, unknown>): Person };
  address: { streetAddress(options?: Record<string, unknown>): string; city(): string; state(): string; country(): string; postalCode(pattern?: string): string; zipCode(pattern?: string): string; location(options?: Partial<Location>): Location; fullAddress(options?: Partial<Location>): string; coordinates(): { latitude: number; longitude: number } };
  internet: { email(input?: string | Partial<Person>, options?: Record<string, unknown>): string; username(input?: string | Partial<Person>, options?: Record<string, unknown>): string; domainName(): string; url(options?: Record<string, unknown>): string; ipv4(): string; ip(): string; ipv6(): string; userAgent(): string; password(options?: Record<string, unknown>): string; slug(value?: string): string };
  phone: { number(options?: Record<string, unknown>): string; phoneNumber(options?: Record<string, unknown>): string };
  lorem: { word(): string; words(count?: number): string; sentence(count?: number): string; sentences(count?: number): string; paragraph(count?: number): string; paragraphs(count?: number, separator?: string): string; text(options?: number | Record<string, unknown>): string };
  date: { between(start: Date | string | number, end: Date | string | number): Date; past(options?: number | Record<string, unknown>, reference?: Date): Date; future(options?: number | Record<string, unknown>, reference?: Date): Date; recent(days?: number, reference?: Date): Date; soon(days?: number, reference?: Date): Date; birthday(options?: number | Record<string, unknown>, maxAge?: number): Date; age(birthday: Date, at?: Date): number; time(options?: Record<string, unknown>): string; iso(options?: Record<string, unknown>): string };
  business: Record<string, (...args: any[]) => any>;
  company: Faker['business'];
  finance: Record<string, (...args: any[]) => any>;
  commerce: Record<string, (...args: any[]) => any>;
  auth: Record<string, (...args: any[]) => any>;
  content: Record<string, (...args: any[]) => any>;
  logistics: Record<string, (...args: any[]) => any>;
  analytics: Record<string, (...args: any[]) => any>;
  system: Record<string, (...args: any[]) => any>;
  iot: Record<string, (...args: any[]) => any>;
  profile: { user(options?: Record<string, unknown>): SyntheticUser; customer(options?: Record<string, unknown>): SyntheticUser; employee(options?: Record<string, unknown>): SyntheticUser; admin(options?: Record<string, unknown>): SyntheticUser; builder(initial?: object): ProfileBuilder };
  datatype: Record<string, (...args: any[]) => any>;
  dataType: Faker['datatype'];
  uuid: (() => string) & Record<string, (...args: any[]) => string>;
  id: Faker['uuid'];
  cache: BoundedCache;
  memo: FakerMemoizer;
  uniqueRegistry: UniqueRegistry;
  custom: CustomGeneratorRegistry;
  schema: SchemaRegistry;
  factory: FactoryRegistry;
  scenario: ScenarioRegistry;
  metrics: FakerMetrics;
  events: FakerEventHub;
  now(): Date;
  dataset<T = unknown>(path: string, options?: Record<string, unknown>): T;
  registerDomain(name: string, domainOrFactory: object | ((faker: Faker) => object), options?: { override?: boolean; builtin?: boolean }): this;
  unregisterDomain(name: string): boolean;
  setLocale(locale: string): this;
  registerLocale(locale: string, record: object, options?: Record<string, unknown>): this;
  extendLocale(locale: string, overlay: object, options?: Record<string, unknown>): this;
  seed(value: unknown): this;
  setSeed(value: unknown): this;
  clone(options?: FakerCloneOptions): Faker;
  fork(label: unknown, options?: FakerOptions): Faker;
  withSeed(seed: unknown): Faker;
  withSeed<T>(seed: unknown, callback: (faker: Faker) => T): T;
  scope(tenant: string, options?: FakerOptions): Faker;
  allowSensitive(enabled?: boolean): Faker;
  sensitive<T>(generator: (...args: unknown[]) => T, ...args: unknown[]): T;
  extend(name: string, generator: Generator<unknown>, options?: Record<string, unknown>): this;
  register(name: string, generator: Generator<unknown>, options?: Record<string, unknown>): this;
  unregister(name: string): boolean;
  on(name: string, listener: (payload: unknown) => void): this;
  once(name: string, listener: (payload: unknown) => void): this;
  off(name: string, listener: (payload: unknown) => void): this;
  dispatch(name: string, payload?: unknown): this;
  emit(name: string, payload?: unknown): boolean;
  publish(name: string, payload?: unknown): this;
  subscribe(name: string, listener: (payload: unknown) => void, options?: { replay?: boolean; limit?: number }): () => void;
  generate<T>(source: string | Generator<T> | FakerSchema<T & object> | FakerFactory<T & object> | object, context?: Partial<GenerationContext>): T;
  generateAsync<T>(source: string | Generator<T> | FakerSchema<T & object> | FakerFactory<T & object> | object, context?: Partial<GenerationContext>): Promise<T>;
  array<T>(count: number, source: string | Generator<T>, context?: Partial<GenerationContext>): T[];
  iterate<T>(count: number, source: string | Generator<T> | FakerSchema<T & object> | FakerFactory<T & object>, options?: StreamOptions & { context?: object }): AsyncGenerator<T>;
  many<T>(count: number, source: string | Generator<T> | FakerSchema<T & object> | FakerFactory<T & object>, options?: StreamOptions & { maxCollect?: number }): Promise<T[]>;
  stream<T>(source: string | Generator<T> | FakerSchema<T & object> | FakerFactory<T & object>, options?: StreamOptions): FakerReadable<T>;
  export(source: unknown, options: StreamOptions & { format?: 'jsonl' | 'ndjson' | 'json' | 'csv'; path?: string; writable?: Writable; headers?: string[] }): Promise<{ format: string; path: string | null; count: number | null }>;
  unique<T>(generator: () => T, options?: UniqueOptions<T>): T | T[];
  uniqueAsync<T>(generator: () => T | Promise<T>, options?: UniqueOptions<T>): Promise<T | T[]>;
  resetUnique(scope?: string): this;
  cached<T>(key: string, producer: () => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  remember<T>(key: unknown, producer: (context?: Record<string, unknown>) => T | Promise<T>, options?: MemoOptions): Promise<T>;
  forget(key: unknown, options?: MemoOptions): Promise<boolean>;
  profileBuilder(initial?: object): ProfileBuilder;
  resolve(path: string): (...args: unknown[]) => unknown;
  snapshot(options?: { includeCache?: boolean }): Record<string, unknown>;
  restore(snapshot: Record<string, unknown>): this;
  doctor(): { ok: boolean; status: string; checks: unknown[]; health: Record<string, unknown> };
  health(): Record<string, unknown>;
  close(): void;
}

export class ProfileBuilder {
  constructor(faker: Faker, initial?: object);
  withId(id?: string): this;
  withName(options?: object): this;
  withAddress(options?: object): this;
  withEmail(options?: object): this;
  withUsername(options?: object): this;
  withCompanyDetails(options?: object): this;
  withPhone(options?: object): this;
  withBirthday(options?: object): this;
  withBio(options?: object): this;
  withRole(options?: object): this;
  with(field: string, value: unknown): this;
  tap(callback: (profile: object, faker: Faker) => void): this;
  build(options?: { freeze?: boolean }): Record<string, unknown>;
}

export class FactoryRegistry {
  define<T extends object>(name: string, definition: SchemaShape<T> | Generator<T>, options?: Record<string, unknown>): FakerFactory<T>;
  get<T extends object = Record<string, unknown>>(name: string): FakerFactory<T>;
  has(name: string): boolean;
  remove(name: string): boolean;
  list(): string[];
  metadata(name: string): Record<string, unknown>;
  entries(options?: { includeBuiltin?: boolean }): Array<{ name: string; factory: FakerFactory; builtin: boolean; registeredAt?: number }>;
  clear(): void;
}
export class SchemaRegistry {
  define<T extends object>(name: string, fields: SchemaShape<T>, options?: Record<string, unknown>): FakerSchema<T>;
  get<T extends object = Record<string, unknown>>(name: string): FakerSchema<T>;
  has(name: string): boolean;
  remove(name: string): boolean;
  list(): string[];
  metadata(name: string): Record<string, unknown>;
  entries(options?: { includeBuiltin?: boolean }): Array<{ name: string; schema: FakerSchema; builtin: boolean; registeredAt?: number }>;
  generate<T extends object = Record<string, unknown>>(name: string, context?: Partial<GenerationContext<T>>): T;
  generateAsync<T extends object = Record<string, unknown>>(name: string, context?: Partial<GenerationContext<T>>): Promise<T>;
  clear(): void;
}
export class ScenarioRegistry {
  register(name: string, handler: Generator<unknown>, options?: Record<string, unknown>): this;
  run<T = unknown>(name: string, options?: Record<string, unknown>): Promise<T>;
  list(): Array<{ name: string; description: string; tags: string[] }>;
  entries(options?: { includeBuiltin?: boolean }): Array<Record<string, unknown>>;
  has(name: string): boolean;
  get(name: string): Record<string, unknown> | null;
  remove(name: string): boolean;
  clear(): void;
}
export class CustomGeneratorRegistry {
  register(name: string, generator: (...args: any[]) => any, options?: Record<string, unknown>): this;
  unregister(name: string): boolean;
  has(name: string): boolean;
  generate<T = unknown>(name: string, ...args: unknown[]): T;
  generateAsync<T = unknown>(name: string, ...args: unknown[]): Promise<T>;
  list(): Array<Record<string, unknown>>;
  get(name: string): Record<string, unknown> | null;
  clear(): void;
}
export class FakerMetrics { snapshot(): Record<string, unknown>; prometheus(): string; reset(): void }
export class FakerEventHub extends EventEmitter {
  dispatch(name: string, payload?: unknown): this;
  onPattern(pattern: string, listener: (eventName: string, payload: unknown) => void): () => boolean;
  replay(name: string, listener: (payload: unknown, meta: { at: number; event: string }) => void, options?: { limit?: number }): Array<Record<string, unknown>>;
  history(name?: string): unknown;
  clearHistory(name?: string): void;
  stats(): Record<string, number>;
  close(): void;
}

export class FakerServiceProvider {
  static dependencies: string[];
  static priority: number;
  static deferred: boolean;
  static provides: string[];
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}
export const FakerFacade: typeof Faker;
export const Fake: typeof FakerFacade;

export class FakerDoctorCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<number>; }
export class FakerPreviewCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown[]>; }
export class FakerScenarioCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown>; }
export class FakerSeedCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class FakerExportCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class FakerMetricsCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown>; }

export class FakerError extends Error { code: string; path: string | null; details: unknown; toJSON(): object }
export class FakerConfigurationError extends FakerError {}
export class FakerSchemaError extends FakerError { issues: SchemaIssue[] }
export class FakerUniqueError extends FakerError { attempts: number | null; scope: string | null }
export class FakerAbortError extends FakerError {}
export class FakerSafetyError extends FakerError {}
export class FakerFactoryError extends FakerError {}

export const VERSION: string;
export const faker: Faker;
export function createFaker(options?: FakerOptions): Faker;
export function defineFactory<T extends object>(name: string, definition: Generator<T> | T, options?: Record<string, unknown>): FakerFactory<T>;
export const fakerConfig: FakerOptions;
export default faker;
