/**
 * RawNode Validator v2 public declarations.
 *
 * The legacy Validator/SchemaValidator/EmailDomainValidator surface is retained,
 * while the compiled enterprise API is exposed through ValidatorManager, Rule,
 * Schema, FormRequest, and the adapter contracts.
 */

export type Awaitable<T> = T | Promise<T>;
export type PathSegment = string | number;
export type FieldPath = string | readonly PathSegment[];
export type ValidationProfile = 'legacy' | 'strict' | 'enterprise';
export type UnknownKeyPolicy = 'preserve' | 'strip' | 'error' | 'passthrough';
export type BailPolicy = false | true | 'field' | 'global';
export type AsyncPolicy = 'legacy-skip' | 'require-async' | 'error';
export type CyclePolicy = 'allow' | 'error';
export type ValidationSeverity = 'error' | 'warning' | 'info' | string;

export interface ValidationLimits {
  maxDepth?: number;
  maxKeys?: number;
  maxArrayItems?: number;
  maxStringBytes?: number;
  maxInputBytes?: number;
  maxErrors?: number;
  maxRuleExecutions?: number;
  maxAsyncConcurrency?: number;
  deadlineMs?: number;
  cooperativeBudgetMs?: number;
  cooperativeMaxPerSlice?: number;
}

export interface ValidatorOptions {
  profile?: ValidationProfile;
  bail?: BailPolicy;
  unknownKeys?: UnknownKeyPolicy;
  mutateInput?: boolean;
  cloneInput?: boolean;
  coercion?: boolean;
  strictSchema?: boolean;
  asyncPolicy?: AsyncPolicy;
  compilerCacheMax?: number;
  enableBenchmark?: boolean;
  fallbackLocale?: string;
  limits?: ValidationLimits;
  sanitize?: {
    enabled?: boolean;
    htmlEscape?: boolean;
    trim?: boolean;
  };
  observability?: {
    enabled?: boolean;
    slowMs?: number;
    emitEvents?: boolean;
    redact?: boolean;
    prefix?: string;
    historyLimit?: number;
  };
  security?: {
    blockedKeyPolicy?: 'strip' | 'error';
    getterPolicy?: 'allow' | 'skip' | 'reject';
    cyclePolicy?: CyclePolicy;
    unicode?: 'allow' | 'warn' | 'error';
  };
  worker?: {
    enabled?: boolean;
    size?: number;
    maxQueued?: number;
    timeoutMs?: number;
    closeTimeoutMs?: number;
  };
  adapters?: Record<string, ValidationAdapter | unknown | RegisteredAdapterDescriptor>;
  ownAdapters?: boolean;
  events?: EventDispatcherLike | null;
  logger?: LoggerLike | null;
  registry?: RuleRegistry;
  messages?: MessageRegistry | Record<string, Record<string, string>>;
  locales?: Record<string, Record<string, string>>;
  attributes?: Record<string, Record<string, string>>;
  metrics?: ValidatorMetrics | Record<string, unknown>;
  bsonTypes?: Record<string, Function>;
  manager?: ValidatorManager;
  [key: string]: unknown;
}

export interface LoggerLike {
  debug?(message: string, meta?: unknown): unknown;
  info?(message: string, meta?: unknown): unknown;
  warn?(message: string, meta?: unknown): unknown;
  error?(message: string, meta?: unknown): unknown;
  log?(message: string, meta?: unknown): unknown;
}

export interface EventDispatcherLike {
  emit?(event: string, ...args: unknown[]): unknown;
  dispatch?(event: string, ...args: unknown[]): unknown;
}

export interface ValidationContextInput {
  id?: string;
  requestId?: string;
  tenantId?: string | number | null;
  teamId?: string | number | null;
  tenant?: { id?: string | number } | null;
  team?: { id?: string | number } | null;
  user?: unknown;
  guard?: string | null;
  transport?: string;
  locale?: string;
  services?: Record<string, unknown>;
  adapters?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  signal?: AbortSignal | null;
  deadlineMs?: number | string;
  deadlineAt?: number;
  request?: unknown;
  [key: string]: unknown;
}

export interface ValidationIssueInput {
  code?: string;
  rule?: string | null;
  message?: string;
  path?: FieldPath;
  field?: FieldPath;
  severity?: ValidationSeverity;
  status?: number;
  expected?: unknown;
  receivedType?: string;
  parameters?: unknown;
  meta?: unknown;
}

export interface ValidationIssueJson {
  code: string;
  rule: string | null;
  message: string;
  path: PathSegment[];
  field: string;
  severity: ValidationSeverity;
  status: number;
  expected?: unknown;
  receivedType?: string;
  parameters?: unknown;
  meta?: unknown;
}

export class ValidationIssue {
  constructor(options?: ValidationIssueInput);
  code: string;
  rule: string | null;
  message: string;
  path: PathSegment[];
  field: string;
  severity: ValidationSeverity;
  status: number;
  expected?: unknown;
  receivedType?: string;
  parameters: unknown;
  meta: unknown;
  toJSON(): ValidationIssueJson;
}

export interface LegacyValidationError {
  message: string;
  code: string;
  severity: ValidationSeverity;
  status: number;
}

export type LegacyValidationErrors = Record<string, LegacyValidationError[]>;

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  errors: ValidationIssueJson[];
  instance?: string;
}

export class ErrorBag implements Iterable<ValidationIssue> {
  constructor(issues?: Iterable<ValidationIssue | ValidationIssueInput> | Array<ValidationIssue | ValidationIssueInput>);
  readonly size: number;
  readonly length: number;
  add(issue: ValidationIssue | ValidationIssueInput): ValidationIssue;
  merge(other: ErrorBag | Iterable<ValidationIssueInput>, prefix?: FieldPath): this;
  has(field?: FieldPath): boolean;
  first(field?: FieldPath, fallback?: string): string | undefined;
  firstIssue(field?: FieldPath): ValidationIssue | null;
  all(field?: FieldPath): ValidationIssue[];
  messages(field?: FieldPath): string[] | Record<string, string[]>;
  fields(): string[];
  count(field?: FieldPath): number;
  only(fields?: FieldPath | FieldPath[]): ErrorBag;
  except(fields?: FieldPath | FieldPath[]): ErrorBag;
  toLegacy(): LegacyValidationErrors;
  toProblemDetails(options?: Partial<ProblemDetails>): ProblemDetails;
  toJsonApiErrors(): Array<Record<string, unknown>>;
  toJSON(): ValidationIssueJson[];
  [Symbol.iterator](): Iterator<ValidationIssue>;
}

