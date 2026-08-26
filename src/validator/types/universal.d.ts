export type ValidationTarget = 'universal' | 'node' | 'browser' | 'worker' | 'server';
export type ValidationMode = 'local' | 'hybrid' | 'authoritative' | 'progressive';
export type ValidationAuthority = 'local' | 'provisional' | 'authoritative' | 'mixed';
export type ValidationSeverity = 'info' | 'warning' | 'error' | 'critical';
export type UnknownKeyPolicy = 'preserve' | 'strip' | 'error';
export type ValidationCapability =
  | 'portable' | 'browser' | 'node' | 'worker' | 'database'
  | 'network' | 'dom' | 'stream' | 'server-authoritative' | 'client-advisory';

export interface ValidationIssueJSON {
  path: Array<string | number>;
  field: string;
  rule: string;
  ruleVersion: string | null;
  code: string;
  message: string;
  severity: ValidationSeverity;
  status: number;
  origin: string;
  retryable: boolean;
  pending: boolean;
  meta: unknown;
}

export interface ValidationFieldState {
  field?: string;
  path?: Array<string | number>;
  present?: boolean;
  valid?: boolean;
  pending?: boolean;
  errors?: ValidationIssueJSON[];
  warnings?: ValidationIssueJSON[];
  [key: string]: unknown;
}

export interface UniversalValidationResultJSON<T = Record<string, unknown>> {
  resultVersion: number;
  schemaId: string | null;
  schemaVersion: string | null;
  schemaBuildId: string | null;
  revision: number;
  operationId: string | null;
  profile: string;
  target: ValidationTarget;
  mode: ValidationMode;
  authority: ValidationAuthority;
  valid: boolean;
  stale: boolean;
  errors: Record<string, string[] | ValidationIssueJSON[]>;
  issues: ValidationIssueJSON[];
  warnings: ValidationIssueJSON[];
  pending: unknown[];
  validatedData: T;
  sanitizedData?: unknown;
  fieldStates: Record<string, ValidationFieldState>;
  timings: Record<string, number>;
  inputStats: Record<string, number>;
  metadata: Record<string, unknown>;
}

