import type TcpClient from './client.js';
import type RawNodeServer from './server.js';
export declare function loadTlsOptions(config?: Record<string, unknown>): Promise<Record<string, unknown>>;
export declare class TcpManager {
  constructor(config?: Record<string, unknown>, dependencies?: Record<string, unknown>); defaultName: string; closed: boolean;
  names(): string[]; connectionConfig(name?: string, overrides?: Record<string, unknown>): any; prepare(name?: string, overrides?: Record<string, unknown>): Promise<any>;
  addConnection(name: string, config: Record<string, unknown>, options?: { replace?: boolean }): this; removeConnection(name: string, options?: { close?: boolean; removeConfig?: boolean }): Promise<boolean>; reload(name?: string): Promise<this>;
  skin(name?: string, overrides?: Record<string, unknown>): any; router(name?: string, overrides?: Record<string, unknown>): any;
  server(name?: string, overrides?: Record<string, unknown>): RawNodeServer; client(name?: string, overrides?: Record<string, unknown>): TcpClient;
  listen(name?: string, overrides?: Record<string, unknown>): Promise<RawNodeServer>; connect(name?: string, overrides?: Record<string, unknown>): Promise<TcpClient>;
  get(name?: string): RawNodeServer; to(room: string, name?: string): any; broadcast(event: string, data?: unknown, name?: string): number; connection(id: string, name?: string): any;
  health(): Record<string, unknown>; snapshot(): Record<string, unknown>; close(options?: Record<string, unknown>): Promise<void>; [Symbol.asyncDispose](): Promise<void>;
}
export declare class TcpServiceProvider { static dependencies: string[]; static priority: number; constructor(app: any); register(): void; boot(): Promise<void>; teardown(): Promise<void>; static loadTlsOptions(config?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export declare class EventBridge { constructor(options?: Record<string, unknown>); attach(): this; close(): void; }
export declare class Tcp { static setApplication(app: any): typeof Tcp; static getApplication(): any; static manager(): TcpManager; static server(name?: string, options?: Record<string, unknown>): RawNodeServer; static client(name?: string, options?: Record<string, unknown>): TcpClient; static listen(name?: string, options?: Record<string, unknown>): Promise<RawNodeServer>; static connect(name?: string, options?: Record<string, unknown>): Promise<TcpClient>; static to(room: string, name?: string): any; static broadcast(event: string, data?: unknown, name?: string): number; static connection(id: string, name?: string): any; static health(): Record<string, unknown>; static snapshot(): Record<string, unknown>; }
