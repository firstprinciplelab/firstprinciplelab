export interface TcpCompressionOptions {
  enabled?: boolean;
  advertise?: boolean;
  algorithm?: 'none' | 'deflate' | string;
  thresholdBytes?: number;
  level?: number;
  maxInputBytes?: number;
  maxInflateBytes?: number;
  maxRatio?: number;
  ratioGraceBytes?: number;
  timeoutMs?: number;
  maxConcurrent?: number;
  maxQueued?: number;
}
export interface TcpWorkerOptions { enabled?: boolean; asyncThresholdBytes?: number; poolSize?: number; maxPending?: number; maxPendingBytes?: number; timeoutMs?: number; maxRespawns?: number; unref?: boolean; }
export interface TcpFlowOptions {
  maxFrameSize?: number;
  maxQueueBytesPerSocket?: number;
  maxQueueItemsPerSocket?: number;
  maxSocketWritableBytes?: number;
  maxIngressBytesPerSocket?: number;
  maxIngressFramesPerSocket?: number;
  ingressHighWaterBytes?: number;
  ingressLowWaterBytes?: number;
  maxGlobalBufferedBytes?: number;
  overflow?: 'disconnect' | 'reject' | 'drop-oldest' | 'drop-newest';
}
export interface TcpProtocolOptions {
  versions?: number[];
  preferredVersion?: number;
  wireFormat?: 'object' | 'array';
  maxEventNameLength?: number;
  reservedEventPrefixes?: string[];
  maxEventsPerSecond?: number;
  maxBytesPerSecond?: number;
  maxPendingAcks?: number;
  ackTimeoutMs?: number;
  handshakeTimeoutMs?: number;
  messageTimeoutMs?: number;
  onViolation?: 'disconnect' | 'drop';
  handlerMode?: 'serial' | 'parallel';
  maxConcurrentHandlers?: number;
  maxRoomsPerSocket?: number;
}
export interface ProxyProtocolOptions { required?: boolean; allowV1?: boolean; allowV2?: boolean; maxHeaderBytes?: number; preserveTlvs?: boolean; }
export interface TcpServerOptions {
  profile?: 'compat' | 'enterprise' | 'production' | string;
  host?: string;
  port?: number;
  backlog?: number;
  pauseOnConnect?: boolean;
  allowHalfOpen?: boolean;
  noDelay?: boolean;
  keepAlive?: boolean;
  keepAliveInitialDelay?: number;
  socketTimeoutMs?: number;
  maxConnections?: number;
  maxConnectionsPerIP?: number;
  maxNewConnectionsPerIPPerWindow?: number;
  newConnectionWindowMs?: number;
  maxRateLimitEntries?: number;
  rateLimitEntryTtlMs?: number;
  admissionTimeoutMs?: number;
  drainTimeoutMs?: number;
  forceCloseTimeoutMs?: number;
  maxRssBytes?: number;
  maxHeapUsedBytes?: number;
  maxEventLoopDelayMs?: number;
  maxEventLoopResolutionMs?: number;
  unrefTimers?: boolean;
  allowConnection?: (socket: any, server: any, context: TcpConnectionContext, signal: AbortSignal) => boolean | Promise<boolean>;
  scopeFactory?: (context: TcpConnectionContext) => unknown | Promise<unknown>;
  flow?: TcpFlowOptions;
  protocol?: TcpProtocolOptions;
  compression?: TcpCompressionOptions;
  workers?: { json?: TcpWorkerOptions; stringify?: TcpWorkerOptions };
  observability?: Record<string, unknown>;
  security?: { trustProxy?: boolean; proxyProtocol?: boolean | ProxyProtocolOptions; redact?: boolean; [key: string]: unknown };
  proxyProtocol?: boolean | ProxyProtocolOptions;
  [key: string]: unknown;
}
export interface TcpConnectionContext {
  id: string;
  ip: string;
  secure: boolean;
  alpnProtocol?: string | null;
  remoteAddress?: string;
  remotePort?: number;
  localAddress?: string;
  localPort?: number;
  connectedAt: number;
  lastActiveAt: number;
  bytesIn: number;
  bytesOut: number;
  principal?: any;
  tenantId?: string | null;
  signal: AbortSignal;
  metadata: Record<string, unknown>;
  [key: string]: unknown;
}
export interface TcpConfiguration extends TcpServerOptions {
  default?: string;
  autoStart?: boolean;
  connections?: Record<string, TcpServerOptions>;
}
export declare const COMPAT_PROFILE: Readonly<Record<string, unknown>>;
export declare const ENTERPRISE_PROFILE: Readonly<Record<string, unknown>>;
export declare const TCP_PROFILES: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
export declare class TcpConfiguration { constructor(options?: TcpServerOptions); value: any; get(path?: string, fallback?: unknown): any; toJSON(): any; }
export declare function deepMerge<T = any>(base: T, override: unknown): T;
export declare function normalizeTcpOptions(options?: TcpServerOptions): any;
export declare function validateTcpConfiguration<T = any>(config: T): T;
export declare function validateTcpOptions(options?: TcpServerOptions, behavior?: { throwOnError?: boolean }): { ok: boolean; errors: Array<{ code: string; message: string; meta?: unknown }>; warnings: unknown[]; value: any };
export declare function redactTcpConfig(config: unknown): unknown;
export declare function redactPayloadMeta(payload: unknown): Record<string, unknown>;
