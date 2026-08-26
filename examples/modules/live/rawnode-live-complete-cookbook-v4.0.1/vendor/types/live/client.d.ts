import type { LiveDeliveryState } from './protocol.js';

export interface LiveClientTransportOptions {
  WebSocket?: typeof WebSocket;
  reconnect?: boolean;
  reconnection?: boolean;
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
  queue?: {
    maxPackets?: number;
    maxBytes?: number;
    overflow?: 'drop-oldest' | 'drop-new' | 'error';
  };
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
  readonly socket: unknown;
  readonly ws: WebSocket | null;
  protocolVersion: number;
  capabilities: string[];
  connectionId: string | null;
  recovered: boolean;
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

export class WebSocketClientCompatibilityAdapter extends LiveClientTransport {}
export function liveTransportPoolSnapshot(): readonly Readonly<Record<string, unknown>>[];
