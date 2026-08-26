import type { SchemaInput } from './universal.js';
import type { ValidatorManifestManager } from './manifest.js';
import type { ValidatorCompatibilityLab } from './compatibility.js';

export class ValidationSchemaDefinition {
  static id: string | null;
  static version: string;
  static schema: SchemaInput;
  static describe(): Readonly<Record<string, unknown>>;
}
export class ValidationStoryDefinition {
  static id: string | null;
  static schema: string | null;
  static data: Record<string, unknown>;
  static context: Record<string, unknown>;
  static expected: Record<string, unknown>;
  static describe(): Readonly<Record<string, unknown>>;
}
export class ValidationRuleDefinition {
  static id: string | null;
  static version: string;
  static rule: Record<string, unknown>;
  static describe(): Readonly<Record<string, unknown>>;
}
export class ValidationDefinitionRegistry {
  constructor(options?: Record<string, unknown>);
  register(input: unknown, options?: { replace?: boolean }): unknown;
  unregister(kind: string, id: string): boolean;
  get(id: string, kind?: string | null): unknown;
  all(kind?: string | null): unknown[];
  schemas(): unknown[];
  rules(): unknown[];
  stories(): unknown[];
  discover(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}
export class ValidationDependencyAnalyzer { analyze(input?: Record<string, unknown>): Record<string, unknown> }
export class ValidationCapabilityAnalyzer { analyze(input?: Record<string, unknown>): Record<string, unknown> }
export class ValidationSecurityAnalyzer { analyze(input?: Record<string, unknown>): Record<string, unknown> }
export class ValidationPerformanceAnalyzer { analyze(input?: Record<string, unknown>): Record<string, unknown> }
export class ValidatorStudioGenerator {
  constructor(options?: Record<string, unknown>);
  schema(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  rule(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  story(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class ValidatorStudioServer {
  constructor(options?: Record<string, unknown>);
  start(options?: Record<string, unknown>): Promise<{ host: string; port: number; token: string; url: string }>;
  address(): { host: string; port: number; token: string; url: string } | null;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class ValidatorStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly registry: ValidationDefinitionRegistry;
  readonly manifest: ValidatorManifestManager;
  readonly compatibility: ValidatorCompatibilityLab;
  initialize(options?: Record<string, unknown>): Promise<this>;
  ready(options?: Record<string, unknown>): Promise<this>;
  registerSchema(input: unknown, options?: Record<string, unknown>): unknown;
  registerRule(input: unknown, options?: Record<string, unknown>): unknown;
  registerStory(input: unknown, options?: Record<string, unknown>): unknown;
  schema(id: string): unknown;
  story(id: string): unknown;
  rule(id: string): unknown;
  validate(schema: string | SchemaInput, data: unknown, options?: Record<string, unknown>): Promise<unknown>;
  runStory(id: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  analyze(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  trace(schema: string | SchemaInput, data: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  parity(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  startServer(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export function createValidatorStudioCommands(studio: ValidatorStudioManager, app?: unknown): unknown[];