export interface ValidationContext {
  target?: ValidationTarget;
  mode?: ValidationMode;
  signal?: AbortSignal;
  deadlineAt?: number;
  deadlineMs?: number;
  operationId?: string;
  revision?: number;
  locale?: string;
  tenantId?: string;
  teamId?: string;
  requestId?: string;
  adapters?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ValidationOptions {
  target?: ValidationTarget;
  mode?: ValidationMode;
  fieldMask?: string[];
  revision?: number;
  operationId?: string;
  signal?: AbortSignal;
  deadlineMs?: number;
  bail?: boolean | 'field' | 'global';
  authority?: ValidationAuthority;
  [key: string]: unknown;
}

export type RuleInput =
  | string
  | UniversalRuleBuilder
  | UniversalSchemaDefinition
  | Record<string, unknown>
  | [unknown, Record<string, unknown>?]
  | Array<unknown>;

export type SchemaInput =
  | UniversalSchemaDefinition
  | Record<string, RuleInput>
  | { fields: Record<string, RuleInput>; options?: Record<string, unknown> };

export class UniversalFieldReference {
  constructor(path: string);
  readonly path: string;
  readonly $ref: string;
  toJSON(): { $ref: string };
}

export class UniversalRuleBuilder {
  constructor(type?: string, state?: Record<string, unknown>);
  readonly type: string;
  readonly operations: ReadonlyArray<{ name: string; args: readonly unknown[] }>;
  use(name: string, ...args: unknown[]): UniversalRuleBuilder;
  required(): UniversalRuleBuilder;
  present(): UniversalRuleBuilder;
  filled(): UniversalRuleBuilder;
  prohibited(): UniversalRuleBuilder;
  optional(): UniversalRuleBuilder;
  nullable(): UniversalRuleBuilder;
  min(value: number): UniversalRuleBuilder;
  max(value: number): UniversalRuleBuilder;
  between(minimum: number, maximum: number): UniversalRuleBuilder;
  minLength(value: number): UniversalRuleBuilder;
  maxLength(value: number): UniversalRuleBuilder;
  length(value: number): UniversalRuleBuilder;
  regex(pattern: RegExp | string): UniversalRuleBuilder;
  in(...values: unknown[]): UniversalRuleBuilder;
  notIn(...values: unknown[]): UniversalRuleBuilder;
  email(): UniversalRuleBuilder;
  url(...protocols: string[]): UniversalRuleBuilder;
  uuid(): UniversalRuleBuilder;
  ulid(): UniversalRuleBuilder;
  ip(): UniversalRuleBuilder;
  accepted(): UniversalRuleBuilder;
  declined(): UniversalRuleBuilder;
  alpha(): UniversalRuleBuilder;
  alphaNumeric(): UniversalRuleBuilder;
  startsWith(value: string): UniversalRuleBuilder;
  endsWith(value: string): UniversalRuleBuilder;
  contains(value: string): UniversalRuleBuilder;
  finite(): UniversalRuleBuilder;
  multipleOf(value: number): UniversalRuleBuilder;
  literal(value: unknown): UniversalRuleBuilder;
  oneOf(...values: unknown[]): UniversalRuleBuilder;
  distinct(key?: string): UniversalRuleBuilder;
  json(): UniversalRuleBuilder;
  same(path: string | UniversalFieldReference): UniversalRuleBuilder;
  different(path: string | UniversalFieldReference): UniversalRuleBuilder;
  requiredIf(path: string | UniversalFieldReference, value: unknown): UniversalRuleBuilder;
  requiredUnless(path: string | UniversalFieldReference, value: unknown): UniversalRuleBuilder;
  requiredWith(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  requiredWithAll(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  requiredWithout(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  requiredWithoutAll(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  prohibitedIf(path: string | UniversalFieldReference, value: unknown): UniversalRuleBuilder;
  prohibitedUnless(path: string | UniversalFieldReference, value: unknown): UniversalRuleBuilder;
  prohibitedWith(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  prohibitedWithout(...paths: Array<string | UniversalFieldReference>): UniversalRuleBuilder;
  trim(): UniversalRuleBuilder;
  lower(): UniversalRuleBuilder;
  upper(): UniversalRuleBuilder;
  exists(collection: string, field?: string, options?: unknown): UniversalRuleBuilder;
  unique(collection: string, field?: string, ignore?: unknown): UniversalRuleBuilder;
  default(value: unknown): UniversalRuleBuilder;
  coerce(value?: boolean | string): UniversalRuleBuilder;
  bail(value?: boolean): UniversalRuleBuilder;
  sensitive(value?: boolean): UniversalRuleBuilder;
  items(rule: RuleInput): UniversalRuleBuilder;
  schema(schema: SchemaInput): UniversalRuleBuilder;
  message(rule: string, message?: string): UniversalRuleBuilder;
  describe(description: string): UniversalRuleBuilder;
  meta(values?: Record<string, unknown>): UniversalRuleBuilder;
  toSchemaRule(): Record<string, unknown>;
  toJSON(): Record<string, unknown>;
}

export const Rule: Readonly<{
  literal(value: unknown): UniversalRuleBuilder;
  enum(...values: unknown[]): UniversalRuleBuilder;
  any(): UniversalRuleBuilder;
  string(): UniversalRuleBuilder;
  number(): UniversalRuleBuilder;
  integer(): UniversalRuleBuilder;
  boolean(): UniversalRuleBuilder;
  bigint(): UniversalRuleBuilder;
  date(): UniversalRuleBuilder;
  array(items?: RuleInput): UniversalRuleBuilder;
  object(schema?: SchemaInput): UniversalRuleBuilder;
  buffer(): UniversalRuleBuilder;
  null(): UniversalRuleBuilder;
  ref(path: string): UniversalFieldReference;
  custom(name: string, ...args: unknown[]): UniversalRuleBuilder;
}>;

export class UniversalSchemaDefinition {
  constructor(fields?: Record<string, RuleInput>, options?: Record<string, unknown>);
  readonly fields: Readonly<Record<string, RuleInput>>;
  readonly options: Readonly<Record<string, unknown>>;
  unknownKeys(policy: UnknownKeyPolicy): UniversalSchemaDefinition;
  stripUnknown(): UniversalSchemaDefinition;
  passthrough(): UniversalSchemaDefinition;
  strict(): UniversalSchemaDefinition;
  id(value: string): UniversalSchemaDefinition;
  version(value: string | number): UniversalSchemaDefinition;
  describe(value: string): UniversalSchemaDefinition;
  coerce(value?: boolean): UniversalSchemaDefinition;
  refine(callback: (...args: unknown[]) => unknown, options?: Record<string, unknown>): UniversalSchemaDefinition;
  transform(callback: (...args: unknown[]) => unknown): UniversalSchemaDefinition;
  extend(fields?: Record<string, RuleInput>): UniversalSchemaDefinition;
  merge(schema: SchemaInput): UniversalSchemaDefinition;
  pick(...names: string[]): UniversalSchemaDefinition;
  omit(...names: string[]): UniversalSchemaDefinition;
  partial(...names: string[]): UniversalSchemaDefinition;
  withOptions(options?: Record<string, unknown>): UniversalSchemaDefinition;
  toSchema(): { fields: Record<string, RuleInput>; options: Record<string, unknown> };
  toJSON(): { fields: Record<string, RuleInput>; options: Record<string, unknown> };
}

export const Schema: Readonly<{
  object(fields?: Record<string, RuleInput>, options?: Record<string, unknown>): UniversalSchemaDefinition;
}>;

export interface UniversalRuleDefinition {
  name?: string;
  version?: string;
  phase?: string;
  targets?: ValidationTarget[];
  capabilities?: ValidationCapability[];
  async?: boolean;
  workerSafe?: boolean;
  deterministic?: boolean;
  sideEffect?: boolean;
  cacheable?: boolean;
  batchable?: boolean;
  sensitive?: boolean;
  code?: string;
  status?: number;
  severity?: ValidationSeverity;
  message?: string;
  validate?: (...args: unknown[]) => unknown;
  normalize?: (...args: unknown[]) => unknown;
  transform?: (...args: unknown[]) => unknown;
  [key: string]: unknown;
}

export class UniversalRuleRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, definition: UniversalRuleDefinition | ((...args: unknown[]) => unknown), options?: { replace?: boolean }): this;
  unregister(name: string): boolean;
  get(name: string): Readonly<UniversalRuleDefinition> | null;
  has(name: string): boolean;
  list(options?: Record<string, unknown>): ReadonlyArray<Readonly<UniversalRuleDefinition>>;
  freeze(): this;
  snapshot(): Record<string, unknown>;
}

export class UniversalValidationIssue {
  constructor(values?: Partial<ValidationIssueJSON> & Record<string, unknown>);
  readonly field: string;
  readonly code: string;
  readonly message: string;
  readonly severity: ValidationSeverity;
  readonly pending: boolean;
  toJSON(): ValidationIssueJSON;
}

export class UniversalErrorBag {
  constructor(issues?: Array<UniversalValidationIssue | Partial<ValidationIssueJSON>>);
  add(issue: UniversalValidationIssue | Partial<ValidationIssueJSON>): this;
  has(field?: string | null): boolean;
  first(field?: string | null): UniversalValidationIssue | null;
  get(field: string): UniversalValidationIssue[];
  all(): UniversalValidationIssue[];
  count(severity?: ValidationSeverity | null): number;
  toObject(options?: { messagesOnly?: boolean }): Record<string, unknown[]>;
  toJSON(): ValidationIssueJSON[];
}

export class UniversalValidationResult<T = Record<string, unknown>> {
  readonly isValid: boolean;
  readonly errors: Record<string, string[]>;
  readonly issues: UniversalValidationIssue[];
  readonly warnings: UniversalValidationIssue[];
  readonly pending: unknown[];
  readonly fieldStates: Record<string, ValidationFieldState>;
  readonly authority: ValidationAuthority;
  readonly stale: boolean;
  passes(): boolean;
  fails(): boolean;
  validated(): T;
  safe(): { all(): T; only(...paths: string[]): Partial<T>; except(...paths: string[]): Partial<T> };
  toProblemDetails(options?: Record<string, unknown>): Record<string, unknown>;
  toJSON(): UniversalValidationResultJSON<T>;
}

export class UniversalCompiledField {
  readonly field: string;
  readonly type: string;
  readonly operations: readonly unknown[];
  readonly dependencies: readonly string[];
  describe(): Record<string, unknown>;
}

export class UniversalCompiledSchema {
  readonly id: string;
  readonly version: string;
  readonly buildId: string;
  readonly target: ValidationTarget;
  readonly fields: readonly UniversalCompiledField[];
  readonly async: boolean;
  readonly workerSafe: boolean;
  readonly portable: boolean;
  isAsync(): boolean;
  get(field: string): UniversalCompiledField | null;
  affected(paths?: string[]): string[];
  describe(): Record<string, unknown>;
  toManifest(options?: Record<string, unknown>): Record<string, unknown>;
  toJSONSchema(): Record<string, unknown>;
  toOpenApiSchema(): Record<string, unknown>;
  toJSON(): Record<string, unknown>;
}

export class UniversalSchemaCompiler {
  constructor(options?: Record<string, unknown>);
  compile(schema: SchemaInput, overrides?: Record<string, unknown>): UniversalCompiledSchema;
  compileManifest(manifest: Record<string, unknown>, overrides?: Record<string, unknown>): UniversalCompiledSchema;
}

export class UniversalValidationScheduler {
  constructor(options?: Record<string, unknown>);
  run<T>(task: () => T | Promise<T>, options?: Record<string, unknown>): Promise<T>;
  snapshot(): Record<string, unknown>;
  close(reason?: unknown): void;
}

export class UniversalInputGuard {
  constructor(options?: Record<string, unknown>);
  inspect<T>(input: T, options?: Record<string, unknown>): { value: T; stats: Record<string, number>; warnings: unknown[] };
}

export class UniversalValidationEngine {
  constructor(options?: Record<string, unknown>);
  validate<T = Record<string, unknown>>(compiled: UniversalCompiledSchema, input: unknown, context?: ValidationContext, options?: ValidationOptions): UniversalValidationResult<T>;
  validateAsync<T = Record<string, unknown>>(compiled: UniversalCompiledSchema, input: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
}

export class UniversalManagedValidator<T = Record<string, unknown>> {
  validate(input: unknown, context?: ValidationContext, options?: ValidationOptions): UniversalValidationResult<T>;
  validateAsync(input: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  compile(): UniversalCompiledSchema;
  manifest(options?: Record<string, unknown>): Record<string, unknown>;
  close?(): Promise<void>;
}

export class UniversalValidatorManager {
  constructor(options?: Record<string, unknown>);
  compile(schema: SchemaInput, options?: Record<string, unknown>): UniversalCompiledSchema;
  make<T = Record<string, unknown>>(schema: SchemaInput, options?: Record<string, unknown>): UniversalManagedValidator<T>;
  validate<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): UniversalValidationResult<T>;
  validateAsync<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  validateAt<T = Record<string, unknown>>(schema: SchemaInput, path: string, value: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  validateChanged<T = Record<string, unknown>>(schema: SchemaInput, previous: unknown, next: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  manifest(schema: SchemaInput, options?: Record<string, unknown>): Record<string, unknown>;
  registerRule(name: string, definition: UniversalRuleDefinition, options?: Record<string, unknown>): unknown;
  unregisterRule(name: string): boolean;
  registerAdapter(name: string, adapter: unknown): this;
  adapter(name: string): unknown;
  context(input?: ValidationContext): ValidationContext;
  cacheStats(): Record<string, number>;
  snapshot(): Record<string, unknown>;
  freeze(): this;
  close(): Promise<void>;
}

export function createUniversalValidator<T = Record<string, unknown>>(schema: SchemaInput, options?: Record<string, unknown>): UniversalManagedValidator<T>;
export function iterateWildcardPaths(data: unknown, template: string, options?: Record<string, unknown>): Generator<Array<string | number>>;
export function expandWildcardPaths(data: unknown, template: string, options?: Record<string, unknown>): Array<Array<string | number>>;

export const UniversalValidator: Readonly<{
  manager(options?: Record<string, unknown>): UniversalValidatorManager;
  compile(schema: SchemaInput, options?: Record<string, unknown>): UniversalCompiledSchema;
  validate<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): UniversalValidationResult<T>;
  validateAsync<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  Rule: typeof Rule;
  Schema: typeof Schema;
}>;

export default UniversalValidator;
