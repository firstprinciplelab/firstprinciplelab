export interface ReadableLike extends AsyncIterable<Uint8Array> {
  readableEnded?: boolean;
  destroyed?: boolean;
  pipe<T>(destination: T, options?: { end?: boolean }): T;
  pause?(): this;
  resume?(): this;
  destroy?(error?: Error): this;
  on?(event: string | symbol, listener: (...args: any[]) => void): this;
  once?(event: string | symbol, listener: (...args: any[]) => void): this;
  off?(event: string | symbol, listener: (...args: any[]) => void): this;
}

export interface WritableLike {
  writableEnded?: boolean;
  writableFinished?: boolean;
  destroyed?: boolean;
  write(chunk: string | Uint8Array, encoding?: string | ((error?: Error | null) => void), callback?: (error?: Error | null) => void): boolean;
  end(chunk?: string | Uint8Array, encoding?: string | (() => void), callback?: () => void): this;
  destroy(error?: Error): this;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
}

export interface IncomingMessageLike extends ReadableLike {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  httpVersionMajor?: number;
  complete?: boolean;
  aborted?: boolean;
  socket: any;
}

export interface ServerResponseLike extends WritableLike {
  statusCode: number;
  headersSent: boolean;
  setHeader(name: string, value: number | string | readonly string[]): this;
  getHeader(name: string): number | string | string[] | undefined;
  hasHeader(name: string): boolean;
  removeHeader(name: string): void;
  writeHead(statusCode: number, statusMessage?: string | Record<string, unknown>, headers?: Record<string, unknown>): this;
  flushHeaders?(): void;
}

export interface NativeServerLike {
  listening: boolean;
  maxConnections?: number;
  maxHeadersCount?: number;
  maxRequestsPerSocket?: number;
  requestTimeout?: number;
  headersTimeout?: number;
  keepAliveTimeout?: number;
  timeout?: number;
  listen(...args: any[]): this;
  close(callback?: (error?: Error) => void): this;
  address(): unknown;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
}

export type Awaitable<T> = T | Promise<T>;
export type Dictionary<T = unknown> = Record<string, T>;
export type HttpProfile = 'compat' | 'safe' | 'strict' | 'enterprise' | 'ultra' | 'v1' | 'production';
export type Next = (error?: unknown | 'route' | 'router') => unknown;

export interface TraceContext {
  traceId: string;
  parentId: string;
  flags: string;
}

export interface RequestContext {
  id: string;
  requestId: string;
  createdAt: number;
  startedAt: number;
  app?: Application;
  server?: unknown;
  serverState?: unknown;
  req?: RawRequest;
  res?: RawResponse;
  signal: AbortSignal;
  abortController: AbortController;
  trace: TraceContext | null;
  transport: string;
  adapter: boolean;
  adapterContext: unknown;
  route?: RouteLayer | null;
  routeName?: string | null;
  parentId?: string | null;
  tenant?: unknown;
  user?: unknown;
  tenantId?: string | null;
  userId?: string | null;
  state: Dictionary;
  aborted: boolean;
  abort(reason?: unknown): void;
  release(): boolean;
  throwIfAborted(): void;
  elapsedMs(): number;
  get<T = unknown>(key: string, fallback?: T): T;
  set(key: string, value: unknown): this;
  has(key: string): boolean;
  delete(key: string): boolean;
  toJSON(): Dictionary;
}

export interface RawRequest<
  Params extends Dictionary = Dictionary<string>,
  ResBody = unknown,
  ReqBody = unknown,
  Query extends Dictionary = Dictionary<string | string[]>,
  Locals extends Dictionary = Dictionary,
> extends IncomingMessageLike {
  app: Application;
  res: RawResponse<ResBody, Locals>;
  params: Params;
  query: Query;
  body: ReqBody;
  files?: MultipartFile[];
  baseUrl: string;
  originalUrl: string;
  readonly path: string;
  readonly protocol: string;
  readonly secure: boolean;
  readonly hostname: string;
  readonly subdomains: string[];
  readonly ip: string | null;
  readonly ips: string[];
  readonly fresh: boolean;
  readonly stale: boolean;
  readonly xhr: boolean;
  readonly cookies: Record<string, string>;
  readonly wantsJson: boolean;
  readonly fullUrl: string;
  id: string | null;
  context: RequestContext | null;
  signal: AbortSignal | null;
  abortController: AbortController | null;
  route: RouteLayer | null;
  routeName: string | null;
  domainParams: Dictionary<string> | null;
  user?: unknown;
  auth?: unknown;
  session?: unknown;
  get(name: string): string | string[] | undefined;
  header(name: string): string | string[] | undefined;
  accepts(): string[];
  accepts(...types: string[]): string | false;
  acceptsEncodings(): string[];
  acceptsEncodings(...encodings: string[]): string | false;
  acceptsLanguages(): string[];
  acceptsLanguages(...languages: string[]): string | false;
  is(...types: string[]): string | false;
  range(size: number, options?: { combine?: boolean }): Array<{ start: number; end: number }> | -1 | -2;
  throwIfAborted(): void;
  routeIs(...patterns: string[]): boolean;
  input<T = unknown>(key: string, fallback?: T): T;
  only(...keys: string[]): Dictionary;
  except(...keys: string[]): Dictionary;
}

