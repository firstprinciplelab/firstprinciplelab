export type BinaryData = Uint8Array & { toString(encoding?: string): string };
export type HttpHeaders = Record<string, string | string[] | undefined>;
export interface AddressInfoLike { address: string; family: string | number; port: number }
export interface HttpServerLike {
  listening?: boolean;
  listen(...args: unknown[]): unknown;
  close(callback?: (error?: Error) => void): unknown;
  address?(): AddressInfoLike | string | null;
}

export declare class TestResponse {
  readonly status: number;
  readonly statusCode: number;
  readonly headers: HttpHeaders;
  readonly body: BinaryData;
  readonly url: string;
  text(encoding?: string): string;
  json<T = unknown>(): T;
  header(name: string): string | string[] | undefined;
  expectStatus(status: number): this;
  expectHeader(name: string, expected?: unknown): this;
  expectText(expected: string | RegExp): this;
  expectJson(expected: unknown): this;
}
export interface HttpRequestOptions { headers?: Record<string, string>; body?: string | Uint8Array; json?: unknown; timeout?: number; signal?: AbortSignal; maxResponseBytes?: number }
export declare class HttpHarness {
  constructor(target?: Function | HttpServerLike | object, options?: { baseUrl?: string; host?: string });
  readonly baseUrl: string | null;
  start(): Promise<this>;
  request(method: string, pathname?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  get(path?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  post(path?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  put(path?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  patch(path?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  delete(path?: string, options?: HttpRequestOptions): Promise<TestResponse>;
  close(): Promise<void>;
}
export declare class TcpHarness {
  constructor(target?: Function | object, options?: object);
  address: AddressInfoLike | null;
  start(): Promise<this>;
  exchange(payload: string | Uint8Array, options?: { host?: string; port?: number; timeout?: number; until?: (buffer: BinaryData) => boolean }): Promise<BinaryData>;
  close(): Promise<void>;
}
export declare class UdpHarness {
  constructor(handler?: Function | null, options?: object);
  address: AddressInfoLike | null;
  start(): Promise<this>;
  exchange(payload: string | Uint8Array, options?: { host?: string; port?: number; timeout?: number }): Promise<{ message: BinaryData; info: object }>;
  close(): Promise<void>;
}
export declare class WebSocketHarness {
  constructor(url: string, options?: { WebSocket?: Function; protocols?: string | string[] });
  readonly url: string;
  connect(): Promise<this>;
  send(value: unknown): Promise<this>;
  nextMessage(options?: { timeout?: number }): Promise<unknown>;
  close(code?: number, reason?: string): Promise<void>;
}
export declare class RawNodeHarness {
  constructor(application: unknown, options?: object);
  app: unknown;
  boot(): Promise<this>;
  resolve<T = unknown>(key: unknown, fallback?: T | null): T | null;
  replace(key: unknown, value: unknown): this;
  http(target?: unknown, options?: object): Promise<HttpHarness>;
  tcp(target?: unknown, options?: object): Promise<TcpHarness>;
  udp(target?: unknown, options?: object): Promise<UdpHarness>;
  websocket(url: string, options?: object): WebSocketHarness;
  close(): Promise<void>;
}
