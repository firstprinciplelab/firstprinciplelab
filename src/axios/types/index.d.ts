/// <reference path="./node-shims.d.ts" />

import type { Buffer } from 'node:buffer';
import type { Readable, Writable } from 'node:stream';

export type AxiosProfile = 'compat' | 'enterprise' | 'production' | 'strict';
export type ResponseType = 'auto' | 'json' | 'text' | 'buffer' | 'arraybuffer' | 'stream' | 'ndjson' | 'sse';
export type HttpMethod = 'GET' | 'HEAD' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'CONNECT' | string;
export type HeaderValue = string | number | boolean | readonly (string | number | boolean)[];
export type HeadersInput = Record<string, HeaderValue | null | undefined> | HeaderBag;

export interface TimeoutOptions { queueMs?: number | string; connectMs?: number | string; headersMs?: number | string; bodyIdleMs?: number | string; totalMs?: number | string; }
export interface RetryOptions {
  enabled?: boolean;
  maxAttempts?: number;
  baseDelayMs?: number | string;
  maxDelayMs?: number | string;
  jitter?: 'none' | 'full' | 'equal';
  methods?: string[];
  statuses?: number[];
  codes?: string[];
  retryNonIdempotentWithKey?: boolean;
  when?: (error: AxiosError | null, response: HttpResponse | null, request: HttpRequest, attempt: number) => boolean | Promise<boolean>;
}
export interface CacheOptions { enabled?: boolean; defaultTtlMs?: number; staleIfErrorMs?: number; staleWhileRevalidateMs?: number; maxEntries?: number; maxBytes?: number; maxEntryBytes?: number; coalesce?: boolean; cacheAuthenticated?: boolean; cacheSetCookie?: boolean; methods?: string[]; }
export interface SecurityOptions { allowedProtocols?: string[]; allowedHosts?: string[]; deniedHosts?: string[]; allowedPorts?: number[]; deniedPorts?: number[]; allowPrivateNetworks?: boolean; allowLoopback?: boolean; allowLinkLocal?: boolean; allowCredentialsInUrl?: boolean; validateDns?: boolean; pinResolvedAddress?: boolean; blockDnsRebinding?: boolean; }
export interface AxiosClientDefinition extends AxiosConfigurationInput { driver?: string; }
export interface AxiosConfigurationInput {
  profile?: AxiosProfile;
  default?: string;
  baseURL?: string | URL | null;
  headers?: HeadersInput;
  responseType?: ResponseType;
  throwHttpErrors?: boolean;
  decompress?: boolean;
  timeout?: TimeoutOptions;
  retry?: RetryOptions;
  cache?: CacheOptions;
  security?: SecurityOptions;
  clients?: Record<string, AxiosClientDefinition>;
  [key: string]: unknown;
}

export interface AxiosRequestConfig<TBody = unknown> {
  id?: string;
  method?: HttpMethod;
  url: string | URL;
  baseURL?: string | URL;
  params?: Record<string, unknown> | URLSearchParams;
  query?: Record<string, unknown> | URLSearchParams;
  headers?: HeadersInput;
  data?: TBody;
  json?: TBody;
  form?: Record<string, unknown> | URLSearchParams;
  body?: string | Buffer | Uint8Array | Readable | AsyncIterable<Uint8Array | Buffer | string> | (() => unknown | Promise<unknown>);
  multipart?: MultipartBuilder;
  responseType?: ResponseType;
  throwHttpErrors?: boolean;
  validateStatus?: (status: number, response?: HttpResponse) => boolean;
  timeout?: number | string | TimeoutOptions;
  retry?: RetryOptions;
  redirects?: Record<string, unknown>;
  cache?: boolean | Record<string, unknown>;
  signal?: AbortSignal;
  sink?: string | Writable;
  transport?: string;
  httpVersion?: 1 | 2 | '1.1' | '2' | '2.0';
  priority?: number;
  idempotencyKey?: string;
  token?: string;
  tokenType?: string;
  auth?: { username?: string; password?: string };
  tenant?: unknown;
  context?: Record<string, unknown>;
  onUploadProgress?: (progress: ProgressEvent) => void;
  onDownloadProgress?: (progress: ProgressEvent) => void;
  beforeSending?: (request: HttpRequest, client: HttpClient) => HttpRequest | void | Promise<HttpRequest | void>;
  [key: string]: unknown;
}
export interface ProgressEvent { loaded: number; total?: number | null; compressed?: number; }
export interface HttpRequest extends AxiosRequestConfig {
  id: string;
  method: string;
  url: URL;
  headers: HeaderBag;
  signal: AbortSignal;
  responseType: ResponseType;
  clientName: string;
}

