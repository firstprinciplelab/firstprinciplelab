import type { EventLike, PressureSnapshot, OperationOptions } from './common.js';
export interface TcpEventContext<T = unknown> { socket: TcpSocket; event: string; data: T; ack: ((value: unknown) => Promise<boolean>) | null; signal: AbortSignal; connection: any; metadata?: unknown; }
export declare class TcpSocket implements EventLike {
  id: string; ip: string; connected: boolean; context: any; data: Record<string, unknown>;
  emit(event: string, data?: unknown, ack?: (value: any) => void): boolean; send(event: string, data?: unknown, ack?: (value: any) => void): boolean;
  notify(event: string, data?: unknown): Promise<any>; request<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T>; emitWithAck<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T>;
  timeout(ms: number): { emit<T = unknown>(event: string, data?: unknown): Promise<T>; request<T = unknown>(event: string, data?: unknown, options?: OperationOptions): Promise<T> };
  join(room: string): this; joinAsync(room: string): Promise<this>; leave(room: string): this; leaveAsync(room: string): Promise<this>; leaveAll(): this;
  to(room: string): BroadcastOperator; except(room: string): BroadcastOperator; disconnect(reason?: string): this; pressure(): PressureSnapshot;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this;
}
export declare class BroadcastOperator { to(room: string | string[]): BroadcastOperator; in(room: string | string[]): BroadcastOperator; except(room: string | string[]): BroadcastOperator; exceptSocket(socket: TcpSocket): BroadcastOperator; emit(event: string, data?: unknown): number; }
export declare class Namespace implements EventLike { name: string; event(name: string): string; room(name: string): string; use(middleware: Function): this; handle(event: string, handler: any, options?: Record<string, unknown>): this; onEvent(event: string, handler: any, options?: Record<string, unknown>): this; to(room: string): BroadcastOperator; emit(event: string | symbol, ...args: any[]): boolean; on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; }
export default class SocketSkin implements EventLike {
  constructor(options?: Record<string, unknown>);
  onConnection(socket: any, server?: any, context?: any): Promise<void> | void;
  onData(socket: any, chunk: Uint8Array, context?: any): Promise<void> | void;
  onDisconnect(socket: any, server?: any, context?: any): Promise<void> | void;
  attachServerResources(resources?: Record<string, unknown>): this;
  beginDrain(options?: Record<string, unknown>): void;
  waitForIdle(): Promise<void>;
  use(middleware: Function): this; useMessage(middleware: Function | string): this; schema(event: string, schema: unknown): this;
  handle<T = unknown>(event: string, handler: ((socket: TcpSocket, data: T, ack: any, context: TcpEventContext<T>) => any) | object | string, options?: Record<string, unknown>): this;
  onEvent<T = unknown>(event: string, handler: Function, options?: Record<string, unknown>): this;
  group(prefix: string, options: Record<string, unknown> | Function, callback?: Function): this; of(name: string): Namespace;
  to(room: string): BroadcastOperator; except(room: string): BroadcastOperator; broadcast(event: string, data?: unknown): number;
  getSocket(id: string): TcpSocket | null; readonly connections: number; sockets(): TcpSocket[]; eventsSnapshot(): Record<string, unknown>;
  pressure(): PressureSnapshot; health(): Record<string, unknown>; metricsSnapshot(): Record<string, unknown> | null; close(): Promise<void>;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; emit(event: string | symbol, ...args: any[]): boolean;
}
export { SocketSkin };
