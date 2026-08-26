import type { EventLike, PressureSnapshot } from './common.js';
export declare class Request { socket: any; id: string | null; method: string; path: string; headers: Record<string, unknown>; body: any; params: Record<string, string>; query: Record<string, unknown>; meta: Record<string, unknown>; signal: AbortSignal | null; user: any; tenantId: string | null; header(name: string, fallback?: unknown): any; }
export declare class Response { headersSent: boolean; statusCode: number; headers: Record<string, unknown>; status(code: number): this; header(name: string, value: unknown): this; json(value: unknown): boolean; jsonAsync(value: unknown): Promise<boolean>; send(value: unknown): boolean; binary(value: Uint8Array, meta?: unknown): boolean; stream(readable: AsyncIterable<Uint8Array> | any, options?: Record<string, unknown>): Promise<boolean>; sendFile(file: string, options?: Record<string, unknown>): Promise<boolean>; }
export declare class Route { method: string; path: string; routeName: string | null; timeoutMs: number | null; metadata: Record<string, unknown>; name(value: string): this; middleware(...values: any[]): this; where(name: string, constraint: RegExp | string): this; timeout(ms: number): this; meta(key: string | Record<string, unknown>, value?: unknown): this; }
export declare class RouteCollection { add(route: Route): Route; named(name: string): Route | null; list(): Route[]; }
export declare class RadixRouter { constructor(options?: Record<string, unknown>); insert(method: string, path: string, ...handlers: any[]): Route; any(path: string, ...handlers: any[]): Route; lookup(method: string, path: string): any; named(name: string): Route | null; url(name: string, params?: Record<string, unknown>): string; list(): any[]; compile(): this; }
export default class ExpressSkin implements EventLike {
  constructor(options?: Record<string, unknown>); router: RadixRouter;
  alias(name: string, middleware: any): this; use(pathOrMiddleware: string | any, ...middleware: any[]): this;
  route(method: string, path: string, ...handlers: any[]): Route; any(path: string, ...handlers: any[]): Route;
  get(path: string, ...handlers: any[]): Route; post(path: string, ...handlers: any[]): Route; put(path: string, ...handlers: any[]): Route; patch(path: string, ...handlers: any[]): Route; delete(path: string, ...handlers: any[]): Route; head(path: string, ...handlers: any[]): Route; options(path: string, ...handlers: any[]): Route;
  group(options: Record<string, unknown>, callback: (router: this) => void): this; prefix(prefix: string, callback: (router: this) => void): this;
  onNotFound(handler: Function): this; onError(handler: Function): this; routes(): any[]; url(name: string, params?: Record<string, unknown>): string; compile(): this;
  pressure(): PressureSnapshot; health(): Record<string, unknown>; metricsSnapshot(): Record<string, unknown> | null; close(): Promise<void>;
  on(event: string | symbol, listener: (...args: any[]) => any): this; once(event: string | symbol, listener: (...args: any[]) => any): this; off(event: string | symbol, listener: (...args: any[]) => any): this; emit(event: string | symbol, ...args: any[]): boolean;
}
export { ExpressSkin };
