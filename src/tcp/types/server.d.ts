import type { EventLike, HealthSnapshot, PressureSnapshot, DisposableAsync, Awaitable } from './common.js';
import type { TcpServerOptions, TcpConnectionContext, ProxyProtocolOptions } from './config.js';
export interface TcpSkin {
  onConnection(socket: any, server?: any, context?: TcpConnectionContext): Awaitable<void>;
  onData(socket: any, chunk: Uint8Array, context?: TcpConnectionContext): any;
  onDisconnect?(socket: any, server?: any, context?: TcpConnectionContext): Awaitable<void>;
  attachServerResources?(resources?: Record<string, unknown>): any;
  beginDrain?(options?: any): any;
  waitForIdle?(): Promise<void>;
  close?(options?: any): Awaitable<void>;
  pressure?(): PressureSnapshot;
}
export declare class BaseRawNodeServer implements EventLike, DisposableAsync {
  constructor(skin: TcpSkin, options?: TcpServerOptions, internal?: Record<string, unknown>);
  state: string; server: any; tcpSkin: TcpSkin; options: TcpServerOptions; config: any;
  listen(port?: number, host?: string, backlog?: number, callback?: () => void): this;
  listenAsync(port?: number, host?: string, backlog?: number): Promise<any>;
  address(): any; readonly connections: number;
  getConnectionContext(socket: any): TcpConnectionContext | null;
  getConnectionById(id: string): { socket: any; context: TcpConnectionContext } | null;
  connectionsSnapshot(options?: Record<string, unknown>): Array<Record<string, unknown>>;
  close(options?: { graceful?: boolean; timeoutMs?: number; forceCloseTimeoutMs?: number }): Promise<void>;
  pressure(): PressureSnapshot; health(): HealthSnapshot; snapshot(): Record<string, unknown>;
  ref(): this; unref(): this;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; emit(event: string | symbol, ...args: any[]): boolean;
  [Symbol.asyncDispose](): Promise<void>;
}
export default class RawNodeServer extends BaseRawNodeServer {}
export declare class SecureRawNodeServer extends BaseRawNodeServer {
  constructor(skin: TcpSkin, tlsOptions?: Record<string, unknown>, options?: TcpServerOptions);
  addSniContext(servername: string, options: Record<string, unknown>): this; removeSniContext(servername: string): this;
  updateSecureContext(options?: Record<string, unknown>): this; setTicketKeys(keys: Uint8Array): this; getCertificateInfo(): Record<string, unknown> | null;
}
export declare class HybridServer extends BaseRawNodeServer { constructor(skin: TcpSkin, httpApp: any, udpApp?: any, options?: TcpServerOptions); }
export declare class DuplexStreamAdapter implements EventLike, DisposableAsync {
  constructor(skin: TcpSkin, options?: TcpServerOptions & { memoryBudget?: any });
  state: string; readonly connections: number; skin: TcpSkin;
  attach(stream: any, context?: Partial<TcpConnectionContext> & Record<string, unknown>): Promise<TcpConnectionContext>;
  detach(stream: any, reason?: string): Promise<boolean>;
  getConnectionContext(stream: any): TcpConnectionContext | null;
  getConnectionById(id: string): { socket: any; context: TcpConnectionContext } | null;
  pressure(): PressureSnapshot; health(): HealthSnapshot; snapshot(): Record<string, unknown>;
  ref(): this; unref(): this; close(options?: { graceful?: boolean }): Promise<void>;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; emit(event: string | symbol, ...args: any[]): boolean;
  [Symbol.asyncDispose](): Promise<void>;
}
export declare class SecureHybridServer extends HybridServer {
  constructor(skin: TcpSkin, httpApp: any, udpApp?: any, tlsOptions?: Record<string, unknown>, options?: TcpServerOptions);
  setSecureContext(options?: Record<string, unknown>): this; updateSecureContext(options?: Record<string, unknown>): this;
  addSniContext(servername: string, options: Record<string, unknown>): this; removeSniContext(servername: string): this;
  setTicketKeys(keys: Uint8Array): this; getCertificateInfo(): Record<string, unknown> | null;
}
export declare const SERVER_STATE: Readonly<Record<string, string>>;
export declare class ConnectionRegistry { constructor(options?: Record<string, unknown>); readonly size: number; add(socket: any, context: TcpConnectionContext): TcpConnectionContext; remove(socket: any): TcpConnectionContext | null; updateIp(socket: any, ip: string): boolean; get(socket: any): TcpConnectionContext | null; getById(id: string): any; countByIp(ip: string): number; snapshot(options?: Record<string, unknown>): any[]; clear(): void; }
export declare class AdmissionController { constructor(options?: Record<string, unknown>); admit(socket: any, context: TcpConnectionContext, state?: Record<string, unknown>): Promise<{ accepted: boolean; reason: string | null; error?: Error }>; close(): void; snapshot(): Record<string, unknown>; }
export declare class DrainController { track<T>(promise: Promise<T> | T): Promise<T>; begin(): this; waitForIdle(): Promise<void>; snapshot(): Record<string, unknown>; }
export declare class HeartbeatManager { constructor(options?: Record<string, unknown>); start(key: unknown, sendPing: (now: number) => any, onTimeout?: () => any): () => void; pong(key: unknown): void; stop(key: unknown): void; close(): void; snapshot(): Record<string, unknown>; }
export interface ProxyProtocolResult { status: 'need-more' | 'none' | 'ok' | 'invalid'; reason?: string; proxy?: Record<string, unknown> | null; rest?: Uint8Array; consumedBytes?: number; }
export declare class ProxyProtocolParser { constructor(options?: ProxyProtocolOptions); parse(buffer: Uint8Array): ProxyProtocolResult; }
export declare class TlsContextManager { constructor(options?: Record<string, unknown>); set(servername: string, options: Record<string, unknown>): any; remove(servername: string): boolean; get(servername: string): any; callback(servername: string, callback: (error: Error | null, context?: any) => void): void; snapshot(): Record<string, unknown>; }
export declare class TlsSessionCache { constructor(options?: Record<string, unknown>); get(sessionId: Uint8Array | string): Uint8Array | null; set(sessionId: Uint8Array | string, data: Uint8Array): this; prune(now?: number): number; clear(): void; close(): void; ref(): this; unref(): this; size(): number; snapshot(): Record<string, unknown>; }
