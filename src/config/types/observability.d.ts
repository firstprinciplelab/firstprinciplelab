export interface ConfigMetricSnapshot {
  counters: Record<string, number>;
  gauges: Record<string, number>;
  histograms: Record<string, unknown>;
}
export class ConfigMetrics {
  constructor(options?: Record<string, unknown>);
  readonly enabled: boolean;
  inc(name: string, labels?: Record<string, unknown>, amount?: number): number;
  gauge(name: string, labels: Record<string, unknown> | undefined, value: number): number;
  observe(name: string, labels: Record<string, unknown> | undefined, value: number): number;
  timer(name: string, labels?: Record<string, unknown>): () => number;
  snapshot(): ConfigMetricSnapshot;
  prometheus(prefix?: string): string;
}
export class Diagnostics {
  constructor(options?: Record<string, unknown>);
  add(level: string, code: string, message: string, details?: unknown): unknown;
  error(error: unknown, context?: Record<string, unknown>): unknown;
  list(options?: Record<string, unknown>): unknown[];
  snapshot(): Record<string, unknown>;
  clear(): void;
}