export interface CookieOptions {
  domain?: string;
  path?: string;
  expires?: Date;
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: boolean | 'strict' | 'lax' | 'none' | 'Strict' | 'Lax' | 'None';
  priority?: 'low' | 'medium' | 'high' | 'Low' | 'Medium' | 'High';
  partitioned?: boolean;
  encode?: (value: string) => string;
}

export interface SendFileOptions {
  root?: string;
  headers?: Dictionary<string | number | readonly string[]>;
  dotfiles?: 'allow' | 'deny' | 'ignore';
  acceptRanges?: boolean;
  cacheControl?: boolean;
  immutable?: boolean;
  maxAge?: number | string;
  lastModified?: boolean;
  etag?: boolean;
  followSymlinks?: boolean;
  precompressed?: boolean;
  responder?: FileResponder;
  signal?: AbortSignal;
}

export interface SseSendOptions {
  id?: string | number;
  event?: string;
  retry?: number;
  replacer?: (key: string, value: unknown) => unknown;
  spaces?: number;
  bigint?: 'error' | 'string';
}

export class SseWriter {
  readonly res: RawResponse;
  closed: boolean;
  heartbeatMs: number;
  send(data: unknown, options?: SseSendOptions): Promise<boolean>;
  event(name: string, data: unknown, options?: SseSendOptions): Promise<boolean>;
  comment(value?: string): this;
  close(): void;
}

export interface RawResponse<ResBody = unknown, Locals extends Dictionary = Dictionary> extends ServerResponseLike {
  app: Application;
  req: RawRequest<any, ResBody, any, any, Locals>;
  locals: Locals;
  context?: RequestContext;
  status(code: number): this;
  set(field: string, value: string | number | readonly string[]): this;
  set(fields: Dictionary<string | number | readonly string[]>): this;
  get(field: string): number | string | string[] | undefined;
  append(field: string, value: string | readonly string[]): this;
  remove(field: string): this;
  type(extOrType: string): this;
  vary(field: string): this;
  format(map: Dictionary<((this: RawResponse<ResBody, Locals>) => unknown) | undefined> & { default?: (this: RawResponse<ResBody, Locals>) => unknown }): unknown;
  send(body?: ResBody): this;
  json(value: ResBody): this;
  jsonAsync(value: ResBody, options?: Dictionary): Promise<this>;
  problem(status: number, problem?: Dictionary): this;
  problem(problem: Dictionary & { status?: number }): this;
  sendStatus(code: number): this;
  location(url: string): this;
  redirect(url: string): this;
  redirect(status: number, url: string): this;
  cookie(name: string, value: unknown, options?: CookieOptions): this;
  clearCookie(name: string, options?: CookieOptions): this;
  attachment(filename?: string): this;
  render(viewName: string, data?: Dictionary, options?: Dictionary): Promise<this>;
  ok(value?: ResBody): this;
  created(value?: ResBody | null, location?: string | null): this;
  accepted(value?: ResBody | null): this;
  noContent(): this;
  sendFile(path: string, options?: SendFileOptions, callback?: (error?: Error | null) => void): this;
  sendFileAsync(path: string, options?: SendFileOptions): Promise<this>;
  download(path: string, filename?: string | null, options?: SendFileOptions, callback?: (error?: Error | null) => void): this;
  sendStream(stream: ReadableLike, options?: { type?: string; headers?: Dictionary; signal?: AbortSignal }): Promise<this>;
  ndjson(iterable: AsyncIterable<unknown> | Iterable<unknown>, options?: Dictionary): Promise<this>;
  sse(options?: { status?: number; cacheControl?: string; heartbeatMs?: number; retry?: number }): SseWriter;
  cache(value?: string | { private?: boolean; maxAge?: number; sMaxAge?: number; immutable?: boolean; noStore?: boolean; mustRevalidate?: boolean }): this;
  noCache(): this;
  etag(value: string): this;
  lastModified(value: string | number | Date): this;
  onFinish(callback: (req: RawRequest, res: this) => void): this;
}

export type RequestHandler<
  Params extends Dictionary = Dictionary<string>,
  ResBody = unknown,
  ReqBody = unknown,
  Query extends Dictionary = Dictionary,
  Locals extends Dictionary = Dictionary,
> = (req: RawRequest<Params, ResBody, ReqBody, Query, Locals>, res: RawResponse<ResBody, Locals>, next: Next) => unknown;

