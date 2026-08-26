/// <reference types="node" />

import type { EventEmitter } from 'node:events';

export type UnifiedState = 'idle' | 'starting' | 'listening' | 'draining' | 'closing' | 'closed' | 'failed';
export type UnifiedProtocolName = 'http' | 'websocket' | 'tcp' | 'udp';
export interface UnifiedProtocolFlags { http: boolean; websocket: boolean; tcp: boolean; udp: boolean; }
export interface UnifiedAddress { address: string; family: string; port: number; }
export interface UnifiedAddresses {
  primary: UnifiedAddress | null;
  tcp: UnifiedAddress | null;
  udp: UnifiedAddress | null;
  http: UnifiedAddress | null;
  websocket: UnifiedAddress | null;
  rawTcp: UnifiedAddress | null;
  sameNumericPort: boolean;
}

export interface UnifiedDetectorResult {
  protocol?: 'http' | 'http2' | 'tcp' | 'tls' | null;
  matched?: boolean;
  needMore?: boolean;
  reason?: string;
}
export type UnifiedProtocolDetector = (bytes: Uint8Array, context: Readonly<Record<string, unknown>>) => UnifiedDetectorResult | string | null | undefined;

export interface UnifiedPlugin {
  name?: string;
  beforeStart?(payload: { options: UnifiedStartOptions; app: UnifiedApplication }, server: UnifiedServer): void | Promise<void>;
  afterStart?(payload: { options: UnifiedStartOptions; server: UnifiedServer; health: UnifiedHealth }, server: UnifiedServer): void | Promise<void>;
  beforeDrain?(payload: { options: Record<string, unknown>; server: UnifiedServer }, server: UnifiedServer): void | Promise<void>;
  beforeClose?(payload: { shutdown: UnifiedShutdownOptions; server: UnifiedServer }, server: UnifiedServer): void | Promise<void>;
  afterClose?(payload: { forced: boolean; error: Error | null; health: UnifiedHealth }, server: UnifiedServer): void | Promise<void>;
  onError?(payload: { error: Error; phase: string; at: number }, server: UnifiedServer): void | Promise<void>;
}
export type UnifiedPluginSetup = (server: UnifiedServer) => UnifiedPlugin | void;

export interface UnifiedShutdownOptions {
  timeoutMs?: number;
  forceCloseTimeoutMs?: number;
  force?: boolean;
  closeExternal?: boolean;
}

export interface UnifiedStartOptions {
  profile?: 'compat' | 'enterprise' | 'production' | 'safe' | 'strict' | string;
  host?: string;
  port?: number;
  backlog?: number;
  ipv6Only?: boolean;
  reusePort?: boolean;
  reuseAddr?: boolean;
  listen?: {
    host?: string;
    port?: number;
    backlog?: number;
    ipv6Only?: boolean;
    reusePort?: boolean;
    reuseAddr?: boolean;
  };
  protocols?: Partial<UnifiedProtocolFlags>;
  protocolProfiles?: Partial<Record<UnifiedProtocolName | 'ws', string>>;
  startup?: {
    atomic?: true;
    ephemeralPortRetries?: number;
    maxPortAttempts?: number;
    optionalProtocols?: UnifiedProtocolName[];
    rollbackTimeoutMs?: number;
  };
  lifecycle?: {
    shutdownTimeoutMs?: number;
    forceCloseTimeoutMs?: number;
    force?: boolean;
    closeExternal?: boolean;
  };
  shutdown?: UnifiedShutdownOptions;
  classification?: {
    maxBytes?: number;
    timeoutMs?: number;
    ambiguous?: 'reject' | 'tcp' | 'http';
    rawPrefaces?: Array<string | Uint8Array>;
    detectors?: UnifiedProtocolDetector[];
  };
  proxyProtocol?: boolean | {
    enabled?: boolean;
    required?: boolean;
    trusted?: boolean | string | string[] | ((address: string) => boolean);
    trustedProxies?: boolean | string | string[] | ((address: string) => boolean);
    maxHeaderBytes?: number;
  };
  tls?: boolean | {
    enabled?: boolean;
    options?: Record<string, unknown>;
    alpnProtocols?: string[];
    ALPNProtocols?: string[];
    unknownAlpn?: 'reject' | 'tcp' | 'http';
    [key: string]: unknown;
  };
  http2?: { enabled?: boolean; server?: EventEmitter | null };
  stun?: { enabled?: boolean };
  http?: Record<string, unknown>;
  websocket?: Record<string, unknown>;
  ws?: Record<string, unknown>;
  tcp?: Record<string, unknown>;
  udp?: Record<string, unknown>;
  observability?: {
    enabled?: boolean;
    prefix?: string;
    historyLimit?: number;
    eventLoopMonitoring?: boolean;
    eventLoopResolutionMs?: number;
  };
}

export interface UnifiedFactoryOptions extends UnifiedStartOptions {
  httpApp?: UnifiedApplication;
  wsApp?: unknown;
  websocketApp?: unknown;
  tcpApp?: unknown;
  udpApp?: unknown;
  closeExternal?: boolean;
  plugins?: Array<UnifiedPlugin | UnifiedPluginSetup>;
}

