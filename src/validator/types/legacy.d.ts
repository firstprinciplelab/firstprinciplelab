export type LegacyRules = Record<string, unknown>;
export default class SchemaValidator {
  constructor(schema?: LegacyRules, options?: Record<string, unknown>);
  validate(data?: unknown, options?: Record<string, unknown>): unknown;
  validateAsync?(data?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  validatePartial?(data?: unknown, fields?: string[], options?: Record<string, unknown>): unknown;
  sanitize?(data?: unknown): unknown;
  errors?: Record<string, unknown>;
  static plugin?(name: string, callback: (...args: unknown[]) => unknown): typeof SchemaValidator;
}
export class Validator {
  static [key: string]: unknown;
}