export class HeaderBag implements Iterable<[string, string | string[]]> {
  constructor(input?: HeadersInput);
  set(name: string, value: HeaderValue | null | undefined): this;
  append(name: string, value: HeaderValue): this;
  get(name: string, fallback?: string): string | undefined;
  getAll(name: string): string[];
  has(name: string): boolean;
  delete(name: string): boolean;
  merge(input: HeadersInput, options?: { replace?: boolean }): this;
  clone(): HeaderBag;
  toObject(options?: { preserveArrays?: boolean; lowercase?: boolean }): Record<string, string | string[]>;
  byteLength(): number;
  [Symbol.iterator](): Iterator<[string, string | string[]]>;
}

export class HttpResponse<T = unknown> {
  status: number;
  statusText: string;
  headers: HeaderBag;
  trailers: HeaderBag;
  data: T;
  body: T;
  rawBody: Buffer | null;
  url: string;
  request: HttpRequest | null;
  requestId: string | null;
  attempts: number;
  redirects: readonly Record<string, unknown>[];
  fromCache: boolean;
  cacheState: string | null;
  timings: Readonly<Record<string, unknown>>;
  bytesReceived: number;
  rawBytesReceived: number;
  httpVersion: string | null;
  responseType: string | null;
  successful(): boolean;
  ok(): boolean;
  failed(): boolean;
  clientError(): boolean;
  serverError(): boolean;
  redirected(): boolean;
  header(name: string, fallback?: string): string | undefined;
  json(): T;
  text(): string;
  buffer(): Buffer;
  stream(): Readable | null;
  throw(options?: { validateStatus?: (status: number) => boolean; message?: string }): this;
  throwIf(condition: boolean | ((response: this) => boolean), options?: object): this;
  throwUnless(condition: boolean | ((response: this) => boolean), options?: object): this;
  clone(overrides?: Partial<HttpResponse<T>>): HttpResponse<T>;
  toJSON(): Record<string, unknown>;
}

