import type { SchemaInput, UniversalCompiledSchema } from './universal.js';

export interface ValidatorManifestIssue { code: string; severity: string; message?: string; [key: string]: unknown }
export interface ValidatorSchemaManifest {
  schemaVersion: number;
  id: string;
  version: string;
  buildId: string;
  target: string;
  fields: unknown[];
  capabilities?: string[];
  bytes?: number;
  [key: string]: unknown;
}
export interface ValidatorRegistryManifest {
  schemaVersion: number;
  buildId: string;
  schemas: ValidatorSchemaManifest[];
  bytes: number;
  [key: string]: unknown;
}

export const PORTABLE_RULES: ReadonlySet<string>;
export const DATABASE_RULES: ReadonlySet<string>;
export const NETWORK_RULES: ReadonlySet<string>;
export function classifyRule(operation?: Record<string, unknown>): Record<string, unknown>;

export class ValidatorManifestCompiler {
  constructor(options?: Record<string, unknown>);
  compileSchema(id: string, schema: unknown | UniversalCompiledSchema, options?: Record<string, unknown>): ValidatorSchemaManifest;
  compileRegistry(entries?: Array<{ id: string; schema: unknown; options?: Record<string, unknown>; metadata?: Record<string, unknown> }>, options?: Record<string, unknown>): ValidatorRegistryManifest;
}
export class ValidatorManifestValidator {
  constructor(options?: Record<string, unknown>);
  validate(manifest: unknown): { ok: boolean; issues: ValidatorManifestIssue[]; stats?: Record<string, number> };
}
export class ValidatorManifestManager {
  constructor(options?: Record<string, unknown>);
  readonly schemas: Map<string, unknown>;
  register(id: string, schema: unknown, options?: { replace?: boolean; metadata?: Record<string, unknown>; [key: string]: unknown }): this;
  unregister(id: string): boolean;
  has(id: string): boolean;
  get(id: string): unknown;
  list(): Array<{ id: string; metadata: Record<string, unknown>; options: Record<string, unknown> }>;
  build(options?: Record<string, unknown>): ValidatorRegistryManifest | ValidatorSchemaManifest;
  write(manifest?: ValidatorRegistryManifest | ValidatorSchemaManifest | null, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  load(options?: Record<string, unknown>): Promise<ValidatorRegistryManifest | ValidatorSchemaManifest | null>;
  verify(options?: Record<string, unknown>): Promise<{ ok: boolean; issues: ValidatorManifestIssue[]; [key: string]: unknown }>;
  diff(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}
