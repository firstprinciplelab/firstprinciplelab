export interface DataSourceReadContext {
  signal?: AbortSignal;
  [key: string]: unknown;
}

export type DataSourceStreamDecision = 'continue' | 'stop' | boolean | void;

export interface DataSourceStreamOptions extends DataSourceReadContext {
  intervalMs?: number;
  maxReads?: number;
  unref?: boolean;
  continueOnError?: boolean;
  onError?: (
    error: unknown,
    context: { source: DataSource; index: number; options: DataSourceStreamOptions },
  ) => DataSourceStreamDecision | Promise<DataSourceStreamDecision>;
}

export class DataSource<T = unknown, C extends DataSourceReadContext = DataSourceReadContext> {
  read(context?: C): Promise<T>;
  stream(options?: DataSourceStreamOptions & Partial<C>): AsyncIterable<T>;
  close(): Promise<void>;
  dispose(): Promise<void>;
}

export function dataSourceDelay(
  milliseconds: number,
  options?: { signal?: AbortSignal; unref?: boolean },
): Promise<void>;

export function throwIfDataSourceAborted(signal?: AbortSignal): void;

export type DataSourceLike<T = unknown> =
  | DataSource<T>
  | { read(context?: Record<string, unknown>): T | Promise<T>; stream?(options?: DataSourceStreamOptions): AsyncIterable<T>; close?(): unknown; dispose?(): unknown }
  | ((context?: Record<string, unknown>) => T | Promise<T>);

export interface DataSourceRegistrySnapshot {
  closed: boolean;
  size: number;
  sources: Array<{
    name: string;
    type: string;
    readable: boolean;
    streamable: boolean;
    disposable: boolean;
  }>;
}

export class DataSourceRegistry {
  readonly _closed: boolean;
  set<T = unknown>(name: string, source: DataSourceLike<T>): this;
  register<T = unknown>(name: string, source: DataSourceLike<T>): () => boolean;
  get<T = unknown>(name: string): DataSourceLike<T> | null;
  getOrFail<T = unknown>(name: string): DataSourceLike<T>;
  has(name: string): boolean;
  delete(name: string): boolean;
  remove(name: string, options?: { close?: boolean; expected?: DataSourceLike }): Promise<boolean>;
  list(): string[];
  entries(): Array<[string, DataSourceLike]>;
  read<T = unknown>(name: string, context?: Record<string, unknown>): Promise<T>;
  stream<T = unknown>(name: string, options?: DataSourceStreamOptions): AsyncIterable<T>;
  snapshot(): DataSourceRegistrySnapshot;
  close(): Promise<void>;
  dispose(): Promise<void>;
}

export interface HttpDataSourceOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRequestBytes?: number;
  maxRedirects?: number;
  followRedirects?: boolean;
  headers?: Record<string, string>;
}

export interface HttpDataSourceRequestOptions extends HttpDataSourceOptions {
  signal?: AbortSignal;
  method?: string;
  body?: string | Uint8Array;
  encoding?: string;
  reviver?: (this: unknown, key: string, value: unknown) => unknown;
}

export interface HttpDataSourceResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Uint8Array;
  bytes: number;
  url: string;
  redirects: number;
}

export class HttpDataSource {
  constructor(options?: HttpDataSourceOptions);
  readonly timeoutMs: number;
  readonly maxBytes: number;
  readonly maxRequestBytes: number;
  readonly maxRedirects: number;
  readonly followRedirects: boolean;
  readonly headers: Readonly<Record<string, string>>;
  request(url: string | URL, options?: HttpDataSourceRequestOptions): Promise<HttpDataSourceResponse>;
  json<T = unknown>(url: string | URL, options?: HttpDataSourceRequestOptions): Promise<T>;
}

export interface FetchHeadersLike {
  get(name: string): string | null;
  entries?(): IterableIterator<[string, string]>;
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  statusText?: string;
  url?: string;
  headers?: FetchHeadersLike;
  body?: AsyncIterable<Uint8Array> | null;
  arrayBuffer?(): Promise<ArrayBuffer>;
}

export type FetchLike = (
  input: string | URL,
  init?: Record<string, unknown>,
) => Promise<FetchResponseLike>;

export interface HttpJsonDataSourceOptions<T = unknown> {
  fetch?: FetchLike;
  url?: string | URL;
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  requireJsonContentType?: boolean;
  reviver?: (this: unknown, key: string, value: unknown) => unknown;
  select?: (value: unknown) => T;
}

export interface HttpJsonReadContext extends DataSourceReadContext {
  url?: string | URL;
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: unknown;
  encoding?: string;
  requireJsonContentType?: boolean;
  includeResponse?: boolean;
  reviver?: (this: unknown, key: string, value: unknown) => unknown;
  fetchOptions?: Record<string, unknown>;
}

export interface HttpJsonResponseEnvelope<T = unknown> {
  value: T;
  statusCode: number;
  headers: Record<string, string>;
  bytes: number;
  url: string;
}

export class HttpJsonDataSource<T = unknown> extends DataSource<T, HttpJsonReadContext> {
  constructor(options?: HttpJsonDataSourceOptions<T>);
  read(context?: HttpJsonReadContext & { includeResponse?: false }): Promise<T>;
  read(context: HttpJsonReadContext & { includeResponse: true }): Promise<HttpJsonResponseEnvelope<T>>;
}