export class SafeValidatedInput<T extends object = Record<string, unknown>> {
  constructor(data?: T);
  all(): T;
  only<K extends keyof T>(fields: readonly K[] | K): Pick<T, K>;
  except<K extends keyof T>(fields: readonly K[] | K): Omit<T, K>;
  merge<U extends object>(values?: U): T & U;
}

export interface ValidationResultOptions<T extends object = Record<string, unknown>> {
  isValid?: boolean;
  errorBag?: ErrorBag;
  errors?: LegacyValidationErrors;
  data?: T | null;
  validatedData?: T | null;
  sanitizedData?: T;
  issues?: ValidationIssueInput[];
  warnings?: unknown[];
  meta?: Record<string, unknown>;
  timings?: Record<string, number>;
  benchmark?: Record<string, number>;
  profile?: ValidationProfile;
  schemaId?: string | null;
}

export class ValidationResult<T extends object = Record<string, unknown>> {
  constructor(options?: ValidationResultOptions<T>);
  isValid: boolean;
  errorBag: ErrorBag;
  errors: LegacyValidationErrors;
  data: T | null;
  validatedData: T | null;
  sanitizedData?: T;
  issues: ValidationIssueJson[];
  warnings: unknown[];
  meta: Record<string, unknown>;
  timings: Record<string, number>;
  benchmark?: Record<string, number>;
  profile: ValidationProfile;
  schemaId: string | null;
  refresh(): this;
  addIssue(issue: ValidationIssue | ValidationIssueInput): this;
  addWarning(warning: unknown): this;
  passes(): boolean;
  fails(): boolean;
  validated(): T;
  safe(): SafeValidatedInput<T>;
  first(field?: FieldPath, fallback?: string): string | undefined;
  throwIfInvalid<E extends Error = Error>(ErrorClass?: new (result: ValidationResult<T>) => E): this;
  toProblemDetails(options?: Partial<ProblemDetails>): ProblemDetails;
  toJSON(): ValidationResultOptions<T> & { issues: ValidationIssueJson[] };
}

export type RuleOutcome =
  | boolean
  | string
  | void
  | null
  | { ok?: boolean; valid?: boolean; message?: string; code?: string; severity?: string; status?: number; meta?: unknown };

export interface RuleRuntime {
  data: Record<string, unknown>;
  output: Record<string, unknown>;
  field: string;
  path: PathSegment[];
  present: boolean;
  context: ValidationContext;
  options: Record<string, unknown>;
  meta: Record<string, unknown>;
  compiledField: CompiledField;
  engine: ValidationEngine;
}

export interface RuleDefinition {
  aliases?: string[];
  phase?: number;
  kind?: 'validator' | 'normalizer' | 'transformer' | string;
  async?: boolean;
  workerSafe?: boolean;
  sensitive?: boolean;
  cost?: number;
  bail?: boolean;
  code?: string;
  status?: number;
  severity?: ValidationSeverity;
  message?: string;
  owner?: string;
  version?: string;
  duplicate?: 'reject' | 'replace' | 'ignore';
  meta?: unknown;
  validate(value: unknown, args: readonly unknown[], runtime: RuleRuntime): Awaitable<RuleOutcome>;
  transform?(value: unknown, args: readonly unknown[], runtime: RuleRuntime): Awaitable<unknown>;
  compile?(args: readonly unknown[], context: Record<string, unknown>): { args?: unknown[]; [key: string]: unknown } | void;
  describe?(): unknown;
}

export interface RegisteredRule extends Required<Pick<RuleDefinition,
  'phase' | 'kind' | 'async' | 'workerSafe' | 'sensitive' | 'cost' | 'bail' | 'code' | 'status' | 'severity' | 'message' | 'owner' | 'version'>> {
  name: string;
  aliases: string[];
  validate: RuleDefinition['validate'];
  transform: RuleDefinition['transform'] | null;
  compile: RuleDefinition['compile'] | null;
  describe: RuleDefinition['describe'] | null;
  meta: unknown;
}

