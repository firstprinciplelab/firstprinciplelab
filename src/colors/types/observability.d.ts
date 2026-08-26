export interface HistogramSnapshot {
  count: number;
  sum: number;
  min: number;
  max: number;
  avg: number;
}

export interface ColorsMetricsSnapshot {
  colors_apply_total: number;
  colors_degrade_total: Record<string, number>;
  colors_strip_bytes_total: number;
  colors_visible_length_total: number;
  colors_link_total: { enabled: number; disabled: number };
  colors_errors_total: Record<string, number>;
  counters: Record<string, number>;
  gauges: Record<string, number>;
  histograms: Record<string, HistogramSnapshot>;
  uptime_ms: number;
}

export class ColorsMetrics {
  constructor(options?: { enabled?: boolean; prefix?: string; historyLimit?: number });
  readonly enabled: boolean;
  readonly prefix: string;
  increment(name: string, value?: number, labels?: Record<string, unknown> | null): number;
  inc(name: string, labels?: Record<string, unknown> | null, value?: number): number;
  gauge(name: string, value: number, labels?: Record<string, unknown> | null): number;
  addGauge(name: string, delta?: number, labels?: Record<string, unknown> | null): number;
  observe(name: string, value: number, labels?: Record<string, unknown> | null): unknown;
  timer(name: string, labels?: Record<string, unknown> | null): () => number;
  recordApply(level: number, bytes?: number): void;
  recordDegrade(from: number, to: number): void;
  recordStrip(bytes: number): void;
  recordVisibleLength(columns: number): void;
  recordLink(enabled: boolean): void;
  recordError(error: unknown, where?: string): void;
  snapshot(): ColorsMetricsSnapshot;
  reset(): void;
  toPrometheus(options?: { prefix?: string }): string;
  prometheus(options?: { prefix?: string }): string;
}

export interface ColorsHealthSnapshot {
  ok: boolean;
  profile: string;
  capabilities: Record<string, unknown>;
  plugins: unknown[];
  activeTheme: string | null;
  terminal: Record<string, unknown> | null;
  metrics: ColorsMetricsSnapshot;
  issues: Array<Record<string, unknown>>;
}

export class ColorsHealth {
  constructor(runtime: unknown);
  snapshot(): ColorsHealthSnapshot;
}

export function formatPrometheus(snapshot?: ColorsMetricsSnapshot | Record<string, unknown>, options?: { prefix?: string }): string;
