export interface TestMetadata {
  id: string;
  name: string;
  path: string[];
  tags: string[];
  timeout: number;
  retries: number;
  concurrent: boolean;
}

export interface TestContext<Fixtures extends Record<string, unknown> = Record<string, unknown>> {
  readonly signal: AbortSignal;
  readonly attempt: number;
  readonly seed: string;
  readonly project: string;
  readonly file: string;
  readonly test: TestMetadata;
  readonly mock: import('./mocking.js').MockFacade;
  readonly fixtures: Fixtures;
  use<K extends keyof Fixtures>(name: K): Promise<Fixtures[K]>;
  use<T = unknown>(name: string): Promise<T>;
  cleanup(handler: () => unknown | Promise<unknown>): void;
  skip(reason?: string): never;
  fail(message?: string): never;
  log(level: string, ...args: unknown[]): void;
  attach(name: string, value: unknown, options?: { mimeType?: string; fileName?: string; [key: string]: unknown }): void;
  step<T>(name: string, handler: (context: TestContext<Fixtures>) => T | Promise<T>): Promise<T>;
}

export type FixtureFactory<T = unknown, Fixtures extends Record<string, unknown> = Record<string, unknown>> =
  (context: TestContext<Fixtures> & { dependencies?: Record<string, unknown> }) => T | Promise<T> | (() => unknown | Promise<unknown>) | { value: T; dispose?: () => unknown | Promise<unknown> };

export interface FixtureOptions {
  dependencies?: string[];
  deps?: string[];
  scope?: 'run' | 'file' | 'suite' | 'test';
  timeout?: import('./config.js').Duration;
  automatic?: boolean;
  auto?: boolean;
  override?: boolean;
}
