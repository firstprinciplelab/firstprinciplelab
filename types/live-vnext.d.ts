export type LiveProtocolVersion = 1 | 2 | 3;

export type LiveDeliveryState =
  | 'notAdmitted'
  | 'queued'
  | 'sent'
  | 'written'
  | 'possiblyExecuted'
  | 'accepted'
  | 'acknowledged'
  | 'rejected'
  | 'superseded'
  | 'cancelled'
  | 'outcomeUnknown';

export interface LiveOperationRecord<TResult = unknown> {
  operationId: string;
  fingerprint: string;
  state: LiveDeliveryState;
  componentId: string | null;
  componentName: string | null;
  action: string | null;
  requestSequence: number | null;
  responseSequence: number | null;
  revision: number | null;
  createdAt: number;
  updatedAt: number;
  lastSeenAt: number;
  expiresAt: number;
  duplicates: number;
  result: TResult | null;
  error: Readonly<{ name: string; code: string; message: string; retryable: boolean }> | null;
  meta: Readonly<Record<string, string | number | boolean | null>>;
}

export interface LiveOperationLedgerOptions {
  maxEntries?: number;
  ttlMs?: number;
  maxResultBytes?: number;
  clock?: () => number;
}

export class LiveOperationConflictError extends Error {
  code: string;
  status: number;
  details: unknown;
}

export class LiveOperationLedger {
  constructor(options?: LiveOperationLedgerOptions);
  readonly records: Map<string, LiveOperationRecord>;
  fingerprint(input: unknown): string;
  admit(input: {
    operationId?: string;
    actionId?: string;
    requestId?: string;
    fingerprint?: string;
    input?: unknown;
    componentId?: string | null;
    componentName?: string | null;
    action?: string | null;
    requestSequence?: number | null;
    revision?: number | null;
    meta?: Record<string, unknown>;
  }): Readonly<{ duplicate: boolean; record: LiveOperationRecord }>;
  get(operationId: string): LiveOperationRecord | null;
  transition(operationId: string, state: LiveDeliveryState, patch?: Record<string, unknown>): LiveOperationRecord;
  commit<TResult>(operationId: string, result: TResult, patch?: Record<string, unknown>): LiveOperationRecord<TResult>;
  reject(operationId: string, error: unknown, patch?: Record<string, unknown>): LiveOperationRecord;
  cancel(operationId: string, patch?: Record<string, unknown>): LiveOperationRecord | null;
  pending(operationIds?: string | string[] | null): LiveOperationRecord[];
  prune(now?: number): number;
  snapshot(options?: { includeRecords?: boolean }): Readonly<Record<string, unknown>>;
  close(): void;
}

export interface LiveActionSchedulerOptions {
  maxConcurrent?: number;
  maxQueued?: number;
  maxQueuedPerKey?: number;
  defaultTimeoutMs?: number;
}

export class LiveActionSchedulerError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  details: unknown;
}

export class LiveActionScheduler {
  constructor(options?: LiveActionSchedulerOptions);
  schedule<T>(
    key: string,
    task: (context: { signal: AbortSignal; schedulerId: number; key: string }) => T | Promise<T>,
    options?: {
      signal?: AbortSignal;
      timeoutMs?: number;
      onQueued?: (meta: Readonly<Record<string, unknown>>) => void;
      onStarted?: (meta: Readonly<Record<string, unknown>>) => void;
    },
  ): Promise<T>;
  snapshot(): Readonly<Record<string, unknown>>;
  close(error?: Error): void;
}

export interface LiveResumeRecord {
  id: string;
  connectionId: string;
  protocolVersion: LiveProtocolVersion;
  capabilities: readonly string[];
  rooms: readonly string[];
  lastClientSequence: number;
  lastServerSequence: number;
  operationIds: readonly string[];
  identityHash: string | null;
  tenantId: string | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

export class LiveResumeRegistry {
  constructor(options: { secret: string; maxEntries?: number; ttlMs?: number; clock?: () => number });
  issue(connection: unknown, options?: Record<string, unknown>): { token: string; expiresAt: number; record: LiveResumeRecord };
  refresh(token: string, patch?: Record<string, unknown>): { ok: true; token: string; record: LiveResumeRecord } | { ok: false; reason: string; rehydrate: true };
  resolve(token: string): { ok: true; record: LiveResumeRecord } | { ok: false; reason: string; rehydrate: true };
  remove(token: string): boolean;
  prune(now?: number): number;
  snapshot(): Readonly<Record<string, unknown>>;
  close(): void;
}

export interface LiveClientTransportOptions {
  WebSocket?: typeof WebSocket;
  reconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
  maxReconnectDelay?: number;
  reconnectJitter?: number;
  connectTimeoutMs?: number;
  ackTimeoutMs?: number;
  token?: string;
  auth?: Record<string, unknown> | null;
  authMode?: 'cookie' | 'token' | 'both' | 'none';
  authPoolKey?: string;
  namespace?: string;
  query?: Record<string, string | number | boolean>;
  queue?: { maxPackets?: number; maxBytes?: number; overflow?: 'drop-oldest' | 'drop-new' | 'error' };
  heartbeat?: { enabled?: boolean; intervalMs?: number; timeoutMs?: number };
  pendingOperationIds?: string[] | (() => string[]);
  resumeStorageKey?: string;
  clientVersion?: string;
  debug?: boolean;
}

export class LiveClientTransport {
  constructor(url: string, options?: LiveClientTransportOptions);
  readonly connected: boolean;
  readonly disconnected: boolean;
  readonly ownsOfflineQueue: true;
  readonly ownsHeartbeat: true;
  protocolVersion: number;
  capabilities: string[];
  connectionId: string | null;
  resumeToken: string | null;
  lastDeliveryState: LiveDeliveryState;
  on(event: string, callback: (...args: unknown[]) => void): this;
  off(event: string, callback?: (...args: unknown[]) => void): this;
  connect(): this;
  reconnect(): this;
  disconnect(code?: number, reason?: string): this;
  close(code?: number, reason?: string): this;
  destroy(): this;
  emit(event: string, data?: unknown, callback?: (reply: unknown) => void): boolean;
  send(data: unknown, second?: unknown): boolean;
  rawSend(data: unknown): boolean;
  setAuth(token: string | Record<string, unknown> | null): this;
  isConnected(): boolean;
  status(): string;
  stats(): Record<string, unknown>;
}

export interface RawNodeLiveBrowserApi {
  Live: unknown;
  join(channel: string): unknown;
  leave(channel: string): unknown;
  private(channel: string): unknown;
  navigate(url: string, options?: Record<string, unknown>): unknown;
  emit(event: string, data?: unknown): unknown;
  signal(room: string, event: string, data?: unknown): unknown;
  broadcast(event: string, data?: unknown): unknown;
  connectionState(): Record<string, unknown>;
  call(component: string | Element, action: string, params?: unknown[], options?: Record<string, unknown>): boolean;
  cancelAction(operationId: string): boolean;
  actionStatus(operationId: string, options?: { includeResult?: boolean }): boolean;
  reconcileLive(): unknown;
}

declare global {
  interface Window {
    RawNode: Partial<RawNodeLiveBrowserApi> & Record<string, unknown>;
  }
}

// Canonical package subpath declarations are split by runtime ownership.
export type { LiveProtocolPacket, LiveProtocolNegotiation } from './live/protocol.js';

export * from './live/browser.js';
