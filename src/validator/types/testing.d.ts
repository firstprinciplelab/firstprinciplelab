export class ValidatorFake {
  constructor(options?: Record<string, unknown>);
  validate(data: unknown, rules?: unknown, options?: Record<string, unknown>): unknown;
  validateAsync(data: unknown, rules?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  assertValidated(field?: string): this;
  assertFailed(field?: string): this;
  calls(): unknown[];
  reset(): this;
}
export class FakeDatabaseAdapter {
  constructor(options?: Record<string, unknown>);
  unique(...args: unknown[]): Promise<boolean>;
  exists(...args: unknown[]): Promise<boolean>;
  uniqueMany(...args: unknown[]): Promise<unknown>;
  existsMany(...args: unknown[]): Promise<unknown>;
  calls(): unknown[];
  reset(): this;
}