export interface UnifiedSafeError {
  name: string;
  code: string | null;
  message: string;
  details?: Record<string, unknown> | null;
}
export interface UnifiedProtocolHealth {
  enabled: boolean;
  active: boolean;
  required: boolean;
  ready: boolean;
  draining: boolean;
  degraded: boolean;
  failure: null | {
    protocol: UnifiedProtocolName;
    optional: boolean;
    phase: string;
    error: UnifiedSafeError | null;
    at: number;
  };
  health: unknown;
  listener?: unknown;
}
export interface UnifiedHealth {
  ok: boolean;
  live: boolean;
  ready: boolean;
  degraded: boolean;
  state: UnifiedState;
  draining: boolean;
  forced: boolean;
  startedAt: number;
  closedAt: number;
  uptimeMs: number;
  addresses: UnifiedAddresses;
  protocols: Record<UnifiedProtocolName, UnifiedProtocolHealth>;
  protocolFailures: Partial<Record<UnifiedProtocolName, unknown>>;
  pressure: Record<string, unknown>;
  lastError: UnifiedSafeError | null;
}

export interface UnifiedSnapshot {
  state: UnifiedState;
  health: UnifiedHealth;
  metrics: Record<string, unknown>;
  diagnostics: Record<string, unknown>;
}

export class UnifiedServer extends EventEmitter {
  readonly app: UnifiedApplication;
  readonly state: UnifiedState;
  readonly listening: boolean;
  readonly draining: boolean;
  readonly degraded: boolean;
  start(options?: UnifiedStartOptions): Promise<this>;
  ready(): Promise<this>;
  use(plugin: UnifiedPlugin | UnifiedPluginSetup): this;
  beginDrain(options?: Record<string, unknown>): this;
  waitForIdle(timeoutMs?: number): Promise<this>;
  gracefulClose(options?: UnifiedShutdownOptions): Promise<UnifiedHealth>;
  close(options?: UnifiedShutdownOptions): Promise<UnifiedHealth>;
  address(): UnifiedAddress | null;
  addresses(): UnifiedAddresses;
  health(): UnifiedHealth;
  metricsSnapshot(): Record<string, unknown>;
  metricsOutput(format?: 'snapshot' | 'prometheus'): Record<string, unknown> | string;
  diagnosticsSnapshot(): Record<string, unknown>;
  snapshot(): UnifiedSnapshot;
  ref(): this;
  unref(): this;
}

export interface UnifiedApplication {
  (req: unknown, res: unknown, next?: unknown): unknown;
  http: UnifiedApplication;
  ws: any;
  tcp: any;
  udp: any;
  unified: UnifiedServer;
  get(path: string, ...handlers: Function[]): this;
  post(path: string, ...handlers: Function[]): this;
  put(path: string, ...handlers: Function[]): this;
  patch(path: string, ...handlers: Function[]): this;
  delete(path: string, ...handlers: Function[]): this;
  use(...handlers: unknown[]): this;
  group(...args: unknown[]): this;
  onNotFound(handler: Function): this;
  start(options?: UnifiedStartOptions): Promise<UnifiedServer>;
  listen(port?: number, host?: string, callback?: () => void): UnifiedServer;
  listen(port?: number, host?: string, backlog?: number, callback?: () => void): UnifiedServer;
  listen(options: UnifiedStartOptions, callback?: () => void): UnifiedServer;
  ready(): Promise<this>;
  beginDrain(options?: Record<string, unknown>): this;
  waitForIdle(timeoutMs?: number): Promise<this>;
  drain(options?: Record<string, unknown>): Promise<UnifiedHealth>;
  gracefulClose(options?: UnifiedShutdownOptions): Promise<UnifiedHealth>;
  close(options?: UnifiedShutdownOptions): Promise<UnifiedHealth>;
  address(): UnifiedAddress | null;
  addresses(): UnifiedAddresses;
  health(): UnifiedHealth;
  metrics(format?: 'snapshot' | 'prometheus'): Record<string, unknown> | string;
  metricsText(): string;
  diagnostics(): Record<string, unknown>;
  snapshot(): UnifiedSnapshot;
  useUnifiedPlugin(plugin: UnifiedPlugin | UnifiedPluginSetup): this;
  manageSignals(options?: Record<string, unknown>): unknown;
  getUnifiedServer(): UnifiedServer;
  ref(): this;
  unref(): this;
}

export interface UnifiedFactory {
  (options?: UnifiedFactoryOptions): UnifiedApplication;
  createApp(options?: UnifiedFactoryOptions): UnifiedApplication;
  createUnifiedApplication(options?: UnifiedFactoryOptions): UnifiedApplication;
  json(options?: Record<string, unknown>): Function;
  urlencoded(options?: Record<string, unknown>): Function;
  text(options?: Record<string, unknown>): Function;
  raw(options?: Record<string, unknown>): Function;
  ndjson(options?: Record<string, unknown>): Function;
  multipart(options?: Record<string, unknown>): Function;
  static(root: string, options?: Record<string, unknown>): Function;
  compress(options?: Record<string, unknown>): Function;
  [key: string]: unknown;
}

declare const Unified: UnifiedFactory;
export default Unified;
export function createUnifiedApplication(options?: UnifiedFactoryOptions): UnifiedApplication;
export function resolveUnifiedProtocolProfiles(profile?: string, overrides?: Partial<Record<UnifiedProtocolName | 'ws', string>>): Readonly<Record<UnifiedProtocolName, string>>;
export const UNIFIED_STATE: Readonly<Record<string, UnifiedState>>;
export class UnifiedError extends Error { code: string; details: Record<string, unknown> | null; }
export class UnifiedConfigurationError extends UnifiedError {}
export class UnifiedStateError extends UnifiedError {}
export class UnifiedStartupError extends UnifiedError {}
export class UnifiedShutdownError extends UnifiedError {}
