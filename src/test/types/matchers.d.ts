export interface AsymmetricMatcher {
  asymmetricMatch(value: unknown): boolean;
  toString(): string;
}

export interface Matchers<R = void> {
  not: Matchers<R>;
  resolves: Matchers<Promise<void>>;
  rejects: Matchers<Promise<void>>;
  toBe(expected: unknown): R;
  toEqual(expected: unknown): R;
  toStrictEqual(expected: unknown): R;
  toMatchObject(expected: object): R;
  toBeTruthy(): R;
  toBeFalsy(): R;
  toBeNull(): R;
  toBeUndefined(): R;
  toBeDefined(): R;
  toBeNaN(): R;
  toBeInstanceOf(expected: Function): R;
  toBeGreaterThan(expected: number | bigint): R;
  toBeGreaterThanOrEqual(expected: number | bigint): R;
  toBeLessThan(expected: number | bigint): R;
  toBeLessThanOrEqual(expected: number | bigint): R;
  toBeCloseTo(expected: number, digits?: number): R;
  toMatch(expected: string | RegExp): R;
  toContain(expected: unknown): R;
  toContainEqual(expected: unknown): R;
  toHaveLength(expected: number): R;
  toHaveProperty(path: string | string[], expected?: unknown): R;
  toThrow(expected?: string | RegExp | Function | object): R;
  toHaveBeenCalled(): R;
  toHaveBeenCalledTimes(expected: number): R;
  toHaveBeenCalledWith(...expected: unknown[]): R;
  toHaveBeenLastCalledWith(...expected: unknown[]): R;
  toHaveReturned(): R;
  toHaveReturnedWith(expected: unknown): R;
  toMatchSnapshot(name?: string): R;
  toMatchInlineSnapshot(expected: string): R;
  [matcher: string]: unknown;
}

export interface ExpectStatic {
  <T = unknown>(actual: T): Matchers;
  soft<T = unknown>(actual: T): Matchers;
  extend(matchers: Record<string, (actual: unknown, ...expected: unknown[]) => boolean | { pass: boolean; message?: () => string } | Promise<boolean | { pass: boolean; message?: () => string }>>): void;
  assertions(count: number): void;
  hasAssertions(): void;
  any(constructor: Function): AsymmetricMatcher;
  anything(): AsymmetricMatcher;
  objectContaining(value: object): AsymmetricMatcher;
  arrayContaining(value: unknown[]): AsymmetricMatcher;
  stringContaining(value: string): AsymmetricMatcher;
  stringMatching(value: string | RegExp): AsymmetricMatcher;
  closeTo(value: number, precision?: number): AsymmetricMatcher;
  not: Omit<ExpectStatic, 'not' | 'soft' | 'extend' | 'assertions' | 'hasAssertions'>;
}
