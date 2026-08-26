import type { EventLike, HealthSnapshot, PressureSnapshot, DisposableAsync, BinaryLike, OperationOptions } from './common.js';
import type { TcpCompressionOptions, TcpWorkerOptions } from './config.js';
export interface ReconnectOptions { enabled?: boolean; minDelayMs?: number; maxDelayMs?: number; factor?: number; jitter?: number; maxAttempts?: number; }
export interface TcpClientOptions {
  connectTimeoutMs?: number; closeTimeoutMs?: number; maxFrameSize?: number; maxFramesPerPush?: number;
  ackTimeoutMs?: number; maxPendingAcks?: number; maxQueueBytes?: number; maxQueueItems?: number; maxSocketWritableBytes?: number;
  maxOfflineQueueBytes?: number; maxOfflineQueueItems?: number; offlineQueue?: boolean;
  noDelay?: boolean; keepAlive?: boolean; keepAliveInitialDelay?: number; wireFormat?: 'object' | 'array';
  compression?: TcpCompressionOptions; reconnect?: boolean | ReconnectOptions;
  heartbeat?: { enabled?: boolean; intervalMs?: number; timeoutMs?: number };
  jsonWorker?: TcpWorkerOptions; stringifyWorker?: TcpWorkerOptions; unrefTimers?: boolean;
  tls?: Record<string, unknown>; tlsOptions?: Record<string, unknown>;
  socketFactory?: (context: Record<string, unknown>) => any; socketOptions?: Record<string, unknown>;
  rpc?: { timeoutMs?: number; maxPending?: number };
  [key: string]: unknown;
}
export declare const CLIENT_STATE: Readonly<Record<string, string>>;
export declare class ReconnectPolicy { constructor(options?: boolean | ReconnectOptions); enabled: boolean; delay(attempt: number): number; allows(attempt: number): boolean; snapshot(): Record<string, unknown>; }
export declare class ClientAckManager { constructor(options?: Record<string, unknown>); readonly size: number; create(callback?: Function | null, options?: OperationOptions): { id: string; promise: Promise<any> }; resolve(id: string, value: unknown): boolean; reject(id: string, error: Error, options?: Record<string, unknown>): boolean; drop(id: string): boolean; rejectAll(error?: Error): void; close(error?: Error): void; snapshot(): Record<string, unknown>; }
export default class TcpClient implements EventLike, DisposableAsync {
  constructor(host: string, port: number, options?: TcpClientOptions);
  host: string; port: number; state: string; socket: any; writer: any; parser: any; readonly connected: boolean;
  connect(options?: { timeoutMs?: number; signal?: AbortSignal; reopen?: boolean }): Promise<this>;
  connectAsync(options?: { timeoutMs?: number; signal?: AbortSignal; reopen?: boolean }): Promise<this>;
  isConnected(): boolean;
  send(event: string, data?: unknown, ack?: (value: any) => void): this;
  notify(event: string, data?: unknown, options?: OperationOptions): Promise<any>;
  request<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T>;
  emitWithAck<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T>;
  timeout(timeoutMs: number): { request<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T>; emitWithAck<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T> };
  sendBinary(payload: BinaryLike, options?: OperationOptions): Promise<any>; sendControl(message: unknown, options?: OperationOptions): Promise<any>;
  ping(options?: { timeoutMs?: number }): Promise<{ rttMs: number; message: unknown }>; cancel(messageId: string, reason?: string): Promise<any>;
  close(options?: { drain?: boolean; timeoutMs?: number }): Promise<void>; destroy(error?: Error | null): void;
  pressure(): PressureSnapshot; health(): HealthSnapshot; snapshot(): Record<string, unknown>; ref(): this; unref(): this;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; emit(event: string | symbol, ...args: any[]): boolean;
  [Symbol.asyncDispose](): Promise<void>;
}
export declare class SecureTcpClient extends TcpClient { constructor(host: string, port: number, options?: TcpClientOptions); tlsOptions: Record<string, unknown>; }
export interface RpcCallOptions extends OperationOptions { id?: string; headers?: Record<string, unknown>; deadline?: number; }
export declare class RpcClient extends TcpClient { call<T = unknown>(method: string, path: string, body?: unknown, options?: RpcCallOptions): Promise<T>; get<T = unknown>(path: string, options?: RpcCallOptions): Promise<T>; post<T = unknown>(path: string, body?: unknown, options?: RpcCallOptions): Promise<T>; put<T = unknown>(path: string, body?: unknown, options?: RpcCallOptions): Promise<T>; patch<T = unknown>(path: string, body?: unknown, options?: RpcCallOptions): Promise<T>; delete<T = unknown>(path: string, options?: RpcCallOptions): Promise<T>; }
export declare class MessageParser { constructor(onMessage: (payload: Uint8Array) => void, options?: { maxMessageSize?: number; maxBufferedBytes?: number; maxMessagesPerParse?: number }); parse(chunk: Uint8Array): number; reset(): this; close(): void; snapshot(): Record<string, unknown>; static pack(data: unknown, options?: { raw?: boolean; maxMessageSize?: number }): Uint8Array; static packParts(data: unknown, options?: { raw?: boolean; maxMessageSize?: number }): [Uint8Array, Uint8Array]; }
