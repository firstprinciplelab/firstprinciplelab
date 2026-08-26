export type SupportProfileName = 'compat' | 'enterprise' | 'production' | 'strict' | 'test';
export type MaybePromise<T> = T | Promise<T>;

export interface SupportErrorOptions {
  cause?: unknown;
  code?: string;
  status?: number;
  expose?: boolean;
  retryable?: boolean;
  phase?: string | null;
  details?: Record<string, unknown>;
}
export class SupportError extends Error {
  code: string;
  status: number;
  statusCode: number;
  expose: boolean;
  retryable: boolean;
  phase: string | null;
  details: Readonly<Record<string, unknown>>;
  constructor(message: string, options?: SupportErrorOptions);
  toJSON(options?: { stack?: boolean; cause?: boolean }): Record<string, unknown>;
}
export class SupportConfigurationError extends SupportError {}
export class SupportCompatibilityError extends SupportError {}
export class SupportContextError extends SupportError {}
export class FacadeError extends SupportError {}
export class FacadeApplicationUnavailableError extends FacadeError {}
export class FacadeRootNotFoundError extends FacadeError {}
export class FacadeResolutionError extends FacadeError {}
export class FacadeContractError extends FacadeError {}
export class FacadeFrozenError extends FacadeError {}
export class FacadeFakeError extends FacadeError {}
export class PipelineError extends SupportError {}
export class PipelineResolutionError extends PipelineError {}
export class PipelineExecutionError extends PipelineError {}
export class PipelineContractError extends PipelineError {}
export class PipelineNextError extends PipelineExecutionError {}
export class PipelineTimeoutError extends PipelineExecutionError {}
export class PipelineAbortedError extends PipelineExecutionError {}
export class PipelineDepthError extends PipelineContractError {}
export class LegacyAdapterError extends SupportError {}
export class SupportLifecycleError extends SupportError {}

export interface FacadeDescriptor {
  readonly name: string;
  readonly accessors: readonly string[];
  readonly owner: string;
  readonly cache: 'none' | 'context' | 'application' | string;
  readonly requiredMethods: readonly string[];
  readonly aliases: readonly string[];
  readonly metadata: Readonly<Record<string, unknown>>;
}
export class FacadeRegistry {
  constructor(options?: { maxFacades?: number; duplicatePolicy?: string });
  register(name: string, descriptor: Partial<FacadeDescriptor> & { accessor?: string; accessors?: string[] }, options?: { replace?: boolean; replaceAliases?: boolean }): FacadeDescriptor;
  get(nameOrTarget: string | object | Function): FacadeDescriptor | null;
  has(name: string): boolean;
  all(): FacadeDescriptor[];
  freeze(): this;
  unfreeze(): this;
  snapshot(): Readonly<Record<string, unknown>>;
}

export class Facade {
  static app: unknown;
  static setApplication(app: unknown): unknown;
  static clearApplication(app?: unknown): boolean;
  static attachRuntime(app: object, runtime: unknown): unknown;
  static detachRuntime(app: object): void;
  static getApplication<T = unknown>(): T | null;
  static runWithApplication<T>(app: unknown, callback: () => T, options?: Record<string, unknown>): T;
  static runWithApplicationAsync<T>(app: unknown, callback: () => MaybePromise<T>, options?: Record<string, unknown>): Promise<T>;
  static runWithFacades<T>(overrides: Record<string, unknown>, callback: () => T, options?: Record<string, unknown>): T;
  static getAccessor(): string;
  static getAccessors(): string[];
  static accessor(): string;
  static accessors(): string[];
  static resolveFacadeInstance<T = unknown>(options?: Record<string, unknown>): T;
  static resolveFacadeInstanceAsync<T = unknown>(options?: Record<string, unknown>): Promise<T>;
  static getFacadeRoot<T = unknown>(options?: Record<string, unknown>): T;
  static isResolved(): boolean;
  static swap(instance: unknown, options?: Record<string, unknown>): unknown;
  static restore(options?: Record<string, unknown>): boolean;
  static fake<T = unknown>(instance?: T, options?: Record<string, unknown>): T;
  static spy<T = unknown>(options?: Record<string, unknown>): T;
  static isFake(options?: Record<string, unknown>): boolean;
  static partialMock<T = unknown>(overrides?: Record<PropertyKey, unknown>, options?: Record<string, unknown>): T;
  static clearResolvedInstance(options?: Record<string, unknown>): boolean;
  static clearResolvedInstances(options?: Record<string, unknown>): boolean;
  static resolved<T = unknown, R = unknown>(callback: (root: T) => R): R;
  static descriptor(): FacadeDescriptor | null;
  static diagnostics(): Readonly<Record<string, unknown>>;
}
export function createFacade<T extends typeof Facade>(FacadeClass: T, options?: Record<string, unknown>): T;
export function defineFacade(name: string, accessors: string | string[], options?: Record<string, unknown>): typeof Facade;
export function runWithFacadeApplication<T>(app: unknown, callback: () => T, options?: Record<string, unknown>): T;
export function runWithFacades<T>(overrides: Record<string, unknown>, callback: () => T, options?: Record<string, unknown>): T;
export function getFacadeApplication<T = unknown>(): T | null;
export const FACADE_METADATA: symbol;
export const defaultFacadeRegistry: FacadeRegistry;
export function inspectFacade(facade: unknown): string;