export type ErrorRequestHandler = (error: unknown, req: RawRequest, res: RawResponse, next: Next) => unknown;
export type HandlerObject = { handle: RequestHandler | ErrorRequestHandler };
export type ControllerDescriptor = [object | string | (new (...args: any[]) => object), string | symbol];
export type HandlerLike = ((...args: any[]) => unknown) | HandlerObject | ControllerDescriptor | string;

export interface RouteGroupOptions {
  prefix?: string;
  name?: string;
  as?: string;
  middleware?: HandlerLike | HandlerLike[];
  where?: Dictionary<string | RegExp | ((value: string, req: RawRequest, params: Dictionary) => boolean)>;
  domain?: string | RegExp | ((hostname: string, req: RawRequest) => boolean);
  version?: string | number;
  timeout?: number | string;
  timeoutMs?: number;
  meta?: Dictionary;
  tags?: string[];
}

export interface RouteManifestEntry {
  method: string;
  path: string;
  name: string | null;
  order: number;
  middleware: string[];
  constraints: Dictionary;
  domain: unknown;
  version: unknown;
  timeoutMs: number;
  meta: Dictionary;
  tags: string[];
}

export interface RouteManifest {
  readonly schemaVersion: 1;
  readonly routeCount: number;
  readonly namedRouteCount: number;
  readonly methods: Readonly<Record<string, number>>;
  readonly routes: readonly RouteManifestEntry[];
}

export class RouteLayer {
  readonly kind: 'route';
  readonly order: number;
  readonly method: string;
  readonly path: string;
  handlers: HandlerLike[];
  middlewareStack: HandlerLike[];
  name: string | null;
  meta: Dictionary;
  timeoutMs: number;
  addMiddleware(...handlers: HandlerLike[]): this;
  where(name: string, rule: string | RegExp | Function): this;
  toJSON(): RouteManifestEntry;
}

export interface ResourceRegistrar {
  middleware(...handlers: HandlerLike[]): this;
  where(name: string, rule: string | RegExp | Function): this;
  domain(value: string | RegExp | Function): this;
  meta(value: Dictionary): this;
}

export interface RouteGroupBuilder {
  prefix(value: string): this;
  name(value: string): this;
  middleware(...handlers: HandlerLike[]): this;
  where(value: Dictionary): this;
  domain(value: string | RegExp | Function): this;
  version(value: string | number): this;
  timeout(value: number | string): this;
  meta(value: Dictionary): this;
  group(callback: (router: Router) => unknown): Router | Promise<Router>;
}

