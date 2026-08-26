export * from './universal.js';
export * from './manifest.js';
export * from './compatibility.js';
export * from './studio.js';
export * from './transports.js';
export * from './http.js';
export * from './testing.js';
export * from './provider.js';

export type EnterpriseSchemaInput = unknown;
export interface EnterpriseValidationResult<T = Record<string, unknown>> {
  isValid: boolean;
  valid?: boolean;
  errors: Record<string, unknown>;
  issues?: unknown[];
  warnings?: unknown[];
  validated(): T;
  safe(): unknown;
  toJSON(): Record<string, unknown>;
}

export class ValidatorConfiguration {
  constructor(options?: Record<string, unknown>);
  get(path: string, fallback?: unknown): unknown;
  has(path: string): boolean;
  profile(): string;
  toJSON(): Record<string, unknown>;
}
export const PROFILE_DEFAULTS: Readonly<Record<string, unknown>>;

export class ValidatorManager {
  constructor(options?: Record<string, unknown>);
  readonly configuration: ValidatorConfiguration;
  readonly registry: RuleRegistry;
  readonly compiler: SchemaCompiler;
  make<T = Record<string, unknown>>(schema: EnterpriseSchemaInput, options?: Record<string, unknown>): ManagedValidator<T>;
  compile(schema: EnterpriseSchemaInput, options?: Record<string, unknown>): CompiledSchema;
  validate<T = Record<string, unknown>>(schema: EnterpriseSchemaInput, data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): EnterpriseValidationResult<T>;
  validateAsync<T = Record<string, unknown>>(schema: EnterpriseSchemaInput, data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EnterpriseValidationResult<T>>;
  validateMany?<T = Record<string, unknown>>(schema: EnterpriseSchemaInput, records: unknown[], context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EnterpriseValidationResult<T>[]>;
  registerRule(name: string, definition: unknown, options?: Record<string, unknown>): this;
  registerAdapter(name: string, adapter: unknown, options?: Record<string, unknown>): this;
  freeze(): this;
  healthCheck?(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export class ManagedValidator<T = Record<string, unknown>> {
  validate(data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): EnterpriseValidationResult<T>;
  validateAsync(data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<EnterpriseValidationResult<T>>;
  compile(): CompiledSchema;
  close(): Promise<void>;
}
export class RuleRegistry { constructor(options?: Record<string, unknown>); register(name: string, definition: unknown, options?: Record<string, unknown>): this; unregister(name: string): boolean; get(name: string): unknown; has(name: string): boolean; list(): unknown[]; freeze(): this; snapshot(): Record<string, unknown> }
export class RuleBuilder {
  type(type: string): RuleBuilder;
  use(name: string, ...args: unknown[]): RuleBuilder;
  required(value?: boolean): RuleBuilder;
  optional(value?: boolean): RuleBuilder;
  nullable(value?: boolean): RuleBuilder;
  present(value?: boolean): RuleBuilder;
  filled(value?: boolean): RuleBuilder;
  prohibited(value?: boolean): RuleBuilder;
  min(value: number): RuleBuilder;
  max(value: number): RuleBuilder;
  minLength(value: number): RuleBuilder;
  maxLength(value: number): RuleBuilder;
  email(options?: unknown): RuleBuilder;
  url(options?: unknown): RuleBuilder;
  unique(collection: string, column?: string, options?: Record<string, unknown>): RuleBuilder;
  exists(collection: string, column?: string, options?: Record<string, unknown>): RuleBuilder;
  trim(enabled?: boolean): RuleBuilder;
  lowercase(enabled?: boolean): RuleBuilder;
  uppercase(enabled?: boolean): RuleBuilder;
  coerce(options?: unknown): RuleBuilder;
  sensitive(classification?: string | boolean): RuleBuilder;
  meta(values: Record<string, unknown>): RuleBuilder;
  toSchemaRule(): Record<string, unknown>;
}
export class FieldReference { constructor(path: string); path: string }
export const Rule: Record<string, (...args: unknown[]) => RuleBuilder>;
export class SchemaDefinition { [key: string]: unknown; toSchema(): unknown }
export const Schema: Record<string, (...args: unknown[]) => SchemaDefinition>;
export class SchemaCompiler { constructor(options?: Record<string, unknown>); compile(schema: EnterpriseSchemaInput, options?: Record<string, unknown>): CompiledSchema; cacheStats?(): Record<string, unknown> }
export class CompiledSchema { id: string; fields: CompiledField[]; isAsync(): boolean; toJSONSchema(): Record<string, unknown>; toOpenApiSchema(): Record<string, unknown>; describe(): Record<string, unknown> }
export class CompiledField { field: string; type: string; describe(): Record<string, unknown> }
export class ValidationEngine { validate<T = Record<string, unknown>>(compiled: CompiledSchema, input: unknown, context?: unknown, options?: unknown): EnterpriseValidationResult<T>; validateAsync<T = Record<string, unknown>>(compiled: CompiledSchema, input: unknown, context?: unknown, options?: unknown): Promise<EnterpriseValidationResult<T>> }
export class ValidationContext { constructor(values?: Record<string, unknown>); [key: string]: unknown }
export class ValidationResult<T = Record<string, unknown>> implements EnterpriseValidationResult<T> { isValid: boolean; errors: Record<string, unknown>; validated(): T; safe(): unknown; toJSON(): Record<string, unknown> }
export class SafeValidatedInput<T = Record<string, unknown>> { all(): T; only(...paths: string[]): Partial<T>; except(...paths: string[]): Partial<T> }
export class ValidationIssue { constructor(values?: Record<string, unknown>); code: string; message: string; field: string; toJSON(): Record<string, unknown> }
export class ErrorBag { add(field: string, issue: unknown): this; has(field?: string): boolean; first(field?: string): unknown; get(field: string): unknown[]; all(): Record<string, unknown>; toJSON(): Record<string, unknown> }
export class ValidatorMetrics { constructor(options?: Record<string, unknown>); increment(name: string, labels?: Record<string, string>, amount?: number): void; observe(name: string, value: number, labels?: Record<string, string>): void; snapshot(): Record<string, unknown>; prometheus(): string }
export class ValidatorHealth { constructor(options?: Record<string, unknown>); check(options?: Record<string, unknown>): Promise<Record<string, unknown>> | Record<string, unknown> }
export class MessageRegistry { constructor(options?: Record<string, unknown>); get(key: string, locale?: string): string | undefined; register(locale: string, messages: Record<string, string>): this }
export class ValidationWorkerPool { constructor(options?: Record<string, unknown>); run(payload: unknown, options?: Record<string, unknown>): Promise<unknown>; stats(): Record<string, unknown>; close(): Promise<void> }
export class ValidationDatabaseAdapter { unique(...args: unknown[]): Promise<boolean>; exists(...args: unknown[]): Promise<boolean>; uniqueMany(...args: unknown[]): Promise<unknown>; existsMany(...args: unknown[]): Promise<unknown>; health?(): unknown; close?(): Promise<void> }
export class RawMongoValidationAdapter extends ValidationDatabaseAdapter { constructor(options?: Record<string, unknown>); snapshot(): Record<string, unknown> }

export class SchemaValidator { constructor(schema?: Record<string, unknown>, options?: Record<string, unknown>); validate(data?: unknown, options?: Record<string, unknown>): unknown; validateAsync?(data?: unknown, options?: Record<string, unknown>): Promise<unknown> }
export class Validator { static Rule: typeof Rule; static Schema: typeof Schema; static manager(options?: Record<string, unknown>): ValidatorManager; static compile(schema: unknown, options?: Record<string, unknown>): CompiledSchema; static create(schema: unknown, options?: Record<string, unknown>): ManagedValidator; static universal(options?: Record<string, unknown>): UniversalRuntimeLoader; static studio(options?: Record<string, unknown>): import('./studio.js').ValidatorStudioManager; static [key: string]: unknown }
export class EmailDomainValidator { constructor(options?: Record<string, unknown>); validate(email: string, options?: Record<string, unknown>): Promise<unknown>; close(): Promise<void> }
export class UniversalRuntimeLoader { constructor(options?: Record<string, unknown>); ready(): Promise<import('./universal.js').UniversalValidatorManager>; manager(): Promise<import('./universal.js').UniversalValidatorManager>; compile(schema: unknown, options?: Record<string, unknown>): Promise<unknown>; validate(schema: unknown, data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown>; validateAsync(schema: unknown, data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown>; close(): Promise<void>; snapshot(): Record<string, unknown> }
export function createValidator<T = Record<string, unknown>>(schema: EnterpriseSchemaInput, options?: Record<string, unknown>): ManagedValidator<T>;

declare const api: Readonly<Record<string, unknown>> & {
  Validator: typeof Validator;
  SchemaValidator: typeof SchemaValidator;
  EmailDomainValidator: typeof EmailDomainValidator;
  ValidatorManager: typeof ValidatorManager;
  UniversalRuntimeLoader: typeof UniversalRuntimeLoader;
  ValidatorStudioManager: typeof import('./studio.js').ValidatorStudioManager;
};
export default api;