export const Access: typeof Facade;
export const Auth: typeof Facade;
export const Cache: typeof Facade;
export const CodeHighlighter: typeof Facade;
export const Highlighter: typeof Facade;
export const Editor: typeof Facade;
export const Event: typeof Facade;
export const Log: typeof Facade;
export const Monitor: typeof Facade;
export const Route: typeof Facade;
export const Router: typeof Facade;
export const Security: typeof Facade;
export const Storage: typeof Facade;

export interface PipelineDescriptorInput {
  use?: unknown;
  target?: unknown;
  pipe?: unknown;
  middleware?: unknown;
  handler?: unknown;
  name?: string;
  parameters?: unknown[];
  params?: unknown[];
  protocol?: string;
  method?: string;
  signature?: 'auto' | 'context' | 'passable' | 'native' | 'socket';
  timeoutMs?: number;
  when?: boolean | ((context: PipelineContext) => boolean);
  unless?: boolean | ((context: PipelineContext) => boolean);
  protocols?: string[];
  tags?: string[];
  metadata?: Record<string, unknown>;
  required?: boolean;
}
export type PipelineEntry = string | Function | object | PipelineDescriptorInput;
export class PipelineDescriptor {
  constructor(input: PipelineEntry, options?: Record<string, unknown>);
  readonly name: string;
  readonly display: string;
  readonly target: unknown;
  readonly parameters: readonly unknown[];
  readonly protocol: string | null;
  readonly method: string;
  readonly signature: string;
  readonly timeoutMs: number | null;
  enabled(context: PipelineContext): boolean;
  toJSON(): Record<string, unknown>;
}
export function normalizePipelineDescriptor(input: PipelineEntry, options?: Record<string, unknown>): PipelineDescriptor;

export class PipelineContext<T = unknown> {
  constructor(input?: T | Record<string, unknown>, options?: Record<string, unknown>);
  id: string;
  name: string | null;
  passable: T;
  app: unknown;
  container: unknown;
  request: unknown;
  response: unknown;
  signal: AbortSignal | null;
  protocol: string | null;
  route: unknown;
  get<V = unknown>(key: string, fallback?: V): V;
  set(key: string, value: unknown): this;
  has(key: string): boolean;
  throwIfAborted(): void;
  snapshot(): Readonly<Record<string, unknown>>;
}
export function isPipelineContext(value: unknown): value is PipelineContext;
export function createPipelineContext<T = unknown>(input: T | PipelineContext<T> | (Record<string, unknown> & { passable?: T }), options?: Record<string, unknown>): PipelineContext<T>;

