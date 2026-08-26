import type { ConfigDiagnostic, ConfigValidationResult, UnknownKeyPolicy } from './core.js';


export interface SchemaDefinition extends Record<string, unknown> {
  type?: string | string[];
  required?: boolean | string[];
  default?: unknown;
  enum?: readonly unknown[];
  properties?: Record<string, SchemaDefinition>;
  shape?: Record<string, SchemaDefinition>;
  items?: SchemaDefinition;
  additionalProperties?: boolean | SchemaDefinition;
  unknownKeys?: UnknownKeyPolicy;
  sensitive?: boolean;
  mutable?: boolean;
  deprecated?: boolean | string;
  validate?: (value: unknown, context?: unknown) => boolean | string | void | Promise<boolean | string | void>;
  transform?: (value: unknown, context?: unknown) => unknown | Promise<unknown>;
}

export interface SchemaCompileOptions {
  unknownKeys?: UnknownKeyPolicy;
  coerce?: boolean;
  maxErrors?: number;
  [key: string]: unknown;
}

export class CompiledSchema {
  readonly schema: SchemaDefinition;
  validate(value: unknown, options?: SchemaCompileOptions): Promise<ConfigValidationResult> | ConfigValidationResult;
  describe(): Record<string, unknown>;
}
export class SchemaCompiler {
  constructor(options?: SchemaCompileOptions);
  compile(schema: SchemaDefinition, options?: SchemaCompileOptions): CompiledSchema;
  clear(): void;
}
export class SchemaRegistry {
  constructor(options?: Record<string, unknown>);
  readonly currentVersion: number;
  define(namespace: string, schema: SchemaDefinition, options?: Record<string, unknown>): this;
  get(namespace: string): unknown;
  remove(namespace: string): boolean;
  entries(): Array<{ namespace: string; schema: unknown; options: Record<string, unknown> }>;
  migrate(fromVersion: number, toVersion: number, migration: Function, options?: Record<string, unknown>): this;
  validate(snapshot: Record<string, unknown>, options?: Record<string, unknown>): Promise<ConfigValidationResult>;
}
export function compileSchema(schema: SchemaDefinition, options?: SchemaCompileOptions): CompiledSchema;
export function validateSchemaSnapshot(snapshot: Record<string, unknown>, schema: SchemaDefinition, options?: SchemaCompileOptions): ConfigValidationResult;
export function schemaContainsFunctions(schema: unknown): boolean;
export function generateTypeDeclarations(registry: SchemaRegistry, options?: Record<string, unknown>): string;

export class SchemaManager {
  constructor(options?: Record<string, unknown>);
  define(namespace: string, schema: SchemaDefinition, options?: Record<string, unknown>): this;
  remove(namespace: string): boolean;
  clear(): this;
  has(namespace: string): boolean;
  entries(): unknown[];
  validate<T extends Record<string, unknown>>(tree: T, options?: Record<string, unknown>): ConfigValidationResult<T>;
  assert<T extends Record<string, unknown>>(tree: T, options?: Record<string, unknown>): T;
}