export class RequestBuilder {
  constructor(client: HttpClient, options?: AxiosRequestConfig);
  withOptions(options?: Partial<AxiosRequestConfig>): RequestBuilder;
  baseUrl(baseURL: string | URL): RequestBuilder;
  withHeaders(headers: HeadersInput): RequestBuilder;
  replaceHeaders(headers: HeadersInput): RequestBuilder;
  accept(value: string): RequestBuilder;
  acceptJson(): RequestBuilder;
  asJson(): RequestBuilder;
  asForm(): RequestBuilder;
  withToken(token: string, type?: string): RequestBuilder;
  withBasicAuth(username: string, password?: string): RequestBuilder;
  withQueryParameters(params: Record<string, unknown>): RequestBuilder;
  timeout(value: number | string | TimeoutOptions): RequestBuilder;
  connectTimeout(value: number | string): RequestBuilder;
  retry(maxAttempts?: number, delay?: number, when?: RetryOptions['when']): RequestBuilder;
  withCache(options?: boolean | Record<string, unknown>): RequestBuilder;
  withoutCache(): RequestBuilder;
  withoutRedirecting(): RequestBuilder;
  responseType(value: ResponseType): RequestBuilder;
  sink(destination: string | Writable): RequestBuilder;
  beforeSending(callback: AxiosRequestConfig['beforeSending']): RequestBuilder;
  withContext(context: Record<string, unknown>): RequestBuilder;
  withTenant(tenant: unknown): RequestBuilder;
  withPriority(priority: number): RequestBuilder;
  idempotencyKey(value: string): RequestBuilder;
  throw(): RequestBuilder;
  dontThrow(): RequestBuilder;
  attach(name: string, source: unknown, filename?: string, headers?: Record<string, string>): RequestBuilder;
  field(name: string, value: unknown): RequestBuilder;
  send<T = unknown>(method: HttpMethod, url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  get<T = unknown>(url: string | URL, params?: Record<string, unknown>, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  post<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  put<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  patch<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  delete<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
}

export class HttpClient {
  constructor(options?: AxiosConfigurationInput & { config?: AxiosConfigurationInput; name?: string; transport?: { request(request: HttpRequest, context?: object): Promise<unknown> }; transportName?: string; ownsTransport?: boolean });
  readonly name: string;
  readonly state: string;
  readonly configuration: AxiosConfiguration;
  readonly interceptors: InterceptorManager;
  readonly metrics: HttpMetrics;
  readonly health: HttpHealth;
  readonly cache: MemoryHttpCache;
  pending(options?: Partial<AxiosRequestConfig>): RequestBuilder;
  withOptions(options?: Partial<AxiosRequestConfig>): RequestBuilder;
  withHeaders(headers: HeadersInput): RequestBuilder;
  acceptJson(): RequestBuilder;
  asJson(): RequestBuilder;
  asForm(): RequestBuilder;
  withToken(token: string, type?: string): RequestBuilder;
  timeout(value: number | string | TimeoutOptions): RequestBuilder;
  retry(attempts?: number, delay?: number, when?: RetryOptions['when']): RequestBuilder;
  request<T = unknown>(config: AxiosRequestConfig): Promise<HttpResponse<T>>;
  request<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  get<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  head<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  options<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  post<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  put<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  patch<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  delete<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>): Promise<HttpResponse<T>>;
  pool<T extends readonly unknown[] | Record<string, unknown>>(requests: T, options?: { concurrency?: number; settle?: boolean }): Promise<unknown>;
  macro(name: string, handler: (...args: unknown[]) => unknown, options?: { replace?: boolean }): this;
  use(plugin: ((client: HttpClient, options?: object) => void | (() => void)) | { install(client: HttpClient, options?: object): void | (() => void) }, options?: object): this;
  freeze(): this;
  abortAll(reason?: Error): number;
  drain(timeoutMs?: number): Promise<boolean>;
  close(options?: { timeoutMs?: number; force?: boolean }): Promise<unknown>;
  destroy(): void;
  diagnostics(): Record<string, unknown>;
  [Symbol.asyncDispose](): Promise<void>;
}

export class AxiosConfiguration { constructor(input?: AxiosConfigurationInput); readonly value: Readonly<AxiosConfigurationInput>; get(path: string, fallback?: unknown): unknown; with(overrides?: AxiosConfigurationInput): AxiosConfiguration; toJSON(): AxiosConfigurationInput; snapshot(): AxiosConfigurationInput; }
export class AxiosManager { constructor(options?: AxiosConfigurationInput & { config?: AxiosConfigurationInput; default?: string }); defaultName: string; define(name: string, options?: AxiosClientDefinition, settings?: { replace?: boolean }): this; extend(name: string, factory: Function, options?: { replace?: boolean }): this; client(name?: string): HttpClient; default(): HttpClient; has(name: string): boolean; names(): string[]; diagnostics(): Record<string, unknown>; health(): Record<string, unknown>; close(options?: object): Promise<void>; }
export class HttpFacade {
  constructor(manager: AxiosManager);
  manager: AxiosManager;
  client(name?: string): HttpClient;
  pending(name?: string): RequestBuilder;
  withOptions(options?: Partial<AxiosRequestConfig>, name?: string): RequestBuilder;
  withHeaders(headers: HeadersInput, name?: string): RequestBuilder;
  replaceHeaders(headers: HeadersInput, name?: string): RequestBuilder;
  accept(value: string, name?: string): RequestBuilder;
  acceptJson(name?: string): RequestBuilder;
  asJson(name?: string): RequestBuilder;
  asForm(name?: string): RequestBuilder;
  withToken(token: string, type?: string, name?: string): RequestBuilder;
  withBasicAuth(username: string, password?: string, name?: string): RequestBuilder;
  timeout(value: number | string | TimeoutOptions, name?: string): RequestBuilder;
  connectTimeout(value: number | string, name?: string): RequestBuilder;
  retry(attempts?: number, delay?: number, when?: RetryOptions['when'], name?: string): RequestBuilder;
  baseUrl(value: string | URL, name?: string): RequestBuilder;
  beforeSending(callback: NonNullable<AxiosRequestConfig['beforeSending']>, name?: string): RequestBuilder;
  request<T = unknown>(config: AxiosRequestConfig, name?: string): Promise<HttpResponse<T>>;
  get<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  head<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  options<T = unknown>(url: string | URL, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  post<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  put<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  patch<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  delete<T = unknown>(url: string | URL, data?: unknown, options?: Partial<AxiosRequestConfig>, name?: string): Promise<HttpResponse<T>>;
  pool(requests: readonly unknown[] | Record<string, unknown>, options?: { concurrency?: number; settle?: boolean }, name?: string): Promise<unknown>;
  close(options?: object): Promise<void>;
  diagnostics(): Record<string, unknown>;
  health(): Record<string, unknown>;
}

export class InterceptorManager { use(phase: string, handler: Function, options?: object): string; request(handler: Function, options?: object): string; response(handler: Function, options?: object): string; error(handler: Function, options?: object): string; eject(id: string): boolean; clear(phase?: string): this; freeze(): this; list(phase?: string): unknown; }
export class HttpMetrics { snapshot(): Record<string, unknown>; prometheus(): string; }
export class HttpHealth { check(): Record<string, unknown>; }
export class MemoryHttpCache { constructor(options?: CacheOptions); snapshot(): Record<string, unknown>; clear(): number; }
export class MultipartBuilder { constructor(options?: { boundary?: string }); field(name: string, value: unknown, options?: object): this; file(name: string, source: unknown, options?: { filename?: string; contentType?: string; size?: number }): this; headers(): Record<string, string>; contentLength(): number | null; stream(): Readable; }

export class AxiosError extends Error { code: string; retryable: boolean; delivery: string | null; phase: string | null; status: number | null; requestId: string | null; request: HttpRequest | null; response: HttpResponse | null; details: Record<string, unknown> | null; toJSON(): Record<string, unknown>; }
export class HttpConfigurationError extends AxiosError {}
export class HttpNetworkError extends AxiosError {}
export class HttpTimeoutError extends AxiosError {}
export class HttpAbortError extends AxiosError {}
export class HttpStatusError extends AxiosError {}
export class HttpParseError extends AxiosError {}
export class HttpBodyLimitError extends AxiosError {}
export class HttpRedirectError extends AxiosError {}
export class HttpSecurityError extends AxiosError {}
export class HttpCircuitOpenError extends AxiosError {}
export class HttpQueueFullError extends AxiosError {}
export class HttpClosedError extends AxiosError {}

export class FakeResponseSequence { constructor(items?: unknown[]); push(response: unknown): this; pushStatus(status: number, body?: unknown, headers?: object): this; pushError(error: Error): this; whenEmpty(response: unknown): this; next(): unknown; }
export class FakeTransport { constructor(options?: { preventStray?: boolean }); fake(pattern?: string | RegExp | ((request: HttpRequest) => boolean), response?: unknown, options?: { method?: string; once?: boolean }): this; sequence(pattern?: string | RegExp, items?: unknown[]): FakeResponseSequence; preventStrayRequests(value?: boolean): this; recorded(predicate?: Function): unknown[]; assertSent(predicate: Function, message?: string): true; assertNotSent(predicate: Function, message?: string): true; assertSentCount(count: number): true; assertNothingSent(): true; close(): void; }
export class HttpRecorder { constructor(client: HttpClient); all(event?: string): unknown[]; clear(): void; close(): void; }

export class LegacyAxios {
  constructor(options?: object);
  modern(options?: AxiosConfigurationInput): Promise<HttpClient>;
  request(config: AxiosRequestConfig): Promise<HttpResponse>;
  get(itemsOrUrl?: string, baseUrlOrCallback?: string | Function | object, callback?: Function, options?: object, data?: Buffer[]): Promise<unknown>;
  post(url: string, data?: unknown, callback?: Function, headers?: object): Promise<unknown>;
  put(url: string, data?: unknown, callback?: Function, headers?: object): Promise<unknown>;
  delete(url: string, callback?: Function, headers?: object): Promise<unknown>;
  GET(url: string, callback?: Function, data?: Buffer[]): Promise<unknown>;
  POST(url: string, data?: unknown, callback?: Function, headers?: object): Promise<unknown>;
  PUT(url: string, data?: unknown, callback?: Function, headers?: object): Promise<unknown>;
  DELETE(url: string, callback?: Function, headers?: object): Promise<unknown>;
  on(event: string | symbol, listener: (...args: unknown[]) => void): this;
  once(event: string | symbol, listener: (...args: unknown[]) => void): this;
  off(event: string | symbol, listener: (...args: unknown[]) => void): this;
  emit(event: string | symbol, ...args: unknown[]): boolean;
  pipe<T>(destination: T, options?: { end?: boolean }): T;
  write(chunk: unknown, encoding?: string, callback?: (error?: Error | null) => void): boolean;
  end(chunk?: unknown, encoding?: string, callback?: () => void): this;
  close(): Promise<this>;
  health(): Promise<Record<string, unknown>> | Record<string, unknown>;
  diagnostics(): Promise<Record<string, unknown>> | Record<string, unknown>;
  [key: string]: unknown;
}

export const Axios: typeof LegacyAxios;
export const axios: LegacyAxios;
export const app: LegacyAxios;
export const manager: AxiosManager;
export const Http: HttpFacade;
export const http: HttpFacade;
export const axiosConfig: AxiosConfigurationInput;
export function createAxios(options?: AxiosConfigurationInput): HttpClient;
export function createHttpClient(options?: AxiosConfigurationInput): HttpClient;
export function createLegacyAxios(options?: object): LegacyAxios;
export function createHttp(options?: AxiosConfigurationInput): HttpFacade;

export class AxiosServiceProvider { static dependencies: string[]; static priority: number; constructor(app: unknown); register(): void; boot(): Promise<void>; teardown(): Promise<void>; }
export class AxiosDoctorCommand { signature: string; description: string; handle(): Promise<unknown>; }
export class AxiosClientsCommand { signature: string; description: string; handle(): Promise<unknown>; }
export class AxiosPoolsCommand { signature: string; description: string; handle(): Promise<unknown>; }

export default LegacyAxios;