export interface Router extends RequestHandler {
  use(...handlers: HandlerLike[]): this;
  use(path: string, ...handlers: HandlerLike[]): this;
  route<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(method: string, path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  route(method: string, path: string, ...handlers: HandlerLike[]): this;
  all<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  all(path: string, ...handlers: HandlerLike[]): this;
  get<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  get(path: string, handler: HandlerLike, ...handlers: HandlerLike[]): this;
  post<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  post(path: string, ...handlers: HandlerLike[]): this;
  put<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  put(path: string, ...handlers: HandlerLike[]): this;
  patch<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  patch(path: string, ...handlers: HandlerLike[]): this;
  delete<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  delete(path: string, ...handlers: HandlerLike[]): this;
  options<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  options(path: string, ...handlers: HandlerLike[]): this;
  head<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  head(path: string, ...handlers: HandlerLike[]): this;
  param(name: string, callback: (req: RawRequest, res: RawResponse, next: Next, value: string, name: string) => unknown): this;
  name(value: string): this;
  middleware(...handlers: HandlerLike[]): this;
  withoutMiddleware(...handlers: HandlerLike[]): this;
  where(name: string, rule: string | RegExp | Function): this;
  whereNumber(name: string): this;
  whereAlpha(name: string): this;
  whereAlphaNumeric(name: string): this;
  whereUuid(name: string): this;
  domain(value: string | RegExp | Function): this;
  version(value: string | number): this;
  timeout(value: number | string): this;
  meta(value: Dictionary): this;
  meta(key: string, value: unknown): this;
  tag(...values: Array<string | string[]>): this;
  aliasMiddleware(name: string, handler: HandlerLike): this;
  group(options: RouteGroupOptions, callback: (router: Router) => unknown): this | Promise<this>;
  prefix(prefix: string): RouteGroupBuilder;
  resource(uri: string, controller: object | string | (new (...args: any[]) => object), options?: Dictionary): ResourceRegistrar;
  apiResource(uri: string, controller: object | string | (new (...args: any[]) => object), options?: Dictionary): ResourceRegistrar;
  resources(definitions: Dictionary<object | string | (new (...args: any[]) => object)>, options?: Dictionary): ResourceRegistrar[];
  redirect(from: string, to: string, status?: number): this;
  view(path: string, viewName: string, data?: Dictionary | ((req: RawRequest) => Awaitable<Dictionary>)): this;
  fallback(...handlers: HandlerLike[]): this;
  routeByName(name: string): RouteLayer | null;
  url(name: string, params?: Dictionary, query?: Dictionary): string;
  routes(): RouteLayer[];
  compileRoutes(): this;
  manifest(): RouteManifest;
  allowedMethods(requestOrPath: RawRequest | string, request?: RawRequest): string[];
  printRoutes(): string;
  explain(method: string, url: string): Dictionary;
  freezeRoutes(): this;
  unfreezeRoutes(): this;
  diagnostics(): any;
  clearDiagnostics(): this;
  handle(req: RawRequest, res: RawResponse, out?: Next): unknown;
}

export interface HttpServerOptions {
  https?: Dictionary;
  tls?: Dictionary;
  timeouts?: {
    requestTimeout?: number;
    headersTimeout?: number;
    keepAliveTimeout?: number;
    socketTimeout?: number;
    handlerTimeout?: number;
    timeoutDestroyDelay?: number;
    connectionsCheckingInterval?: number;
  };
  limits?: {
    maxHeaderSize?: number;
    maxHeadersCount?: number;
    maxRequestTargetBytes?: number;
    maxPathSegments?: number;
    maxActiveRequests?: number;
    maxConnections?: number;
    maxRequestsPerSocket?: number;
  };
  gracefulShutdown?: { timeoutMs?: number; retryAfterSeconds?: number; closeUpgrades?: boolean; force?: boolean };
  handlerTimeout?: number;
  maxActiveRequests?: number;
  maxConnections?: number;
  maxHeaderSize?: number;
  rejectNewRequestsWhileDraining?: boolean;
  requireHostHeader?: boolean;
  noDelay?: boolean;
  clientError?: (error: Error, socket: unknown, server: ManagedServer) => unknown;
  checkContinue?: (req: RawRequest, res: RawResponse, server: ManagedServer) => Awaitable<boolean | void>;
  onRequestRejected?: (error: HttpError, req: RawRequest, res: RawResponse) => unknown;
  /** Opt into the lightweight HTTP/1 request tracker when all incompatible features are disabled. */
  fastPath?: boolean;
}

export interface ManagedServer extends NativeServerLike {
  readonly activeRequests: number;
  readonly activeConnections: number;
  readonly activeUpgrades: number;
  readonly draining: boolean;
  isDraining(): boolean;
  health(): Dictionary;
  diagnostics(): Dictionary;
  beginDrain(): this;
  gracefulClose(options?: { timeoutMs?: number; force?: boolean; closeUpgrades?: boolean }): Promise<Dictionary>;
  closeGracefully(options?: Dictionary): Promise<Dictionary>;
  drain(options?: Dictionary): Promise<Dictionary>;
  waitForIdle(timeoutMs?: number): Promise<this>;
  whenListening(): Promise<this>;
  ready(): Promise<this>;
  reloadTls(options: Dictionary): this;
  registerUpgrade(path: string | ((req: RawRequest, socket: unknown, head: Uint8Array, server: this) => unknown), handler?: Function, options?: Dictionary): () => void;
  useUpgrade(handler: Function, options?: Dictionary): () => void;
  registerUpgradedSocket(socket: unknown): unknown;
}


export interface Http2ServerOptions extends Dictionary {
  https?: Dictionary;
  tls?: Dictionary;
  allowHTTP1?: boolean;
  maxBodyBytes?: number;
  maxResponseBytes?: number;
  maxActiveStreams?: number;
  retryAfterSeconds?: number;
  gracefulTimeoutMs?: number;
}
export interface ManagedHttp2Server extends NativeServerLike {
  readonly activeStreams: number;
  readonly activeSessions: number;
  readonly draining: boolean;
  health(): Dictionary;
  diagnostics(): Dictionary;
  beginDrain(): this;
  gracefulClose(options?: { timeoutMs?: number; force?: boolean }): Promise<Dictionary>;
  closeGracefully(options?: Dictionary): Promise<Dictionary>;
  drain(options?: Dictionary): Promise<Dictionary>;
  waitForIdle(timeoutMs?: number): Promise<this>;
  whenListening(): Promise<this>;
  ready(): Promise<this>;
  reloadTls(options: Dictionary): this;
}
export function createHttp2Server(app: Application, options?: Http2ServerOptions): ManagedHttp2Server;

export interface Plugin {
  name?: string;
  requires?: string[];
  dependencies?: string[];
  register?(app: Application, options: Dictionary): Awaitable<void>;
  boot?(app: Application, options: Dictionary): Awaitable<void>;
  ready?(app: Application, options: Dictionary): Awaitable<void>;
  drain?(app: Application, options: Dictionary): Awaitable<void>;
  close?(app: Application, options: Dictionary): Awaitable<void>;
}

export type HookPhase = 'onRegister' | 'onReady' | 'onRequest' | 'preRouting' | 'preHandler' | 'onSend' | 'onResponse' | 'onError' | 'onTimeout' | 'onDrain' | 'onClose' | string;

export interface ApplicationOptions {
  profile?: HttpProfile;
  env?: string;
  settings?: Dictionary;
  server?: HttpServerOptions;
  router?: Dictionary;
  context?: Dictionary;
  metrics?: Dictionary;
  diagnostics?: Dictionary;
  hooks?: Dictionary;
  files?: Dictionary;
  security?: Dictionary;
  secureHeaders?: Dictionary | false;
  eventLoop?: Dictionary;
  handlerResolver?: Function;
  onNotFound?: RequestHandler;
  onError?: ErrorRequestHandler;
  onLateError?: (error: unknown, req: RawRequest, res: RawResponse) => unknown;
  fileResponder?: FileResponder;
  maxListeners?: number;
}

export interface Application extends Router {
  settings: Dictionary;
  config: Readonly<Dictionary>;
  locals: Dictionary;
  set(name: string, value: unknown): this;
  get(name: string): unknown;
  get<Params extends Dictionary = Dictionary<string>, ResBody = unknown, ReqBody = unknown, Query extends Dictionary = Dictionary, Locals extends Dictionary = Dictionary>(path: string, handler: RequestHandler<Params, ResBody, ReqBody, Query, Locals>, ...handlers: HandlerLike[]): this;
  get(path: string, handler: HandlerLike, ...handlers: HandlerLike[]): this;
  enable(name: string): this;
  disable(name: string): this;
  enabled(name: string): boolean;
  disabled(name: string): boolean;
  configuration(): Readonly<Dictionary>;
  configGet<T = unknown>(path: string, fallback?: T): T;
  profile(): string;
  profile(name: HttpProfile): this;
  on(name: string | symbol, listener: (...args: any[]) => void): this;
  once(name: string | symbol, listener: (...args: any[]) => void): this;
  off(name: string | symbol, listener: (...args: any[]) => void): this;
  emit(name: string | symbol, ...args: any[]): boolean;
  listenerCount(name: string | symbol): number;
  onNotFound(handler: RequestHandler): this;
  onError(handler: ErrorRequestHandler): this;
  addHook(phase: HookPhase, hook: (...args: any[]) => unknown, options?: { priority?: number; name?: string; plugin?: string }): this;
  register(plugin: Plugin | ((app: this, options: Dictionary) => Awaitable<void>), options?: { duplicate?: 'reject' | 'ignore' }): this;
  usePlugin(plugin: Plugin | ((app: this, options: Dictionary) => Awaitable<void>), options?: Dictionary): this;
  decorate(name: string, value: unknown, options?: Dictionary): this;
  decorateRequest(name: string, value: unknown, options?: Dictionary & { factory?: boolean }): this;
  decorateResponse(name: string, value: unknown, options?: Dictionary & { factory?: boolean }): this;
  setHandlerResolver(resolver: Function | null): this;
  resolveHandler(descriptor: unknown, req: RawRequest, res: RawResponse): Function | null;
  ready(): Promise<this>;
  boot(): Promise<this>;
  createServer(options?: HttpServerOptions): ManagedServer;
  listen(...args: any[]): ManagedServer;
  start(...args: any[]): Promise<ManagedServer>;
  listenTls(tls: Dictionary, ...args: any[]): ManagedServer;
  createHttp2Server(options?: Http2ServerOptions): ManagedHttp2Server;
  listenHttp2(options?: Http2ServerOptions & { listen?: Dictionary }, ...args: any[]): ManagedHttp2Server;
  startHttp2(options?: Http2ServerOptions & { listen?: Dictionary }, ...args: any[]): Promise<ManagedHttp2Server>;
  manageSignals(options?: SignalManagerOptions): SignalManager;
  context(): RequestContext | null;
  currentContext(): RequestContext | null;
  metrics(format?: 'snapshot'): HttpMetricsSnapshot & { eventLoop: EventLoopSnapshot };
  metrics(format: 'prometheus'): string;
  metricsText(): string;
  eventLoop(): EventLoopSnapshot;
  diagnostics(): Dictionary;
  health(): Dictionary;
  drain(options?: Dictionary): Promise<Dictionary>;
  close(options?: Dictionary): Promise<Dictionary>;
}

export function App(options?: ApplicationOptions): Application;
export function createApp(options?: ApplicationOptions): Application;
export function Router(options?: Dictionary): Router;
export function createHttp1Server(app: Application, options?: HttpServerOptions): ManagedServer;


export interface SignalTarget {
  on(signal: string, listener: () => void): unknown;
  off?(signal: string, listener: () => void): unknown;
  removeListener?(signal: string, listener: () => void): unknown;
}
export interface SignalManagerOptions {
  target?: SignalTarget;
  signals?: string | string[];
  timeoutMs?: number;
  gracefulTimeoutMs?: number;
  exitCode?: number;
  errorExitCode?: number;
  setExitCode?: boolean;
  forceExit?: boolean;
  unrefTimer?: boolean;
  close?: Dictionary;
  onSignal?: (signal: string, app: Application, manager: SignalManager) => Awaitable<void>;
  onClosed?: (result: Dictionary, signal: string, manager: SignalManager) => Awaitable<void>;
  onError?: (error: Error, signal: string, manager: SignalManager) => Awaitable<void>;
}
export class SignalManager {
  constructor(app: Application | { close(options?: Dictionary): Promise<Dictionary> }, options?: SignalManagerOptions);
  app: Application | { close(options?: Dictionary): Promise<Dictionary> };
  installed: boolean;
  closing: boolean;
  closed: boolean;
  lastSignal: string | null;
  lastError: Error | null;
  install(): this;
  uninstall(): this;
  handle(signal?: string): Promise<Dictionary>;
  snapshot(): Dictionary;
}
export function manageSignals(app: Application | { close(options?: Dictionary): Promise<Dictionary> }, options?: SignalManagerOptions): SignalManager;

export function prepareNodeRequestResponse(req: IncomingMessageLike, res: ServerResponseLike, app?: Application | null): { req: RawRequest; res: RawResponse };
export function createNodeHandler(app: Application, options?: { out?: Next; transport?: string }): (req: IncomingMessageLike, res: ServerResponseLike) => unknown;
export interface AdapterLifecycleOptions {
  transport?: string;
  context?: unknown;
  force?: boolean;
  automatic?: boolean;
  requestBytes?: number | (() => number | undefined);
  responseBytes?: number | (() => number | undefined);
}
export interface AdapterLifecycle {
  context: RequestContext | null;
  finalize(event?: string, error?: Error | null): boolean;
  readonly finalized: boolean;
}
export function attachAdapterLifecycle(app: Application, req: RawRequest, res: RawResponse, options?: AdapterLifecycleOptions): AdapterLifecycle | null;

export interface FetchAdapterOptions {
  transport?: string;
  maxBodyBytes?: number;
  maxResponseBytes?: number;
  remoteAddress?: string | ((request: Request) => string | undefined);
  requestInit?: RequestInit;
  context?: unknown;
}
export function dispatchFetch(app: Application, request: Request | string | URL, options?: FetchAdapterOptions): Promise<Response>;
export function createFetchHandler(app: Application, options?: FetchAdapterOptions): (request: Request, context?: unknown) => Promise<Response>;
export const createServerlessHandler: typeof createFetchHandler;

export interface BodyReaderOptions {
  limit?: number | string;
  limitBytes?: number;
  compressedLimit?: number | string;
  decompressedLimit?: number | string;
  timeout?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  decompress?: boolean;
  verify?: (req: RawRequest, buffer: Uint8Array) => Awaitable<void>;
  cache?: boolean;
}

export class BodyReader {
  constructor(options?: BodyReaderOptions);
  read(req: RawRequest, options?: BodyReaderOptions): Promise<Uint8Array>;
}
export function readBody(req: RawRequest, options?: BodyReaderOptions): Promise<Uint8Array>;
export function json(options?: Dictionary): RequestHandler;
export function urlencoded(options?: Dictionary): RequestHandler;
export function text(options?: Dictionary): RequestHandler;
export function raw(options?: Dictionary): RequestHandler;
export function ndjson(options?: Dictionary): RequestHandler;
export function multipart(options?: Dictionary): RequestHandler;
export function parseMultipart(req: RawRequest, options?: Dictionary): Promise<{ fields: Dictionary; files: MultipartFile[]; parts: number; bytes: number }>;

export interface MultipartFile {
  fieldName: string;
  originalName: string;
  filename: string;
  path: string | null;
  mimeType: string;
  encoding: string;
  size: number;
  headers: Dictionary<string>;
  metadata?: unknown;
}

export class MultipartParser {
  constructor(options?: Dictionary);
  parse(req: RawRequest, boundary: string): Promise<{ fields: Dictionary; files: MultipartFile[]; parts: number; bytes: number }>;
}

export function serveStatic(root: string, options?: Dictionary): RequestHandler;
export function compress(options?: Dictionary): RequestHandler;
export interface EncodingPreference { token: string; q: number; order: number }
export function parseAcceptEncoding(header?: string): EncodingPreference[];
export function pickEncoding(header?: string, supported?: string[]): string | null;
export function negotiateContentEncoding(header?: string, supported?: string[]): { encoding: string | null; acceptable: boolean; preferences: EncodingPreference[] };

export class FileResponder {
  constructor(options?: Dictionary);
  send(req: RawRequest, res: RawResponse, path: string, options?: SendFileOptions): Promise<RawResponse>;
  clearCache(): this;
}
export class FileMetadataCache {
  constructor(options?: Dictionary);
  get(path: string): unknown;
  set(path: string, value: unknown): unknown;
  delete(path: string): boolean;
  clear(): void;
}
export function sendFile(req: RawRequest, res: RawResponse, path: string, options?: SendFileOptions): Promise<RawResponse>;
export function contentDisposition(filename: string, type?: 'attachment' | 'inline'): string;
export const formatContentDisposition: typeof contentDisposition;

export interface HttpErrorOptions {
  status?: number;
  statusCode?: number;
  code?: string;
  expose?: boolean;
  headers?: Dictionary<string>;
  details?: unknown;
  cause?: unknown;
  retryAfter?: number;
}
export class HttpError extends Error {
  constructor(message?: string, options?: HttpErrorOptions);
  status: number;
  statusCode: number;
  code: string;
  expose: boolean;
  headers: Dictionary<string>;
  details: unknown;
  retryAfter?: number;
  toJSON(options?: Dictionary): Dictionary;
}
export class BadRequestError extends HttpError {}
export class UnauthorizedError extends HttpError {}
export class ForbiddenError extends HttpError {}
export class NotFoundError extends HttpError {}
export class MethodNotAllowedError extends HttpError {}
export class NotAcceptableError extends HttpError {}
export class RequestTimeoutError extends HttpError {}
export class ConflictError extends HttpError {}
export class PayloadTooLargeError extends HttpError {}
export class UriTooLongError extends HttpError {}
export class RequestHeaderFieldsTooLargeError extends HttpError {}
export class UnsupportedMediaTypeError extends HttpError {}
export class RangeNotSatisfiableError extends HttpError {}
export class UnprocessableEntityError extends HttpError {}
export class TooManyRequestsError extends HttpError {}
export class ClientAbortedError extends HttpError {}
export class ServiceUnavailableError extends HttpError {}
export class ConfigurationError extends HttpError {}
export function asHttpError(error: unknown, fallbackStatus?: number): HttpError;
export function isHttpError(error: unknown): error is HttpError;
export function statusMessage(status: number): string;

export function secureHeaders(options?: Dictionary): RequestHandler;
export function cors(options?: Dictionary): RequestHandler;
export function trustedProxy(options?: Dictionary): RequestHandler;
export function compileTrustProxy(value: unknown): (address: string, hop?: number) => boolean;
export function normalizeProxyAddress(value: string): string;
export function hostPolicy(options?: Dictionary): RequestHandler;
export function requestLimits(options?: Dictionary): RequestHandler;
export class MemoryRateLimitStore {
  constructor(options?: Dictionary);
  increment(key: string, windowMs: number, now?: number): Awaitable<{ count: number; resetAt: number }>;
  reset(key?: string): void;
  close(): void;
  snapshot(): Dictionary;
}
export function rateLimit(options?: Dictionary): RequestHandler;

export interface HttpMetricsSnapshot {
  enabled: boolean;
  uptimeMs: number;
  requestsTotal: number;
  activeRequests: number;
  activeConnections: number;
  errorsTotal: number;
  clientErrorsTotal: number;
  serverErrorsTotal: number;
  abortedTotal: number;
  timeoutsTotal: number;
  requestBytesTotal: number;
  responseBytesTotal: number;
  durationSeconds: Dictionary;
  ttfbSeconds: Dictionary;
  routeMatchSeconds: { count: number; sum: number };
  bodyParseSeconds: { count: number; sum: number };
  statuses: Dictionary<number>;
  methods: Dictionary<number>;
  routes: Dictionary<number>;
  routeErrors: Dictionary<number>;
  compression: { inputBytes: number; outputBytes: number; savedBytes: number };
}
export class HttpMetrics {
  constructor(options?: Dictionary);
  enabled: boolean;
  prefix: string;
  begin(req: RawRequest): unknown;
  finish(token: unknown, req: RawRequest, res: RawResponse, options?: Dictionary): void;
  connectionOpened(): void;
  connectionClosed(): void;
  recordCompression(inputBytes: number, outputBytes: number): void;
  recordRouteMatch(durationMs: number): void;
  recordBodyParse(durationMs: number): void;
  reset(): this;
  snapshot(): HttpMetricsSnapshot;
  prometheus(): string;
}
export class Diagnostics {
  constructor(options?: Dictionary);
  record(entry: unknown, message?: string, details?: unknown, level?: string): unknown;
  list(options?: { code?: string | null; level?: string | null; limit?: number }): Dictionary[];
  snapshot(): { capacity: number; size: number; dropped: number; counts: Dictionary<number>; recent: Dictionary[] };
  clear(): this;
}
export interface EventLoopSnapshot { enabled: boolean; minMs?: number; maxMs?: number; meanMs?: number; stddevMs?: number; p50Ms?: number; p95Ms?: number; p99Ms?: number; utilization?: number; activeMs?: number; idleMs?: number }
export class EventLoopMonitor {
  constructor(options?: { enabled?: boolean; resolution?: number });
  enabled: boolean;
  snapshot(): EventLoopSnapshot;
  enable(): this;
  disable(): this;
  reset(): this;
  close(): this;
}
export function accessLog(options?: Dictionary): RequestHandler;

export class RequestContextManager {
  constructor(options?: Dictionary);
  enabled: boolean;
  configure(options?: Dictionary): this;
  create(req: RawRequest, res: RawResponse | null, extra?: Dictionary): RequestContext;
  build(req: RawRequest, res: RawResponse | null, extra?: Dictionary): RequestContext;
  bindRequest(req: RawRequest, res: RawResponse | null, context: RequestContext): RequestContext;
  run<T>(context: RequestContext, callback: () => T): T;
  enter(context: RequestContext): RequestContext;
  current(): RequestContext | null;
  get(): RequestContext | null;
  bind<T extends (...args: any[]) => any>(fn: T, context?: RequestContext | null): T;
  release(context: RequestContext): boolean;
  abortAll(reason?: Error): void;
  activeCount(): number;
  disable(): void;
}
export class RequestContextStorage extends RequestContextManager {}
export function createRequestContextManager(options?: Dictionary): RequestContextManager;
export function createRequestContextStorage(options?: Dictionary): RequestContextManager;
export function parseTraceParent(value: string): TraceContext | null;

export class HookRegistry {
  constructor(options?: Dictionary);
  add(name: HookPhase, fn: Function, options?: Dictionary): () => boolean;
  remove(name: HookPhase, fn: Function): boolean;
  has(name: HookPhase): boolean;
  entries(name: HookPhase): Dictionary[];
  compile(name: HookPhase): Function | null;
  run(name: HookPhase, ...args: any[]): unknown;
  runUntil(name: HookPhase, ...args: any[]): unknown;
  runWaterfall(name: HookPhase, value: unknown, ...args: any[]): unknown;
  snapshot(): Dictionary;
}

export class JsonWorkerPool {
  constructor(options?: Dictionary);
  parse(input: string | Uint8Array, options?: Dictionary): Promise<unknown>;
  stringify(value: unknown, options?: Dictionary): Promise<string>;
  snapshot(): Dictionary;
  close(options?: Dictionary): Promise<void>;
}

export interface MimeApi {
  getType(pathOrExtension: string): string | false;
  lookup(pathOrExtension: string): string | false;
  contentType(typeOrExtension: string): string | false;
  extension(type: string): string | false;
  charset(type: string): string | false;
  compressible(type: string): boolean | undefined;
  best(types: string[], options?: Dictionary): { type: string; q?: number } | null;
  [key: string]: unknown;
}
export const mime: MimeApi;

export const security: typeof import('./index.js');
export const errors: typeof import('./index.js');

export function createApplicationSettings(options?: Dictionary & { profile?: HttpProfile }): Readonly<Dictionary>;
export function profileDefaults(name: HttpProfile): Dictionary;
export function normalizeProfile(value?: HttpProfile): Exclude<HttpProfile, 'v1' | 'production'>;
export function legacySettingsFromConfiguration(configuration?: Dictionary): Dictionary;

export interface RawnodeHttpFactory {
  (options?: ApplicationOptions): Application;
  createApp: typeof createApp;
  Router: typeof Router;
  mime: MimeApi;
  json: typeof json;
  urlencoded: typeof urlencoded;
  text: typeof text;
  raw: typeof raw;
  ndjson: typeof ndjson;
  multipart: typeof multipart;
  static: typeof serveStatic;
  compress: typeof compress;
  parseAcceptEncoding: typeof parseAcceptEncoding;
  pickEncoding: typeof pickEncoding;
  negotiateContentEncoding: typeof negotiateContentEncoding;
  security: typeof security;
  errors: typeof errors;
  FileResponder: typeof FileResponder;
  BodyReader: typeof BodyReader;
  createServer: typeof createHttp1Server;
  createHttp2Server: typeof createHttp2Server;
  createNodeHandler: typeof createNodeHandler;
  createFetchHandler: typeof createFetchHandler;
  createServerlessHandler: typeof createServerlessHandler;
  attachAdapterLifecycle: typeof attachAdapterLifecycle;
  manageSignals: typeof manageSignals;
  Request: unknown;
  Response: unknown;
  accessLog: typeof accessLog;
}

declare const rawnodeHttp: RawnodeHttpFactory;
export default rawnodeHttp;
