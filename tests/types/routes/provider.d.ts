export type RouteProviderState =
  | 'registered'
  | 'initializing'
  | 'standby'
  | 'booting'
  | 'loading'
  | 'compiling'
  | 'ready'
  | 'degraded'
  | 'reloading'
  | 'draining'
  | 'closing'
  | 'closed'
  | 'disabled'
  | 'failed';

export interface RouteProviderErrorOptions {
  cause?: unknown;
  code?: string;
  phase?: string;
  status?: number;
  details?: unknown;
  expose?: boolean;
}

export class ProtocolRouteProviderError extends Error {
  readonly code: string;
  readonly phase: string;
  readonly status: number;
  readonly details: unknown;
  readonly expose: boolean;
  constructor(message: string, options?: RouteProviderErrorOptions);
  toJSON(options?: { production?: boolean }): Record<string, unknown>;
}

export { ProtocolRouteProviderError as RouteServerProviderError };

export interface RouteProviderHealth {
  ok: boolean;
  ready: boolean;
  live: boolean;
  state: string;
  providerState: RouteProviderState;
  providerId: string;
  providerVersion: string;
  enabled: boolean;
  required: boolean;
  production: boolean;
  routes: number;
  active: number;
  fingerprint: string | null;
  checkedAt: number;
  [key: string]: unknown;
}

export interface RouteProviderStateSnapshot {
  id: string;
  version: string;
  state: RouteProviderState;
  bootedAt: number | null;
  closedAt: number | null;
  lastError: Record<string, unknown> | null;
}

export interface RouteProviderDoctorResult {
  ok: boolean;
  providerId: string;
  providerVersion: string;
  phase: string;
  state: RouteProviderState;
  diagnostics: Array<Record<string, unknown>>;
  health: RouteProviderHealth;
  configuration: Record<string, unknown>;
  runtimeResolution: Record<string, unknown>;
  routes: Array<Record<string, unknown>>;
}

export interface RouteServerServiceProviderConstructor {
  readonly providerId: 'rawnode.routes.server';
  readonly version: string;
  readonly dependencies: readonly ['app'];
  readonly optionalDependsOn: readonly string[];
  readonly after: readonly string[];
  readonly before: readonly ['UnifiedServerServiceProvider'];
  readonly priority: 85;
  readonly provides: readonly string[];
  readonly capabilities: readonly string[];
}

export class RouteServerServiceProvider {
  static readonly providerId: 'rawnode.routes.server';
  static readonly version: string;
  static readonly dependencies: readonly ['app'];
  static readonly optionalDependsOn: readonly string[];
  static readonly after: readonly string[];
  static readonly before: readonly ['UnifiedServerServiceProvider'];
  static readonly priority: 85;
  static readonly provides: readonly string[];
  static readonly capabilities: readonly string[];

  constructor(app: unknown);
  register(): void;
  init(): void;
  settings(): Record<string, unknown>;
  manager(): unknown;
  boot(options?: Record<string, unknown>): Promise<unknown>;
  reload(options?: Record<string, unknown>): Promise<unknown>;
  beginDrain(options?: Record<string, unknown>): Promise<this>;
  waitForIdle(timeoutMs?: number, options?: Record<string, unknown>): Promise<boolean>;
  close(options?: Record<string, unknown>): Promise<this>;
  teardown(): Promise<void>;
  shutdown(): Promise<void>;
  health(): RouteProviderHealth;
  readiness(): RouteProviderHealth;
  liveness(): Record<string, unknown>;
  providerState(): RouteProviderStateSnapshot;
  snapshot(): Record<string, unknown>;
  doctor(options?: { deep?: boolean; phase?: string }): Promise<RouteProviderDoctorResult>;
}

export { RouteServerServiceProvider as RouteServiceProvider };
export default RouteServerServiceProvider;
