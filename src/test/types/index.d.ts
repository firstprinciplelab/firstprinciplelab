export * from './config.js';
export * from './matchers.js';
export * from './fixtures.js';
export * from './mocking.js';
export * from './harness.js';
export * from './reporters.js';
export * from './coverage.js';

import type { RawNodeTestConfig, Duration } from './config.js';
import type { TestContext, FixtureFactory, FixtureOptions } from './fixtures.js';
import type { ExpectStatic } from './matchers.js';
import type { MockFacade, MockFunction } from './mocking.js';

export interface TestOptions {
  mode?: 'normal' | 'only' | 'skip' | 'todo';
  tags?: string[];
  meta?: Record<string, unknown>;
  concurrent?: boolean;
  expectedFailure?: boolean;
  timeout?: Duration;
  retries?: number;
  retryDelay?: Duration;
  retryBackoff?: number;
  fixtures?: string[];
}
export interface SuiteOptions { mode?: 'normal' | 'only' | 'skip' | 'todo'; tags?: string[]; meta?: Record<string, unknown> }
export interface HookOptions { timeout?: Duration }
export type TestHandler<Fixtures extends Record<string, unknown> = Record<string, unknown>> = (context: TestContext<Fixtures>) => unknown | Promise<unknown>;
export type SuiteDeclaration = () => void;

export interface TestBuilder {
  tag(...tags: Array<string | string[]>): this;
  timeout(value: Duration): this;
  retry(count: number, options?: { delay?: Duration; backoff?: number }): this;
  concurrent(): this;
  sequential(): this;
  fails(value?: boolean): this;
  using(...fixtures: Array<string | string[]>): this;
  meta(value: Record<string, unknown>): this;
  only(): this;
  skip(): this;
  todo(): this;
  register(): this;
}

export interface Describe {
  (name: string, declaration: SuiteDeclaration, options?: SuiteOptions): unknown;
  only(name: string, declaration: SuiteDeclaration, options?: SuiteOptions): unknown;
  skip(name: string, declaration: SuiteDeclaration, options?: SuiteOptions): unknown;
  todo(name: string, declaration?: SuiteDeclaration, options?: SuiteOptions): unknown;
  each(rows: Iterable<unknown>): (name: string, declaration: (...row: unknown[]) => void, options?: SuiteOptions) => unknown[];
}
export interface Test {
  <Fixtures extends Record<string, unknown> = Record<string, unknown>>(name: string, handler: TestHandler<Fixtures>, options?: TestOptions): unknown;
  only: Test;
  skip: Test;
  todo(name: string, options?: TestOptions): unknown;
  concurrent: Test;
  sequential: Test;
  fails: Test;
  skipIf(condition: unknown): Test;
  runIf(condition: unknown): Test;
  each(rows: Iterable<unknown>): (name: string, handler: (...args: unknown[]) => unknown, options?: TestOptions) => unknown[];
  case(name: string, handler: TestHandler, options?: TestOptions): TestBuilder;
}
export type Hook = (handler: (context: TestContext) => unknown | Promise<unknown>, options?: HookOptions) => unknown;
export type Fixture = <T = unknown>(name: string, factory: FixtureFactory<T>, options?: FixtureOptions) => unknown;

export declare const describe: Describe;
export declare const suite: Describe;
export declare const test: Test;
export declare const it: Test;
export declare const beforeAll: Hook;
export declare const afterAll: Hook;
export declare const beforeEach: Hook;
export declare const afterEach: Hook;
export declare const fixture: Fixture;
export declare const each: Test['each'];
export declare const expect: ExpectStatic;
export interface StrictAssert {
  (value: unknown, message?: string | Error): asserts value;
  ok(value: unknown, message?: string | Error): asserts value;
  equal(actual: unknown, expected: unknown, message?: string | Error): void;
  notEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  strictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  deepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notDeepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  deepStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notDeepStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  throws(block: () => unknown, expected?: unknown, message?: string): void;
  doesNotThrow(block: () => unknown, expected?: unknown, message?: string): void;
  rejects(block: Promise<unknown> | (() => Promise<unknown>), expected?: unknown, message?: string): Promise<void>;
  doesNotReject(block: Promise<unknown> | (() => Promise<unknown>), expected?: unknown, message?: string): Promise<void>;
  fail(message?: string | Error): never;
}
export declare const assert: StrictAssert;
export declare const mock: MockFacade & (<TArgs extends unknown[] = unknown[], TResult = unknown>(implementation?: (...args: TArgs) => TResult) => MockFunction<TArgs, TResult>);
export declare const colors: ((value: unknown, options?: { forceLevel?: number; level?: number }) => string) & Record<string, unknown>;
export declare function mockModule(specifier: string, factory: unknown): unknown;
export declare function stubTimers(options?: { now?: number | Date; maxLoops?: number }): import('./mocking.js').FakeClock;
export declare function toMatchSnapshot(value: unknown, name?: string): void;

export interface RunSummary {
  schemaVersion: number;
  success: boolean;
  exitCode: number;
  seed: string;
  shard: { index: number; total: number } | null;
  durationMs: number;
  interrupted: boolean;
  tests: { total: number; passed: number; failed: number; skipped: number; todo: number; flaky: number; expectedFailures: number };
  files: { total: number; passed: number; failed: number; skipped: number; crashed: number };
  snapshots: { matched: number; added: number; updated: number; failed: number; pruned: number };
  workers: { started: number; crashed: number; restarted: number };
  reporters: { failed: number };
  failures: unknown[];
  coverage?: unknown;
}
export interface RunOptions {
  cwd?: string;
  config?: RawNodeTestConfig;
  configFile?: string;
  overrides?: RawNodeTestConfig;
  files?: string[];
  [key: string]: unknown;
}
export declare class TestApplication {
  static create(options?: RunOptions): Promise<TestApplication>;
  readonly config: Readonly<RawNodeTestConfig>;
  readonly context: unknown;
  readonly metrics: unknown;
  boot(): Promise<this>;
  run(options?: RunOptions): Promise<RunSummary>;
  abort(reason?: unknown): boolean;
  close(): Promise<void>;
}
export declare function run(options?: RunOptions): Promise<RunSummary>;
export declare function runRegistered(options?: RunOptions & { registry?: unknown }): Promise<RunSummary>;
export declare function benchmark(options?: Record<string, unknown>): Promise<unknown>;
export declare function generateDetailedCoverageReport(input?: unknown, options?: Record<string, unknown>): Promise<string | object>;
export declare function generateLCOVReport(input?: unknown, options?: Record<string, unknown>): Promise<string>;
export declare const RESULT_PROTOCOL_VERSION: number;

export { expect as default };
