import type { Pipeline, SupportManager } from './index.d.ts';
export class FakeContainer {
  constructor(values?: Record<string, unknown>);
  instance(key: unknown, value: unknown): unknown;
  bind(key: unknown, factory: Function): this;
  singleton(key: unknown, factory: Function): this;
  alias(alias: unknown, target: unknown): this;
  resolve<T = unknown>(key: unknown): T;
  tryResolve<T = unknown>(key: unknown, fallback?: T): T;
}
export function createSupportTestApplication(values?: Record<string, unknown>, options?: Record<string, unknown>): { app: unknown; container: FakeContainer; manager: SupportManager };
export function withSupportTestApplication<T>(values: Record<string, unknown>, callback: Function, options?: Record<string, unknown>): Promise<T>;
export function facadeFake(facade: unknown, value: unknown, callback?: Function | null, options?: Record<string, unknown>): unknown;
export function createPipelineHarness(pipes?: unknown[], options?: Record<string, unknown>): { pipeline: Pipeline; run(passable: unknown, destination?: Function): Promise<unknown>; explain(destination?: Function): unknown };
