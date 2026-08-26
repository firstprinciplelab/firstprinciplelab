export interface MockResult<T = unknown> { type: 'return' | 'throw'; value: T }
export interface MockState<TArgs extends unknown[] = unknown[], TResult = unknown> {
  calls: TArgs[];
  contexts: unknown[];
  instances: unknown[];
  results: MockResult<TResult>[];
  invocationCallOrder: number[];
  lastCall?: TArgs;
  name?: string;
}
export interface MockFunction<TArgs extends unknown[] = unknown[], TResult = unknown> {
  (...args: TArgs): TResult;
  readonly mock: MockState<TArgs, TResult>;
  readonly calls?: TArgs[];
  reset?(): this;
  mockName(name: string): this;
  getMockName(): string;
  mockClear(): this;
  mockReset(): this;
  mockRestore(): this;
  mockImplementation(implementation: (...args: TArgs) => TResult): this;
  mockImplementationOnce(implementation: (...args: TArgs) => TResult): this;
  mockReturnValue(value: TResult): this;
  mockReturnValueOnce(value: TResult): this;
  mockResolvedValue(value: Awaited<TResult>): this;
  mockResolvedValueOnce(value: Awaited<TResult>): this;
  mockRejectedValue(value: unknown): this;
  mockRejectedValueOnce(value: unknown): this;
  withImplementation<T>(implementation: (...args: TArgs) => TResult, callback: () => T | Promise<T>): Promise<T>;
}

export interface FakeClock {
  now: number;
  setSystemTime(value: number | Date): this;
  tick(milliseconds?: number): number;
  tickAsync(milliseconds?: number): Promise<number>;
  runAll(): number;
  runAllAsync(): Promise<number>;
  runOnlyPending(): number;
  runOnlyPendingAsync(): Promise<number>;
  clearAllTimers(): void;
  countTimers(): number;
  restore(): boolean;
}

export interface MockFacade {
  fn<TArgs extends unknown[] = unknown[], TResult = unknown>(implementation?: (...args: TArgs) => TResult): MockFunction<TArgs, TResult>;
  spyOn<T extends object, K extends keyof T>(object: T, property: K, accessType?: 'get' | 'set'): MockFunction;
  stub<T extends object, K extends keyof T>(object: T, property: K, value: T[K]): T[K];
  module(specifier: string, factory: unknown): unknown;
  unmock(specifier: string): unknown;
  requireActual<T = unknown>(specifier: string): T;
  importActual<T = unknown>(specifier: string, parent?: string): Promise<T>;
  import<T = unknown>(specifier: string, parent?: string): Promise<T>;
  useFakeTimers(options?: { now?: number | Date; maxCycles?: number; maxLoops?: number }): FakeClock;
  useRealTimers(): void;
  setSystemTime(value: number | Date): this;
  guardNetwork(options?: { allowLoopback?: boolean; allow?: string[] }): unknown;
  clearAllMocks(): void;
  resetAllMocks(): void;
  restoreAllMocks(): void;
}

export declare function createMockFunction<TArgs extends unknown[] = unknown[], TResult = unknown>(implementation?: (...args: TArgs) => TResult): MockFunction<TArgs, TResult>;
export declare const createMock: typeof createMockFunction;
export declare const mock: MockFacade & (<TArgs extends unknown[] = unknown[], TResult = unknown>(implementation?: (...args: TArgs) => TResult) => MockFunction<TArgs, TResult>);
export declare class MockSandbox implements MockFacade {
  constructor(options?: { allowGlobalMutations?: boolean; contextName?: string });
  fn<TArgs extends unknown[] = unknown[], TResult = unknown>(implementation?: (...args: TArgs) => TResult): MockFunction<TArgs, TResult>;
  spyOn<T extends object, K extends keyof T>(object: T, property: K, accessType?: 'get' | 'set'): MockFunction;
  stub<T extends object, K extends keyof T>(object: T, property: K, value: T[K]): T[K];
  module(specifier: string, factory: unknown): unknown;
  unmock(specifier: string): unknown;
  requireActual<T = unknown>(specifier: string): T;
  importActual<T = unknown>(specifier: string, parent?: string): Promise<T>;
  import<T = unknown>(specifier: string, parent?: string): Promise<T>;
  useFakeTimers(options?: { now?: number | Date; maxCycles?: number; maxLoops?: number }): FakeClock;
  useRealTimers(): void;
  setSystemTime(value: number | Date): this;
  guardNetwork(options?: { allowLoopback?: boolean; allow?: string[] }): unknown;
  clearAllMocks(): void;
  resetAllMocks(): void;
  restoreAllMocks(): void;
  dispose(): void;
}
export declare class EnvironmentSandbox {
  constructor(assertMutation?: ((feature: string) => void) | null);
  set(name: string, value: string | undefined): this;
  delete(name: string): this;
  chdir(directory: string): this;
  restore(): void;
}
export declare class NetworkGuard { constructor(options?: { allowLoopback?: boolean; allow?: string[] }); install(): this; restore(): void; dispose(): void }
export declare class FakeClock { constructor(options?: { now?: number | Date; maxCycles?: number; maxLoops?: number }); install(): this }
