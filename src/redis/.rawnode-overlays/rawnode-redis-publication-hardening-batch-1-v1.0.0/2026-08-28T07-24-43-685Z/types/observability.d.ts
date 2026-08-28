export class RedisContext {
  run<T>(context: Record<string, unknown>, fn: (...args: any[]) => T, ...args: any[]): T;
  enter(context: Record<string, unknown>): Readonly<Record<string, unknown>>;
  get(): Readonly<Record<string, unknown>> | null;
  bind<T extends (...args: any[]) => any>(fn: T, context?: Record<string, unknown> | null): T;
}
export const redisContext: RedisContext;
export class RedisMetrics {
  constructor(options?: Record<string, unknown>);
  inc(name: string, value?: number | Record<string, unknown>, labels?: Record<string, unknown>): number;
  set(name: string, value: number, labels?: Record<string, unknown>): number;
  add(name: string, value: number, labels?: Record<string, unknown>): number;
  observe(name: string, value: number, labels?: Record<string, unknown>, buckets?: number[]): void;
  startTimer(name: string, labels?: Record<string, unknown>): (extraLabels?: Record<string, unknown>) => number;
  snapshot(): Record<string, unknown>;
  reset(): void;
}
export class FlightRecorder {
  constructor(options?: Record<string, unknown>);
  record(type: string, payload?: unknown): unknown;
  recent(limit?: number): unknown[];
  snapshot(): Record<string, unknown>;
  clear(): void;
}
export class RedisObservability {
  constructor(options?: Record<string, unknown>);
  run<T>(context: Record<string, unknown>, fn: () => T): T;
  current(): Record<string, unknown> | null;
  record(type: string, payload?: Record<string, unknown>): void;
  snapshot(): Record<string, unknown>;
  prometheus(): string;
}
export class RedisHealth {
  constructor(client: import('./index.js').RedisClient, options?: Record<string, unknown>);
  liveness(): Record<string, unknown>; readiness(): Record<string, unknown>; dependency(): Record<string, unknown>; pressure(): Record<string, unknown>; snapshot(): Record<string, unknown>;
}
export function formatPrometheus(snapshot: Record<string, unknown>): string;