export class RuleRegistry {
  constructor(options?: { duplicate?: 'reject' | 'replace' | 'ignore' });
  readonly generation: number;
  readonly size: number;
  readonly frozen: boolean;
  register(name: string, definition: RuleDefinition | RuleDefinition['validate'], options?: { duplicate?: 'reject' | 'replace' | 'ignore'; owner?: string }): RegisteredRule;
  unregister(name: string): boolean;
  resolveName(name: string): string | null;
  get(name: string): RegisteredRule | null;
  has(name: string): boolean;
  list(): RegisteredRule[];
  aliases(): Record<string, string>;
  snapshot(): Record<string, unknown>;
  freeze(): this;
  clone(options?: { duplicate?: 'reject' | 'replace' | 'ignore' }): RuleRegistry;
  on(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
}

export class FieldReference {
  constructor(path: string);
  path: string;
  toJSON(): { $ref: string };
  toString(): string;
}

export type Constructor<T = unknown> = abstract new (...args: any[]) => T;
export type RuleString = string;
export type RuleTuple = readonly [unknown, Record<string, unknown>?];
export interface ObjectRule<T = unknown> {
  type?: string | Constructor<T>;
  required?: boolean;
  optional?: boolean;
  nullable?: boolean;
  default?: unknown;
  schema?: SchemaShape;
  items?: SchemaRule;
  messages?: Record<string, string>;
  message?: string | Record<string, string>;
  meta?: Record<string, unknown>;
  _fluent?: Array<{ name: string; args?: unknown[] }>;
  [rule: string]: unknown;
}
export type SchemaRule<T = unknown> = RuleBuilder<T> | ObjectRule<T> | RuleString | Constructor<T> | RuleTuple;
export type SchemaShape = Record<string, SchemaRule<any>>;
export type InferRule<R> =
  R extends RuleBuilder<infer T> ? T :
  R extends SchemaDefinition<infer T> ? T :
  R extends Constructor<infer T> ? T :
  R extends { type: 'string' } ? string :
  R extends { type: 'number' } ? number :
  R extends { type: 'integer' } ? number :
  R extends { type: 'boolean' } ? boolean :
  R extends { type: 'array' } ? unknown[] :
  R extends { type: 'object' } ? Record<string, unknown> :
  unknown;
export type InferShape<S extends SchemaShape> = { [K in keyof S]: InferRule<S[K]> };
export type InferSchema<S> = S extends SchemaDefinition<infer T> ? T : S extends SchemaShape ? InferShape<S> : Record<string, unknown>;

export class RuleBuilder<T = unknown> {
  constructor(type?: string | Constructor<T>);
  type<U>(type: string | Constructor<U>): RuleBuilder<U>;
  use(name: string, ...args: unknown[]): RuleBuilder<T>;
  required(value?: boolean): RuleBuilder<T>;
  optional(value?: boolean): RuleBuilder<T>;
  nullable(value?: boolean): RuleBuilder<T | null>;
  present(value?: boolean): RuleBuilder<T>;
  filled(value?: boolean): RuleBuilder<T>;
  prohibited(value?: boolean): RuleBuilder<T>;
  requiredIf(field: string | FieldReference, value?: unknown): RuleBuilder<T>;
  requiredUnless(field: string | FieldReference, value?: unknown): RuleBuilder<T>;
  requiredWith(...fields: string[]): RuleBuilder<T>;
  requiredWithout(...fields: string[]): RuleBuilder<T>;
  prohibitedIf(field: string | FieldReference, value?: unknown): RuleBuilder<T>;
  min(value: number): RuleBuilder<T>;
  max(value: number): RuleBuilder<T>;
  between(minimum: number, maximum: number): RuleBuilder<T>;
  minLength(value: number): RuleBuilder<T>;
  maxLength(value: number): RuleBuilder<T>;
  length(value: number): RuleBuilder<T>;
  size(value: number): RuleBuilder<T>;
  regex(pattern: RegExp | string, flags?: string): RuleBuilder<T>;
  in(values: readonly T[]): RuleBuilder<T>;
  notIn(values: readonly T[]): RuleBuilder<T>;
  distinct(key?: string): RuleBuilder<T>;
  startsWith(value: string): RuleBuilder<T>;
  endsWith(value: string): RuleBuilder<T>;
  contains(value: unknown): RuleBuilder<T>;
  minBytes(value: number): RuleBuilder<T>;
  maxBytes(value: number): RuleBuilder<T>;
  mime(types: string | readonly string[]): RuleBuilder<T>;
  extension(extensions: string | readonly string[]): RuleBuilder<T>;
  email(options?: boolean | Record<string, unknown>): RuleBuilder<T>;
  url(options?: boolean | Record<string, unknown>): RuleBuilder<T>;
  uuid(version?: string | number): RuleBuilder<T>;
  ulid(): RuleBuilder<T>;
  ip(version?: string | number): RuleBuilder<T>;
  json(): RuleBuilder<T>;
  date(options?: boolean | Record<string, unknown>): RuleBuilder<T>;
  same(field: string | FieldReference): RuleBuilder<T>;
  different(field: string | FieldReference): RuleBuilder<T>;
  confirmed(field?: string): RuleBuilder<T>;
  gtField(field: string | FieldReference): RuleBuilder<T>;
  gteField(field: string | FieldReference): RuleBuilder<T>;
  ltField(field: string | FieldReference): RuleBuilder<T>;
  lteField(field: string | FieldReference): RuleBuilder<T>;
  unique(collection: string, column?: string, options?: Record<string, unknown>): RuleBuilder<T>;
  exists(collection: string, column?: string, options?: Record<string, unknown>): RuleBuilder<T>;
  custom(callback: (value: T, data: Record<string, unknown>, context: ValidationContext, runtime: RuleRuntime) => Awaitable<RuleOutcome>, options?: Record<string, unknown>): RuleBuilder<T>;
  refine(callback: (value: T, data: Record<string, unknown>, context: ValidationContext, runtime: RuleRuntime) => Awaitable<RuleOutcome>, message?: string, code?: string): RuleBuilder<T>;
  compliance(callback: (value: T, data: Record<string, unknown>, context: ValidationContext, runtime: RuleRuntime) => Awaitable<RuleOutcome>, options?: Record<string, unknown>): RuleBuilder<T>;
  default(value: T | ((data: Record<string, unknown>, context: ValidationContext) => T)): RuleBuilder<T>;
  when(condition: unknown, thenRule?: SchemaRule<T>, elseRule?: SchemaRule<T>): RuleBuilder<T>;
  schema<S extends SchemaShape>(schema: S | SchemaDefinition<InferShape<S>>): RuleBuilder<InferShape<S>>;
  items<R>(rule: R): RuleBuilder<Array<InferRule<R>>>;
  strict(enabled?: boolean): RuleBuilder<T>;
  stripUnknown(enabled?: boolean): RuleBuilder<T>;
  trim(enabled?: boolean): RuleBuilder<T>;
  lowercase(enabled?: boolean): RuleBuilder<T>;
  uppercase(enabled?: boolean): RuleBuilder<T>;
  normalizeEmail(options?: boolean | Record<string, unknown>): RuleBuilder<T>;
  coerce(options?: boolean | Record<string, unknown>): RuleBuilder<T>;
  transform<U>(callback: (value: T, runtime: RuleRuntime) => Awaitable<U>): RuleBuilder<U>;
  sanitize(callback?: true | false | ((value: T) => T)): RuleBuilder<T>;
  raw(): RuleBuilder<T>;
  bail(enabled?: boolean): RuleBuilder<T>;
  sensitive(classification?: string | boolean): RuleBuilder<T>;
  message(rule: string, message?: string): RuleBuilder<T>;
  code(rule: string, code?: string): RuleBuilder<T>;
  label(value: string): RuleBuilder<T>;
  describe(value: string): RuleBuilder<T>;
  meta(values: Record<string, unknown>): RuleBuilder<T>;
  toSchemaRule(): ObjectRule<T>;
  toJSON(): ObjectRule<T>;
  compile(manager: ValidatorManager, options?: CompileOptions): CompiledSchema;
  freeze(): this;
}

export interface RuleFactory {
  any(): RuleBuilder<unknown>;
  string(): RuleBuilder<string>;
  number(): RuleBuilder<number>;
  integer(): RuleBuilder<number>;
  boolean(): RuleBuilder<boolean>;
  bigint(): RuleBuilder<bigint>;
  date(): RuleBuilder<Date>;
  array<R = unknown>(items?: R): RuleBuilder<Array<InferRule<R>>>;
  object<S extends SchemaShape = SchemaShape>(schema?: S): RuleBuilder<InferShape<S>>;
  buffer(): RuleBuilder<Uint8Array>;
  file(): RuleBuilder<FileLike>;
  email(options?: boolean | Record<string, unknown>): RuleBuilder<string>;
  uuid(version?: string | number): RuleBuilder<string>;
  ulid(): RuleBuilder<string>;
  url(options?: boolean | Record<string, unknown>): RuleBuilder<string>;
  ip(version?: string | number): RuleBuilder<string>;
  json(): RuleBuilder<string>;
  ref(path: string): FieldReference;
  custom<T = unknown>(callback: (value: T, data: Record<string, unknown>, context: ValidationContext, runtime: RuleRuntime) => Awaitable<RuleOutcome>, options?: Record<string, unknown>): RuleBuilder<T>;
  from<T = unknown>(value: SchemaRule<T>): RuleBuilder<T>;
}
export const Rule: RuleFactory;

export interface FileLike {
  name?: string;
  originalname?: string;
  filename?: string;
  path?: string;
  size?: number;
  mimetype?: string;
  mimeType?: string;
  contentType?: string;
  type?: string;
  buffer?: Uint8Array;
  data?: Uint8Array;
  contents?: Uint8Array;
  stream?: unknown;
  [key: string]: unknown;
}

export class SchemaDefinition<T extends object = Record<string, unknown>> {
  constructor(fields?: SchemaShape, options?: SchemaOptions);
  fields: SchemaShape;
  options: SchemaOptions;
  extend<S extends SchemaShape>(fields?: S): SchemaDefinition<T & InferShape<S>>;
  merge<U extends object>(other: SchemaDefinition<U> | SchemaShape): SchemaDefinition<T & U>;
  pick<K extends keyof T>(fields?: readonly K[] | K): SchemaDefinition<Pick<T, K>>;
  omit<K extends keyof T>(fields?: readonly K[] | K): SchemaDefinition<Omit<T, K>>;
  partial(): SchemaDefinition<Partial<T>>;
  deepPartial(): SchemaDefinition<DeepPartial<T>>;
  required(): SchemaDefinition<Required<T>>;
  unknownKeys(policy: UnknownKeyPolicy): SchemaDefinition<T>;
  strict(enabled?: boolean): SchemaDefinition<T>;
  stripUnknown(enabled?: boolean): SchemaDefinition<T>;
  refine(callback: (output: T, input: Record<string, unknown>, context: ValidationContext) => Awaitable<RuleOutcome>, message?: string, code?: string, options?: Record<string, unknown>): SchemaDefinition<T>;
  transform<U extends object>(callback: (output: T, input: Record<string, unknown>, context: ValidationContext) => Awaitable<U>): SchemaDefinition<U>;
  version(value: string | number): SchemaDefinition<T>;
  describe(value: string): SchemaDefinition<T>;
  id(value: string): SchemaDefinition<T>;
  compile(manager: ValidatorManager, options?: CompileOptions): CompiledSchema;
  toJSON(): { fields: Record<string, unknown>; options: SchemaOptions };
  freeze(): this;
}

export type DeepPartial<T> = T extends readonly (infer U)[] ? Array<DeepPartial<U>> : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;

export interface SchemaOptions {
  id?: string;
  version?: string;
  description?: string;
  unknownKeys?: UnknownKeyPolicy;
  refinements?: unknown[];
  transforms?: unknown[];
  [key: string]: unknown;
}

export interface SchemaFactory {
  object<S extends SchemaShape>(fields?: S, options?: SchemaOptions): SchemaDefinition<InferShape<S>>;
  define<S extends SchemaShape>(fields?: S, options?: SchemaOptions): SchemaDefinition<InferShape<S>>;
  from<T extends object>(value: SchemaDefinition<T> | SchemaShape): SchemaDefinition<T>;
}
export const Schema: SchemaFactory;

export interface CompileOptions extends Omit<ValidatorOptions, 'sanitize'> {
  schema?: SchemaOptions;
  execution?: 'sync' | 'async' | 'worker';
  useWorkerThreads?: boolean;
  sanitize?: boolean;
  cooperative?: boolean;
  timeoutMs?: number;
}

export interface CompiledOperationDescription {
  name: string;
  phase: number;
  async: boolean;
  args: unknown[];
}
export interface CompiledFieldDescription {
  field: string;
  path: PathSegment[];
  wildcard: boolean;
  type?: string;
  optional: boolean;
  nullable: boolean;
  async: boolean;
  workerSafe: boolean;
  operations: CompiledOperationDescription[];
  options: Record<string, unknown>;
  meta: Record<string, unknown>;
}
export interface CompiledSchemaDescription {
  id: string;
  version: string;
  description: string | null;
  async: boolean;
  workerSafe: boolean;
  registryGeneration: number;
  options: SchemaOptions;
  diagnostics: unknown[];
  fields: CompiledFieldDescription[];
}

export class CompiledField {
  field: string;
  path: PathSegment[];
  wildcard: boolean;
  type?: string | Constructor;
  optional: boolean;
  nullable: boolean;
  async: boolean;
  workerSafe: boolean;
  operations: ReadonlyArray<Record<string, any>>;
  options: Record<string, unknown>;
  meta: Record<string, unknown>;
  describe(): CompiledFieldDescription;
}

export class CompiledSchema {
  id: string;
  version: string;
  description: string | null;
  fields: readonly CompiledField[];
  options: SchemaOptions;
  registryGeneration: number;
  async: boolean;
  workerSafe: boolean;
  diagnostics: readonly unknown[];
  sourceHash: string;
  isAsync(): boolean;
  get(field: string): CompiledField | null;
  describe(): CompiledSchemaDescription;
  toJSON(): CompiledSchemaDescription;
  toJSONSchema(): Record<string, unknown>;
  toOpenApiSchema(): Record<string, unknown>;
}

export class SchemaCompiler {
  constructor(options: { registry: RuleRegistry; configuration?: ValidatorConfiguration; bsonTypes?: Record<string, Function> });
  compile(schema: SchemaDefinition<any> | SchemaShape | CompiledSchema, overrides?: CompileOptions): CompiledSchema;
}

export class ValidatorConfiguration {
  constructor(options?: ValidatorOptions);
  readonly value: Readonly<ValidatorOptions>;
  get<T = unknown>(path: string, fallback?: T): T;
  with(overrides?: ValidatorOptions): ValidatorConfiguration;
  toJSON(): ValidatorOptions;
  static defaults(profile?: ValidationProfile): ValidatorOptions;
}

export class ValidationContext {
  constructor(input?: ValidationContextInput, defaults?: ValidationContextInput);
  id: string;
  requestId: string;
  tenantId: string | number | null;
  teamId: string | number | null;
  user: unknown;
  guard: string | null;
  transport: string;
  locale: string;
  services: Record<string, unknown>;
  adapters: Record<string, unknown>;
  meta: Record<string, unknown>;
  signal: AbortSignal | null;
  deadlineAt: number;
  remainingMs(): number;
  ensureActive(): void;
  adapter<T = unknown>(name: string): T | null;
  child(overrides?: ValidationContextInput): ValidationContext;
}

export class ValidationEngine {
  constructor(options: Record<string, unknown>);
  validate<T extends object>(compiled: CompiledSchema, input: Record<string, unknown>, context?: ValidationContext | ValidationContextInput, options?: CompileOptions): ValidationResult<T>;
  validateAsync<T extends object>(compiled: CompiledSchema, input: Record<string, unknown>, context?: ValidationContext | ValidationContextInput, options?: CompileOptions): Promise<ValidationResult<T>>;
}

export class ManagedValidator<T extends object = Record<string, unknown>> {
  readonly manager: ValidatorManager;
  readonly rawSchema: SchemaDefinition<T> | SchemaShape;
  readonly compiled: CompiledSchema;
  readonly options: CompileOptions;
  ownsManager?: boolean;
  validate(data: Record<string, unknown>, context?: ValidationContextInput): ValidationResult<T>;
  validateAsync(data: Record<string, unknown>, context?: ValidationContextInput): Promise<ValidationResult<T>>;
  validateWithSanitization(data: Record<string, unknown>, context?: ValidationContextInput): ValidationResult<T>;
  validateWithSanitizationAsync(data: Record<string, unknown>, context?: ValidationContextInput): Promise<ValidationResult<T>>;
  validateMany(records: Iterable<Record<string, unknown>>, context?: ValidationContextInput, options?: BatchValidationOptions): Promise<Array<ValidationResult<T>>>;
  stream(records: AsyncIterable<Record<string, unknown>> | Iterable<Record<string, unknown>>, context?: ValidationContextInput, options?: StreamValidationOptions): AsyncIterable<ValidationResult<T>>;
  validateAt(path: string, value: unknown, context?: ValidationContextInput): ValidationResult<T>;
  validatePatch(data: Record<string, unknown>, context?: ValidationContextInput): ValidationResult<Partial<T>>;
  describe(): CompiledSchemaDescription;
  toJSONSchema(): Record<string, unknown>;
  toOpenApiSchema(): Record<string, unknown>;
  isAsync(): boolean;
  close?(): Promise<void>;
}

export interface BatchValidationOptions extends CompileOptions {
  concurrency?: number;
  stopOnInvalid?: boolean;
}
export interface StreamValidationOptions extends CompileOptions {
  maxPerSlice?: number;
  stopOnInvalid?: boolean;
  resultsOnly?: boolean;
}

export class ValidatorManager {
  constructor(options?: ValidatorOptions);
  configuration: ValidatorConfiguration;
  registry: RuleRegistry;
  compiler: SchemaCompiler;
  engine: ValidationEngine;
  messages: MessageRegistry;
  metrics: ValidatorMetrics;
  health: ValidatorHealth;
  adapters: Map<string, unknown>;
  compile<S extends SchemaDefinition<any> | SchemaShape>(schema: S, options?: CompileOptions): CompiledSchema;
  make<S extends SchemaDefinition<any> | SchemaShape>(schema: S, options?: CompileOptions): ManagedValidator<InferSchema<S>>;
  validate<S extends SchemaDefinition<any> | SchemaShape>(schema: S, data: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): ValidationResult<InferSchema<S>>;
  validateAsync<S extends SchemaDefinition<any> | SchemaShape>(schema: S, data: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): Promise<ValidationResult<InferSchema<S>>>;
  validateMany<S extends SchemaDefinition<any> | SchemaShape>(schema: S, records: Iterable<Record<string, unknown>>, context?: ValidationContextInput | ((record: Record<string, unknown>, index: number) => Awaitable<ValidationContextInput>), options?: BatchValidationOptions): Promise<Array<ValidationResult<InferSchema<S>>>>;
  stream<S extends SchemaDefinition<any> | SchemaShape>(schema: S, records: AsyncIterable<Record<string, unknown>> | Iterable<Record<string, unknown>>, context?: ValidationContextInput | ((record: Record<string, unknown>, index: number) => Awaitable<ValidationContextInput>), options?: StreamValidationOptions): AsyncIterable<ValidationResult<InferSchema<S>>>;
  validateAt<S extends SchemaDefinition<any> | SchemaShape>(schema: S, path: string, value: unknown, context?: ValidationContextInput, options?: CompileOptions): ValidationResult<InferSchema<S>>;
  validatePatch<S extends SchemaDefinition<any> | SchemaShape>(schema: S, data: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): ValidationResult<Partial<InferSchema<S>>>;
  validateChanged<S extends SchemaDefinition<any> | SchemaShape>(schema: S, previous: Record<string, unknown>, next: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): ValidationResult<Partial<InferSchema<S>>>;
  validateInWorker<S extends SchemaDefinition<any> | SchemaShape>(schema: S, data: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): Promise<ValidationResult<InferSchema<S>>>;
  context(input?: ValidationContextInput): ValidationContext;
  registerRule(name: string, definition: RuleDefinition | RuleDefinition['validate'], options?: Record<string, unknown>): RegisteredRule;
  unregisterRule(name: string): boolean;
  registerMessages(locale: string, messages: Record<string, string>, attributes?: Record<string, string>): this;
  registerAdapter(name: string, adapter: unknown, options?: AdapterRegistrationOptions): this;
  unregisterAdapter<T = unknown>(name: string, options?: AdapterUnregistrationOptions): Promise<T | null>;
  adapter<T = unknown>(name: string): T | null;
  freeze(): this;
  clearCompilerCache(): this;
  compilerCacheStats(): { size: number; max: number; hits: number; misses: number };
  describe(schema: SchemaDefinition<any> | SchemaShape, options?: CompileOptions): CompiledSchemaDescription;
  toJSONSchema(schema: SchemaDefinition<any> | SchemaShape, options?: CompileOptions): Record<string, unknown>;
  rules(): RegisteredRule[];
  healthSnapshot(): Record<string, unknown>;
  metricsSnapshot(): Record<string, unknown>;
  prometheus(): string;
  with(options?: ValidatorOptions): ValidatorManager;
  close(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
}

export interface ValidationAdapter {
  close?(): Awaitable<void>;
}
export interface AdapterRegistrationOptions {
  owned?: boolean;
}
export interface AdapterUnregistrationOptions {
  close?: boolean;
}
export interface RegisteredAdapterDescriptor<T = unknown> {
  adapter: T;
  owned?: boolean;
}
export interface DatabaseRuleQuery {
  collection: string;
  column: string;
  value: unknown;
  options?: Record<string, unknown>;
  context?: ValidationContext;
  data?: Record<string, unknown>;
  field?: string;
}
export class ValidationDatabaseAdapter implements ValidationAdapter {
  unique(query: DatabaseRuleQuery): Awaitable<boolean>;
  exists(query: DatabaseRuleQuery): Awaitable<boolean>;
  close(): Awaitable<void>;
}
export class RawMongoValidationAdapter extends ValidationDatabaseAdapter {
  constructor(options?: { db?: unknown; connection?: unknown; collectionResolver?: (name: string) => unknown; softDeletes?: boolean; tenantKey?: string; teamKey?: string; idField?: string });
}

export class ValidatorMetrics {
  constructor(options?: Record<string, unknown>);
  increment(name: string, labels?: Record<string, string | number>, value?: number): void;
  observe(name: string, value: number, labels?: Record<string, string | number>): void;
  record(entry: Record<string, unknown>): void;
  snapshot(): Record<string, unknown>;
  toPrometheus(): string;
  reset(): void;
}
export class ValidatorHealth {
  constructor(manager: ValidatorManager);
  snapshot(): Record<string, unknown>;
}

export class MessageRegistry {
  constructor(options?: { fallbackLocale?: string; locales?: Record<string, Record<string, string>>; attributes?: Record<string, Record<string, string>> });
  register(locale: string, messages: Record<string, string>, attributes?: Record<string, string>): this;
  has(locale: string): boolean;
  template(locale: string, key: string, fallback?: string): string | undefined;
  attribute(locale: string, key: string, fallback?: string): string | undefined;
  format(locale: string, key: string, replacements?: Record<string, unknown>, fallback?: string): string;
  snapshot(): Record<string, unknown>;
}

export class ValidationWorkerPool {
  constructor(options?: Record<string, unknown>);
  run(payload: Record<string, unknown>, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<unknown>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class ValidationError extends Error {
  constructor(message: string, options?: Record<string, unknown>);
  code: string;
  status: number;
  details: unknown;
}
export class ValidationConfigurationError extends ValidationError {}
export class ValidationAsyncRequiredError extends ValidationError {}
export class ValidationLimitError extends ValidationError {}
export class ValidationAbortError extends ValidationError {}
export class ValidationAdapterError extends ValidationError {}

export interface LegacyRuleOptions extends ObjectRule {
  compliance?: ((value: unknown, data?: Record<string, unknown>) => RuleOutcome) | Array<(value: unknown, data?: Record<string, unknown>) => RuleOutcome>;
  custom?: (value: unknown, data?: Record<string, unknown>) => RuleOutcome;
  sanitize?: boolean | ((value: unknown) => unknown);
  when?: unknown;
}
export type LegacySchema = Record<string, LegacyRuleOptions | RuleString | Constructor | RuleTuple>;
export interface LegacySchemaResult<T extends object = Record<string, unknown>> {
  isValid: boolean;
  errors: LegacyValidationErrors;
  sanitizedData?: T;
  benchmark?: Record<string, number>;
  [key: string]: unknown;
}

export interface ValidatorStatic {
  required(value: unknown): boolean;
  type(value: unknown, expected: string | Constructor): boolean;
  min(value: unknown, minimum: number): boolean;
  max(value: unknown, maximum: number): boolean;
  minLength(value: unknown, minimum: number): boolean;
  maxLength(value: unknown, maximum: number): boolean;
  regex(value: unknown, pattern: RegExp | string): boolean;
  isEmpty(value: unknown): boolean;
  isEmail(value: unknown, options?: unknown): boolean;
  isURL(value: unknown, options?: unknown): boolean;
  isUUID(value: unknown, version?: unknown): boolean;
  isUuid(value: unknown, version?: unknown): boolean;
  isULID(value: unknown): boolean;
  isIP(value: unknown, version?: unknown): boolean;
  isJSON(value: unknown): boolean;
  [name: string]: any;
}
export const Validator: ValidatorStatic;

export class SchemaValidator<T extends object = Record<string, unknown>> {
  constructor(schema?: LegacySchema | SchemaDefinition<T> | SchemaShape, options?: ValidatorOptions);
  profile: ValidationProfile;
  schema: LegacySchema | SchemaDefinition<T> | SchemaShape;
  validate(data: Record<string, unknown>): LegacySchemaResult<T> | ValidationResult<T>;
  validateAsync(data: Record<string, unknown>, context?: ValidationContextInput): Promise<LegacySchemaResult<T> | ValidationResult<T>>;
  validateWithSanitization(data: Record<string, unknown>): LegacySchemaResult<T> | ValidationResult<T>;
  validateWithSanitizationAsync(data: Record<string, unknown>, context?: ValidationContextInput): Promise<LegacySchemaResult<T> | ValidationResult<T>>;
  validateAt(path: string, value: unknown, context?: ValidationContextInput): ValidationResult<T>;
  validatePartial(data: Record<string, unknown>, context?: ValidationContextInput): ValidationResult<Partial<T>>;
  aggregateErrors(result: LegacySchemaResult<T> | ValidationResult<T>): { aggregated: Array<Record<string, unknown>>; errors: LegacyValidationErrors };
  sanitizeData(data: Record<string, unknown>): T;
  extendSchema(schema: LegacySchema): this;
  compile(): CompiledSchema | this;
  describe(): CompiledSchemaDescription | Record<string, unknown>;
  explain(): CompiledSchemaDescription | Record<string, unknown>;
  toJSONSchema(): Record<string, unknown>;
  toOpenApiSchema(): Record<string, unknown>;
  isAsync(): boolean;
  isLegacy(): boolean;
  isStrict(): boolean;
  isEnterprise(): boolean;
  validated(): T;
  errors(): LegacyValidationErrors;
  lastResult(): LegacySchemaResult<T> | ValidationResult<T> | null;
  before(callback: (...args: any[]) => unknown): this;
  after(callback: (...args: any[]) => unknown): this;
  close(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
  static registerValidator(name: string, callback: (...args: any[]) => Awaitable<RuleOutcome>, options?: Record<string, unknown>): void;
}

export type EmailValidationStatus = 'valid' | 'invalid' | 'unknown' | 'untrusted';
export type EmailValidationTier = 'syntax' | 'policy' | 'domain' | 'deliverability';
export interface EmailValidationChecks {
  syntax: boolean;
  disposable: boolean;
  spf: boolean;
  dmarc: boolean;
  mx: boolean;
  dnssec: boolean;
  smtp: boolean;
  tls: boolean;
}
export interface MxRecord {
  exchange: string;
  priority: number;
  [key: string]: unknown;
}
export interface EmailValidationResult {
  status: EmailValidationStatus;
  spf: boolean;
  dmarc: boolean;
  confidence: 'low' | 'medium' | 'high' | string;
  reasonCode: string;
  checks: EmailValidationChecks;
  durationMs: number;
  domain: string | null;
  mx: MxRecord[];
  warnings: string[];
}
export interface EmailNetworkAdapters {
  dnssecResolveMx?(domain: string, options?: Record<string, unknown>): Awaitable<{ records?: MxRecord[]; trusted?: boolean } | MxRecord[]>;
  geoResolveMx?(domain: string, options?: Record<string, unknown>): Awaitable<MxRecord[]>;
  resolveMx?(domain: string, options?: Record<string, unknown>): Awaitable<MxRecord[]>;
  resolveClassicMx?(domain: string, options?: Record<string, unknown>): Awaitable<MxRecord[]>;
  resolveAddress?(domain: string, options?: Record<string, unknown>): Awaitable<Array<string | { address?: string; family?: number }>>;
  resolveTxt?(domain: string, options?: Record<string, unknown>): Awaitable<string[][] | string[]>;
  probeSmtp?(host: string, user?: string, options?: Record<string, unknown>): Awaitable<boolean>;
  probeTls?(host: string, options?: Record<string, unknown>): Awaitable<boolean>;
}
export interface EmailDomainOptions {
  profile?: ValidationProfile;
  mode?: EmailValidationTier;
  deadlineMs?: number;
  dns?: Record<string, unknown>;
  smtp?: Record<string, unknown>;
  concurrency?: {
    maxSockets?: number;
    maxQueued?: number;
    closeTimeoutMs?: number;
  };
  blacklist?: Record<string, unknown>;
  circuitBreaker?: Record<string, unknown>;
  privacy?: Record<string, unknown>;
  network?: Record<string, unknown>;
  adapters?: EmailNetworkAdapters;
  networkAdapters?: EmailNetworkAdapters;
  [key: string]: unknown;
}
export class EmailDomainValidator {
  constructor(options?: EmailDomainOptions);
  static parse(email: string): { address: string; user: string; domain: string } | null;
  validate(email: string, options?: { tier?: EmailValidationTier; mode?: EmailValidationTier; probe?: boolean; signal?: AbortSignal; deadlineMs?: number }): Promise<EmailValidationResult>;
  resolveMx(domain: string, options?: Record<string, unknown>): Promise<MxRecord[]>;
  hasValidSpf(domain: string, options?: Record<string, unknown>): Promise<boolean>;
  hasDmarc(domain: string, options?: Record<string, unknown>): Promise<boolean>;
  probeSmtp(host: string, user?: string, options?: Record<string, unknown>): Promise<boolean>;
  probeTls(host: string, options?: Record<string, unknown>): Promise<boolean>;
  health(): Record<string, unknown>;
  close(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
}

export class ValidationException<T extends object = Record<string, unknown>> extends Error {
  constructor(result: ValidationResult<T>, options?: { message?: string; status?: number; redirectTo?: string | null });
  code: 'VALIDATION_FAILED';
  status: number;
  result: ValidationResult<T>;
  errors: LegacyValidationErrors;
  redirectTo: string | null;
}

export class FormRequest<T extends object = Record<string, unknown>> {
  constructor(options?: { app?: unknown; request?: unknown; req?: unknown; response?: unknown; res?: unknown; manager?: ValidatorManager; profile?: ValidationProfile });
  app: unknown;
  request: any;
  response: any;
  manager: ValidatorManager;
  authorize(): Awaitable<boolean>;
  rules(): SchemaShape | SchemaDefinition<T>;
  messages(): Record<string, string>;
  attributes(): Record<string, string>;
  validationData(): Record<string, unknown>;
  prepareForValidation(data: Record<string, unknown>): Awaitable<Record<string, unknown> | void>;
  after(result?: ValidationResult<T>): Awaitable<Array<(result: ValidationResult<T>, data: Record<string, unknown>, context: ValidationContextInput) => Awaitable<void>> | void>;
  passedValidation(result?: ValidationResult<T>): Awaitable<void>;
  failedValidation(result: ValidationResult<T>): never;
  failedAuthorization(): never;
  validate(input?: Record<string, unknown>, context?: ValidationContextInput): Promise<ValidationResult<T>>;
  validated(): T;
  safe(): SafeValidatedInput<T> | null;
  errors(): ErrorBag | null;
  result(): ValidationResult<T> | null;
  input<K extends keyof T>(key?: K, fallback?: T[K]): T[K] | T | undefined;
  close(): Promise<void>;
}

export interface ValidationMiddleware extends Function {
  (req: any, res: any, next: () => Awaitable<unknown>): Promise<unknown>;
  close(): Promise<void>;
  manager(): ValidatorManager | null;
}
export type FormRequestConstructor = abstract new (...args: any[]) => FormRequest<any>;
export function createValidationMiddleware(schemaOrRequest: SchemaDefinition<any> | SchemaShape | FormRequestConstructor, options?: ValidatorOptions & Record<string, any>): ValidationMiddleware;
export function attachValidationHelpers<T extends object>(requestPrototype: T, manager?: ValidatorManager): T;
export function sendValidationError(req: any, res: any, result: ValidationResult<any>, options?: Record<string, any>): unknown;
export function createMessageValidationMiddleware(manager: ValidatorManager, schema: SchemaDefinition<any> | SchemaShape, options?: Record<string, any>): (payload: Record<string, unknown>, context?: ValidationContextInput, next?: (validated: Record<string, unknown>, result: ValidationResult<any>) => Awaitable<unknown>) => Promise<unknown>;
export const createWebSocketValidationMiddleware: typeof createMessageValidationMiddleware;
export const createTcpValidationMiddleware: typeof createMessageValidationMiddleware;
export const createUdpValidationMiddleware: typeof createMessageValidationMiddleware;

export class ValidatorFake {
  constructor(options?: { manager?: ValidatorManager; adapters?: Record<string, unknown> });
  manager: ValidatorManager;
  pass<T extends object>(data?: T): this;
  fail(issues?: ValidationIssueInput[]): this;
  validate<S extends SchemaDefinition<any> | SchemaShape>(schema: S, data: Record<string, unknown>, context?: ValidationContextInput, options?: CompileOptions): Promise<ValidationResult<InferSchema<S>>>;
  assertValidated(predicate?: (invocation: Record<string, unknown>) => boolean): void;
  assertNotValidated(): void;
  invocations(): Array<Record<string, unknown>>;
  reset(): this;
  close(): Promise<void>;
}
export class FakeDatabaseAdapter extends ValidationDatabaseAdapter {
  constructor(records?: Record<string, Array<Record<string, unknown>>>);
  records: Map<string, Array<Record<string, unknown>>>;
  queries: DatabaseRuleQuery[];
  reset(): void;
}

export interface CompatibilityComparison {
  ok: boolean;
  missing: Array<{ section: string; name: string }>;
  changed: Array<{ section: string; name: string }>;
  sections: Record<string, { missing: string[]; added: string[] }>;
  baselineVersion: number;
}
export class CompatibilityProbe {
  constructor(api: Record<string, unknown>, expected?: Record<string, unknown>);
  capture(): Record<string, unknown>;
  compare(): CompatibilityComparison;
  assert(): CompatibilityComparison;
}
export const compatibilityManifest: Record<string, unknown>;
export function capturePublicApi(api: Record<string, unknown>): Record<string, unknown>;
export function comparePublicApi(current: Record<string, unknown>, expected?: Record<string, unknown>): CompatibilityComparison;

export function createValidator<S extends SchemaDefinition<any> | SchemaShape>(schema: S, options?: ValidatorOptions): ManagedValidator<InferSchema<S>> & { close(): Promise<void> };

export class ValidatorServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: any);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}
export class ValidatorDoctorCommand { constructor(app: any); signature: string; description: string; handle(): Promise<Record<string, unknown>>; }
export class ValidatorRulesCommand { constructor(app: any); signature: string; description: string; handle(): Promise<Record<string, unknown>>; }
export class ValidatorExplainCommand { constructor(app: any); signature: string; description: string; handle(schema: unknown): Promise<Record<string, unknown>>; }
export class ValidatorBenchCommand { constructor(app: any); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }

export const PROFILE_DEFAULTS: Readonly<Record<ValidationProfile, ValidatorOptions>>;
export const PROFILES: Readonly<{ LEGACY: 'legacy'; STRICT: 'strict'; ENTERPRISE: 'enterprise' }>;
export const PHASES: Readonly<Record<string, number>>;
export const DEFAULT_LIMITS: Readonly<Required<ValidationLimits>>;

export interface RawNodeValidatorApi {
  Validator: typeof Validator;
  SchemaValidator: typeof SchemaValidator;
  EmailDomainValidator: typeof EmailDomainValidator;
  ValidatorManager: typeof ValidatorManager;
  Rule: RuleFactory;
  Schema: SchemaFactory;
  createValidator: typeof createValidator;
  [key: string]: unknown;
}

declare const api: RawNodeValidatorApi;
export default api;