export class PipelineResolver {
  constructor(options?: Record<string, unknown>);
  alias(name: string, value: unknown, protocol?: string): this;
  unalias(name: string, protocol?: string): boolean;
  prepare(list: PipelineEntry | PipelineEntry[], options?: Record<string, unknown>): PipelineDescriptor[];
  resolve(descriptor: PipelineDescriptor, context?: PipelineContext): Promise<Record<string, unknown>>;
  freeze(): this;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class PipelineExecutor {
  constructor(options?: Record<string, unknown>);
  compile<T = unknown, R = unknown>(descriptors: PipelineDescriptor[], destination: (context: PipelineContext<T>) => MaybePromise<R>, options?: Record<string, unknown>): (input: PipelineContext<T> | T) => Promise<R>;
  execute<T = unknown, R = unknown>(stack: PipelineDescriptor[], destination: (context: PipelineContext<T>) => MaybePromise<R>, context: PipelineContext<T>, options?: Record<string, unknown>): Promise<R>;
}
export class PipelinePlan<T = unknown, R = unknown> {
  constructor(options?: Record<string, unknown>);
  readonly id: string;
  readonly name: string;
  run(input: T | PipelineContext<T>): Promise<R>;
  compile(): (input: T | PipelineContext<T>) => Promise<R>;
  explain(): Readonly<Record<string, unknown>>;
}
export class PipelineRegistry {
  constructor(options?: Record<string, unknown>);
  register<T = unknown, R = unknown>(name: string, pipes: PipelineEntry[], destination: (context: PipelineContext<T>) => MaybePromise<R>, options?: Record<string, unknown>): PipelinePlan<T, R>;
  get(name: string): PipelinePlan | null;
  has(name: string): boolean;
  remove(name: string): boolean;
  all(): PipelinePlan[];
  explain(name: string): Readonly<Record<string, unknown>> | null;
  freeze(): this;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class Pipeline<T = unknown> {
  constructor(container: unknown, options?: Record<string, unknown>);
  send(passable: T): this;
  through(pipes: PipelineEntry | PipelineEntry[]): this;
  pipe(...pipes: PipelineEntry[]): this;
  prepend(...pipes: PipelineEntry[]): this;
  append(...pipes: PipelineEntry[]): this;
  via(method: string): this;
  named(name: string): this;
  withContext(values?: Record<string, unknown>): this;
  withSignal(signal: AbortSignal): this;
  timeout(ms: number): this;
  when(condition: unknown, callback: (pipeline: this) => unknown): this;
  unless(condition: unknown, callback: (pipeline: this) => unknown): this;
  tap(callback: (pipeline: this) => unknown): this;
  catch(callback: (error: unknown, context: PipelineContext<T>) => MaybePromise<unknown>): this;
  finally(callback: (result: unknown, error: unknown, context: PipelineContext<T>) => MaybePromise<void>): this;
  then<R>(destination: (passable: T) => MaybePromise<R>): Promise<R>;
  thenReturn(): Promise<T>;
  compile<R>(destination: (passable: T) => MaybePromise<R>): (passable?: T, overrides?: Record<string, unknown>) => Promise<R>;
  plan<R>(destination: (passable: T) => MaybePromise<R>): PipelinePlan<T, R>;
  explain(destination?: Function): Readonly<Record<string, unknown>>;
}
export class HttpMiddlewareAdapter {
  constructor(container: unknown, options?: Record<string, unknown>);
  compile(stack: PipelineEntry[], destination: (req: unknown, res: unknown) => MaybePromise<unknown>): (req: unknown, res: unknown) => Promise<unknown>;
}

export class MiddlewareCompiler {
  constructor(container: unknown, options?: Record<string, unknown>);
  compile(stack: PipelineEntry[], destination: (req: unknown, res: unknown) => MaybePromise<unknown>): (req: unknown, res: unknown) => Promise<unknown>;
}

export class Hash {
  static configure(options?: Record<string, unknown>, context?: { app?: object; application?: object }): typeof Hash;
  static setManager(manager: unknown, options?: { app?: object; application?: object }): unknown;
  static setRuntime(runtime: unknown, options?: { app?: object; application?: object }): unknown;
  static setApplication(app: object): object;
  static manager<T = unknown>(options?: Record<string, unknown>): T | null;
  static clearApplication(app: object): boolean;
  static make(plainText: string | Uint8Array, options?: Record<string, unknown>): Promise<string>;
  static makeLegacy(plainText: string | Uint8Array, options?: Record<string, unknown>): Promise<string>;
  static makeModern(plainText: string | Uint8Array, options?: Record<string, unknown>): Promise<string>;
  static check(plainText: string | Uint8Array, storedHash: string, options?: Record<string, unknown>): Promise<boolean>;
  static verify(plainText: string | Uint8Array, storedHash: string, options?: Record<string, unknown>): Promise<boolean>;
  static checkLegacy(plainText: string | Uint8Array, storedHash: string, options?: Record<string, unknown>): Promise<boolean>;
  static inspect(storedHash: string, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  static needsRehash(storedHash: string, options?: Record<string, unknown>): boolean;
  static verifyDetailed(plainText: string | Uint8Array, storedHash: string, options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
  static checkAndUpgrade(plainText: string | Uint8Array, storedHash: string, options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
}
export class Jwt {
  static secret: string | Uint8Array;
  static configure(options?: Record<string, unknown>, context?: { app?: object; application?: object }): typeof Jwt;
  static setRuntime(runtime: unknown, options?: { app?: object; application?: object }): unknown;
  static setSupportRuntime(runtime: unknown, options?: { app?: object; application?: object }): unknown;
  static clearApplication(app: object): boolean;
  static setApplication(app: object): object;
  static setSecret(secret: string | Uint8Array | null, options?: { app?: object; application?: object }): typeof Jwt;
  static runtime<T = unknown>(options?: Record<string, unknown>): T | null;
  static sign(payload: Record<string, unknown>, options?: Record<string, unknown>): string;
  static verify<T = Record<string, unknown>>(token: string, options?: Record<string, unknown>): T | null;
  static decode(token: string, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  static signStr(input: string, options?: Record<string, unknown>): string;
  static base64UrlEncode(value: unknown): string;
  static signAsync(payload: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  static verifyAsync<T = Record<string, unknown>>(token: string, options?: Record<string, unknown>): Promise<T | null>;
  static verifySafe<T = Record<string, unknown>>(token: string, options?: Record<string, unknown>): Promise<Readonly<{ ok: boolean; value: T | null; error: unknown }>>;
  static issue(payload: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  static status(options?: Record<string, unknown>): Readonly<{ enabled: boolean; configured: boolean; fallback: boolean; source: string | null; validation: Readonly<Record<string, unknown>>; maxTokenBytes: number }>;
}

export class SupportConfiguration {
  constructor(input?: Record<string, unknown>);
  readonly profile: Readonly<Record<string, unknown>>;
  readonly fingerprint: string;
  get<T = unknown>(path: string, fallback?: T): T;
  has(path: string): boolean;
  toJSON(): Record<string, unknown>;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class SupportMetrics {
  constructor(options?: Record<string, unknown>);
  increment(name: string, labels?: Record<string, unknown>, value?: number): number;
  gauge(name: string, value: number, labels?: Record<string, unknown>): number;
  gaugeValue(name: string, labels?: Record<string, unknown>): number;
  observe(name: string, value: number, labels?: Record<string, unknown>, buckets?: number[]): void;
  snapshot(): Readonly<Record<string, unknown>>;
  prometheus(): string;
  reset(): void;
}
export class SupportManager {
  constructor(options?: Record<string, unknown>);
  readonly configuration: SupportConfiguration;
  readonly metrics: SupportMetrics;
  start(): Promise<this>;
  ready(): Promise<this>;
  createPipeline<T = unknown>(options?: Record<string, unknown>): Pipeline<T>;
  registerFacade(name: string, descriptor: Record<string, unknown>, options?: Record<string, unknown>): FacadeDescriptor;
  registerPipeline(name: string, pipes: PipelineEntry[], destination: Function, options?: Record<string, unknown>): PipelinePlan;
  runInContext<T>(context: Record<string, unknown>, callback: () => MaybePromise<T>): Promise<T>;
  runWithApplication<T>(callback: () => T, options?: Record<string, unknown>): T;
  facade(name: string): FacadeDescriptor | null;
  pipeline(name: string): PipelinePlan | null;
  health(): Readonly<Record<string, unknown>>;
  readiness(): Readonly<Record<string, unknown>>;
  liveness(): Readonly<Record<string, unknown>>;
  legacySnapshot(): Readonly<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
  benchmark(options?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>;
  snapshot(options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  prometheus(): string;
  close(): Promise<Readonly<Record<string, unknown>>>;
}
export function createSupport(options?: Record<string, unknown>): SupportManager;
export class SupportServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}

export class Fluent {
  constructor(attributes?: Record<string, unknown>);
  get<T = unknown>(key: string, fallback?: T): T;
  set(key: string, value: unknown): this;
  has(key: string): boolean;
  delete(key: string): boolean;
  merge(values?: Record<string, unknown>): this;
  only(keys?: string[]): Fluent;
  except(keys?: string[]): Fluent;
  snapshot(options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  toJSON(): Record<string, unknown>;
}
export function value<T>(input: T | ((...args: unknown[]) => T), ...args: unknown[]): T;
export function tap<T>(input: T, callback?: (value: T) => unknown): T;
export function optional<T, R = T>(input: T | null | undefined, callback?: ((value: T) => R) | null, fallback?: R | null): R | null | object;
export function rescue<T>(callback: () => MaybePromise<T>, fallback?: T | ((error: unknown) => T), options?: Record<string, unknown>): Promise<T>;
export function retry<T>(attempts: number, callback: (attempt: number) => MaybePromise<T>, options?: Record<string, unknown>): Promise<T>;
export function withTimeout<T>(work: Promise<T> | ((signal: AbortSignal) => MaybePromise<T>), timeoutMs: number, options?: Record<string, unknown>): Promise<T>;
export function once<T extends Function>(callback: T): T;
export function memoize<T extends Function>(callback: T, options?: Record<string, unknown>): T;
export function dataGet<T = unknown>(target: unknown, path: string, fallback?: T): T;
export function dataSet<T>(target: T, path: string, value: unknown): T;
export function dataHas(target: unknown, path: string): boolean;
export function blank(input: unknown): boolean;
export function filled(input: unknown): boolean;


export function supportError(name: string, message: string, options?: SupportErrorOptions): SupportError;

export interface SupportExecutionContextInput {
  id?: string;
  requestId?: string;
  app?: unknown;
  application?: unknown;
  container?: unknown;
  request?: unknown;
  req?: unknown;
  response?: unknown;
  res?: unknown;
  signal?: AbortSignal | null;
  protocol?: string | null;
  tenantId?: unknown;
  tenant?: unknown;
  userId?: unknown;
  subjectId?: unknown;
  correlationId?: string;
  metadata?: Record<string, unknown>;
  values?: Record<string, unknown>;
}
export class SupportExecutionContext {
  constructor(input?: SupportExecutionContextInput, parent?: SupportExecutionContext | null);
  id: string;
  parent: SupportExecutionContext | null;
  app: unknown;
  container: unknown;
  request: unknown;
  response: unknown;
  signal: AbortSignal | null;
  protocol: string | null;
  tenantId: unknown;
  userId: unknown;
  correlationId: string;
  createdAt: number;
  metadata: Readonly<Record<string, unknown>>;
  get<T = unknown>(key: string, fallback?: T): T;
  has(key: string): boolean;
  set(key: string, value: unknown): this;
  delete(key: string): boolean;
  child(input?: SupportExecutionContextInput): SupportExecutionContext;
  throwIfAborted(): void;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class SupportContextManager {
  constructor(options?: Record<string, unknown>);
  current(): SupportExecutionContext | null;
  create(input?: SupportExecutionContextInput | SupportExecutionContext): SupportExecutionContext;
  run<T>(input: SupportExecutionContextInput | SupportExecutionContext, callback: () => MaybePromise<T>): Promise<T>;
  runSync<T>(input: SupportExecutionContextInput | SupportExecutionContext, callback: () => T): T;
  bind<T extends (...args: any[]) => any>(callback: T, input?: SupportExecutionContextInput | SupportExecutionContext | null): T;
  snapshot(): Readonly<Record<string, unknown>>;
  close(): Readonly<{ closed: true; leaked: number }>;
}
export function isSupportContext(value: unknown): value is SupportExecutionContext;

export class SupportFlightRecorder {
  constructor(options?: Record<string, unknown>);
  record(type: string, payload?: Record<string, unknown>): Readonly<Record<string, unknown>> | null;
  recent(limit?: number, filter?: string | null): readonly Readonly<Record<string, unknown>>[];
  clear(): void;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class SupportHookBus {
  constructor(options?: Record<string, unknown>);
  on(name: string, listener: (payload: unknown, name: string) => MaybePromise<void>, options?: { priority?: number; once?: boolean }): () => boolean;
  off(name: string, listener: Function): boolean;
  dispatch(name: string, payload?: unknown): Promise<void>;
  freeze(): this;
  clear(): void;
  snapshot(): Readonly<Record<string, unknown>>;
}
export class SupportHealth {
  constructor(manager: SupportManager);
  check(): Readonly<Record<string, unknown>>;
  snapshot(): Readonly<Record<string, unknown>>;
}

export class Conditionable {
  when<T = this>(condition: unknown, truthy: (value: this, condition: unknown) => T, falsy?: ((value: this, condition: unknown) => T) | null): T | this;
  unless<T = this>(condition: unknown, truthy: (value: this, condition: unknown) => T, falsy?: ((value: this, condition: unknown) => T) | null): T | this;
  whenEmpty<T = this>(truthy: (value: this) => T, falsy?: ((value: this) => T) | null): T | this;
  whenNotEmpty<T = this>(truthy: (value: this) => T, falsy?: ((value: this) => T) | null): T | this;
}
export class Tappable {
  tap(callback?: (value: this) => unknown): this;
  pipe<T>(callback: (value: this) => T): T;
  pipeThrough<T = unknown>(callbacks?: Array<(value: unknown) => unknown>): T;
  transform<T>(callback: (value: this) => T): T;
}
export class ForwardsCalls {
  forwardCallTo<T = unknown>(target: Record<PropertyKey, any>, method: PropertyKey, parameters?: unknown[]): T;
  forwardDecoratedCallTo<T = unknown>(target: Record<PropertyKey, any>, method: PropertyKey, parameters?: unknown[]): T | this;
  forwardCallToAsync<T = unknown>(target: Record<PropertyKey, any>, method: PropertyKey, parameters?: unknown[]): Promise<T>;
}
export class Macroable {
  static macro(name: string, callback: Function, options?: Record<string, unknown>): typeof Macroable;
  static mixin(source: object | Function, options?: Record<string, unknown>): typeof Macroable;
  static hasMacro(name: string): boolean;
  static flushMacros(owner?: string | null): number;
  macroCall<T = unknown>(name: string, ...args: unknown[]): T;
}
export function macro<T extends object | Function>(target: T, name: string, callback: Function, options?: Record<string, unknown>): T;
export function hasMacro(target: object | Function, name: string): boolean;
export function flushMacros(target: object | Function, owner?: string | null): number;
export function callMacro<T = unknown>(target: object | Function, receiver: unknown, name: string, args?: unknown[]): T;
export function mixin<T extends object | Function>(target: T, source: object | Function, options?: Record<string, unknown>): T;
export function applyMacroable<T extends Function>(target: T, options?: Record<string, unknown>): T;

export function pipe<T>(input: T, ...callbacks: Array<(value: any) => any>): unknown;
export function throwIf(condition: unknown, error: unknown, ...args: unknown[]): unknown;
export function throwUnless(condition: unknown, error: unknown, ...args: unknown[]): unknown;
export function defer(callback: () => void): void;
export function safeCall<T = unknown>(callback: (...args: unknown[]) => MaybePromise<T>, fallback?: T | (() => T), ...args: unknown[]): Promise<T>;

export const SUPPORT_COMPATIBILITY_PROFILES: Readonly<Record<SupportProfileName, Readonly<Record<string, unknown>>>>;
export function resolveSupportCompatibilityProfile(profile?: SupportProfileName | Record<string, unknown>, overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export const resolveCompatibilityProfile: typeof resolveSupportCompatibilityProfile;

export interface SupportCommand {
  signature: string;
  description: string;
  handle(input?: unknown): unknown;
}
export class SupportDoctorCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): Promise<unknown>; }
export class SupportFacadesCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): unknown; }
export class SupportPipelinesCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): unknown; }
export class SupportCompatibilityCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): unknown; }
export class SupportLegacyCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): unknown; }
export class SupportMetricsCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): unknown; }
export class SupportBenchCommand implements SupportCommand { constructor(app: unknown); signature: string; description: string; handle(input?: unknown): Promise<unknown>; }
export const SUPPORT_COMMANDS: readonly Function[];

export default SupportManager;
