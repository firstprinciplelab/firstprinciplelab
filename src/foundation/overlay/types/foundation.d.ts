export type Constructor<T = unknown> = new (...args: any[]) => T;
export type ServiceKey<T = unknown> = string | symbol | InjectionToken<T> | Constructor<T> | object;
export type ScopeName = 'singleton' | 'transient' | 'request' | (string & {});

export interface ResolutionOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  deadline?: number;
  metadata?: Record<string, unknown> | null;
}

export interface BindingOptions {
  scope?: ScopeName;
  dependencies?: readonly DependencyInput[];
  async?: boolean;
  owner?: unknown;
  disposer?: string | symbol | ((instance: unknown, reason: string, container: ServiceContainer) => unknown);
  autoDispose?: boolean;
  tags?: Array<string | symbol>;
  metadata?: Record<string, unknown> | null;
  source?: string | null;
}

export class InjectionToken<T = unknown> {
  constructor(description: string, options?: { id?: symbol; namespace?: string });
  readonly description: string;
  readonly id: symbol;
  readonly namespace: string | null;
  toString(): string;
}

export function createToken<T = unknown>(description: string, options?: { id?: symbol; namespace?: string }): InjectionToken<T>;
export function isInjectionToken(value: unknown): value is InjectionToken<unknown>;
export function describeServiceKey(key: ServiceKey): string;

export interface DependencyDescriptor<T = unknown> {
  readonly kind: string;
  readonly key?: ServiceKey<T>;
}
export type DependencyInput<T = unknown> = ServiceKey<T> | DependencyDescriptor<T>;
export function optional<T>(key: ServiceKey<T>, fallback?: T): DependencyDescriptor<T>;
export function lazy<T>(key: ServiceKey<T>): DependencyDescriptor<() => T>;
export function tagged<T = unknown>(tag: string | symbol): DependencyDescriptor<T[]>;
export function all<T = unknown>(tag: string | symbol): DependencyDescriptor<T[]>;
export function factory<T>(key: ServiceKey<T>): DependencyDescriptor<() => T>;
export function config<T = unknown>(path: string, fallback?: T): DependencyDescriptor<T>;
export function scopeValue<T = unknown>(key: ServiceKey<T>, fallback?: T, scope?: string | null): DependencyDescriptor<T>;
export function forwardRef<T>(resolver: () => ServiceKey<T>): DependencyDescriptor<T>;
export function literal<T>(value: T): DependencyDescriptor<T>;

export function Inject<T = unknown>(serviceKey: DependencyInput<T>): PropertyDecorator;
export function InjectMethod<T = unknown>(serviceKey: DependencyInput<T>): MethodDecorator;

export class ContainerError extends Error { code: string; details: unknown; }
export class CircularDependencyError extends ContainerError { chain: ServiceKey[]; }
export class MissingServiceError extends ContainerError { serviceName: ServiceKey; }
export class AliasCycleError extends ContainerError { chain: ServiceKey[]; }
export class InvalidBindingError extends ContainerError { key: ServiceKey; }
export class FrozenContainerError extends ContainerError {}
export class InactiveScopeError extends ContainerError { scope: string; key: ServiceKey; }
export class ScopeViolationError extends ContainerError {}
export class AsyncResolutionRequiredError extends ContainerError { key: ServiceKey; }
export class ResolutionTimeoutError extends ContainerError {}
export class DisposalAggregateError extends ContainerError { errors: unknown[]; }

export interface ContainerValidationResult {
  ok: boolean;
  errors: Error[];
  warnings: unknown[];
  stats: { services: number; aliases: number; tags: number; deferred: number };
}

export class BindingBuilder<T = unknown> {
  toClass(Ctor: Constructor<T>): this;
  toFactory(factory: (container: ServiceContainer) => T): this;
  toAsyncFactory(factory: (container: ServiceContainer, context?: unknown) => Promise<T>): this;
  toValue(value: T): this;
  singleton(): this;
  transient(): this;
  requestScoped(): this;
  scoped(name?: string): this;
  inSingletonScope(): this;
  inTransientScope(): this;
  inRequestScope(): this;
  inScope(name: string): this;
  tag(...tags: Array<string | symbol>): this;
  alias(...aliases: ServiceKey<T>[]): this;
  decorate(fn: (value: T, container: ServiceContainer) => T, priority?: number): this;
  intercept(fn: Function): this;
  disposeWith(disposer: string | symbol | Function): this;
  autoDispose(value?: boolean): this;
  ownedBy(owner: unknown): this;
  eager(value?: boolean): this;
  register(): ServiceContainer;
  done(): ServiceContainer;
}

export interface CompatibilityProfile {
  readonly name: 'v1' | 'strict' | 'production' | string;
  readonly aliasMode: 'one-hop' | 'canonical';
  readonly asyncGraph: boolean;
  readonly cacheFinalizedSingletons: boolean;
  readonly strictRequestScope: boolean;
  readonly hookErrorPolicy: 'propagate' | 'isolate' | 'aggregate' | string;
}

export interface ContainerManifest {
  schemaVersion: number;
  profile: string;
  registryVersion: number;
  compiled: boolean;
  frozen: boolean;
  bindings: unknown[];
  aliases: unknown[];
  tags: unknown[];
  graph: { nodes: unknown[]; edges: unknown[] };
  fingerprintMode: 'structural' | string;
  fingerprint: string;
}

export class ServiceContainer {
  constructor(
    use?: ((key: ServiceKey) => unknown) | Record<string, unknown>,
    logger?: Console | Record<string, Function>,
    options?: Record<string, unknown>,
  );

  profile: CompatibilityProfile;
  services: Map<ServiceKey, Record<string, unknown>>;
  aliases: Map<ServiceKey, ServiceKey>;
  constants: Map<ServiceKey, unknown>;
  readonly metrics: MetricsRegistry;
  readonly inspector: ContainerInspector;

  setProfile(profile: string | CompatibilityProfile, overrides?: Partial<CompatibilityProfile>): this;
  enableEnterprise(profile?: 'strict' | 'production', overrides?: Partial<CompatibilityProfile>): this;
  bind<T>(key: ServiceKey<T>, concrete: Constructor<T> | ((container: ServiceContainer) => T) | T, scope?: ScopeName | BindingOptions): this;
  bindClass<T>(key: ServiceKey<T>, Ctor: Constructor<T>, options?: BindingOptions): this;
  bindFactory<T>(key: ServiceKey<T>, factory: (container: ServiceContainer) => T, options?: BindingOptions): this;
  bindAsyncFactory<T>(key: ServiceKey<T>, factory: (container: ServiceContainer, context?: unknown) => Promise<T>, options?: BindingOptions): this;
  bindValue<T>(key: ServiceKey<T>, value: T, options?: BindingOptions): this;
  singleton<T>(key: ServiceKey<T>, concrete: Constructor<T> | ((container: ServiceContainer) => T) | T): this;
  transient<T>(key: ServiceKey<T>, concrete: Constructor<T> | ((container: ServiceContainer) => T) | T): this;
  requestScope<T>(key: ServiceKey<T>, concrete: Constructor<T> | ((container: ServiceContainer) => T) | T): this;
  scoped<T>(key: ServiceKey<T>, concrete: Constructor<T> | ((container: ServiceContainer) => T) | T, scope?: string): this;
  instance<T>(key: ServiceKey<T>, value: T): this;
  constant<T>(key: ServiceKey<T>, value: T): this;
  alias<T>(alias: ServiceKey<T>, original: ServiceKey<T>): this;
  service<T>(key: ServiceKey<T>): BindingBuilder<T>;
  tag(key: ServiceKey, ...tags: Array<string | symbol>): this;
  tagged<T = unknown>(tag: string | symbol): T[];
  taggedAsync<T = unknown>(tag: string | symbol, options?: ResolutionOptions): Promise<T[]>;
  when(context: ServiceKey): { needs(key: ServiceKey): { give(value: ServiceKey): ServiceContainer; giveFactory(factory: Function): ServiceContainer } };
  intercept(key: ServiceKey, fn: Function): this;
  interceptAsync(key: ServiceKey, fn: Function): this;
  decorate<T>(key: ServiceKey<T>, fn: (value: T, container: ServiceContainer) => T, priority?: number): this;
  decorateOnce<T>(key: ServiceKey<T>, fn: (value: T, container: ServiceContainer) => T, priority?: number): this;

  resolve<T>(key: ServiceKey<T>): T;
  make<T>(key: ServiceKey<T>): T;
  resolveAsync<T>(key: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  makeAsync<T>(key: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  tryResolve<T>(key: ServiceKey<T>, fallback?: T | null): T | null;
  tryResolveAsync<T>(key: ServiceKey<T>, fallback?: T | null, options?: ResolutionOptions): Promise<T | null>;
  has(key: ServiceKey): boolean;
  bound(key: ServiceKey): boolean;
  resolvable(key: ServiceKey): boolean;

  runInScope<T>(name: string, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInScopeAsync<T>(name: string, callback: (scope: Map<ServiceKey, unknown>) => Promise<T>, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): Promise<T>;
  runInRequestScope<T>(callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInTenantScope<T>(tenantId: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInConnectionScope<T>(connection: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInMessageScope<T>(message: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInJobScope<T>(job: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  currentScope(name?: string | null): Map<ServiceKey, unknown> | null;
  currentTenant(): unknown;
  scopeActive(name?: string | null): boolean;
  scopeMetadata(name?: string | null): Record<string, unknown> | null;
  activeScopeCount(): number;
  activeScopes(): Array<Record<string, unknown>>;
  waitForScopes(options?: { timeoutMs?: number; signal?: AbortSignal | null }): Promise<boolean>;
  setScoped<T>(key: ServiceKey<T>, value: T, scope?: string): this;
  getScoped<T>(key: ServiceKey<T>, fallback?: T, scope?: string): T;
  onScopeDispose(disposer: (reason?: string) => unknown, scope?: string | null): boolean;

  call<T>(target: Function | object, method?: string | symbol | object | null, overrides?: Map<ServiceKey, unknown> | Record<string, unknown>, options?: Record<string, unknown>): T;
  callAsync<T>(target: Function | object, method?: string | symbol | object | null, overrides?: Map<ServiceKey, unknown> | Record<string, unknown>, options?: ResolutionOptions & { args?: unknown[]; dependencies?: DependencyInput[] }): Promise<T>;

  validate(options?: Record<string, unknown>): ContainerValidationResult;
  compile(options?: { freeze?: boolean } & Record<string, unknown>): ContainerValidationResult;
  freeze(): this;
  unfreeze(): this;
  isFrozen(): boolean;
  isCompiled(): boolean;
  inspect(key?: ServiceKey): unknown;
  why(key: ServiceKey): unknown;
  graph(): { nodes: unknown[]; edges: unknown[] };
  graphDot(): string;
  manifest(): ContainerManifest;
  fingerprint(): string;
  metricsSnapshot(): Record<string, unknown>;
  prometheusMetrics(): string;
  health(): Record<string, unknown>;
  createChild(options?: Record<string, unknown>): ServiceContainer;
  dispose(options?: Record<string, unknown>): Promise<unknown[]>;
  close(options?: Record<string, unknown>): Promise<unknown[]>;
}

export class Container {
  constructor(options?: Record<string, unknown>);
  bindings: Map<ServiceKey, { concrete: unknown; shared: boolean; scoped?: boolean }>;
  instances: Map<ServiceKey, unknown>;
  aliases: Map<ServiceKey, ServiceKey>;
  scopedInstances: unknown;
  bind(abstract: ServiceKey, concrete?: unknown, shared?: boolean): undefined;
  singleton(abstract: ServiceKey, concrete?: unknown): undefined;
  scoped(abstract: ServiceKey, concrete?: unknown): undefined;
  instance(abstract: ServiceKey, instance: unknown): undefined;
  resolve<T>(abstract: ServiceKey<T>): T;
  resolveAsync<T>(abstract: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  makeAsync<T>(abstract: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  build<T>(concrete: Constructor<T> | Function | T): T;
  getDependencies(concrete: Function): DependencyInput[];
  runScoped<T>(callback: () => T): T;
  has(key: ServiceKey): boolean;
}

export class ServiceProviderManager {
  constructor(container: ServiceContainer, environment?: string, verbose?: boolean, options?: Record<string, unknown>);
  register(definition: { provider: Constructor; [key: string]: unknown }): void;
  registerMany(definitions: Array<{ provider: Constructor; [key: string]: unknown }>): void;
  getProviders(): Array<Record<string, unknown>>;
  list(options?: { includeInstances?: boolean }): Array<Record<string, unknown>>;
  graph(): { nodes: unknown[]; edges: unknown[] };
  why(reference: unknown): Record<string, unknown> | null;
  autoDiscoverProviders(directory: string, options?: Record<string, unknown>): Promise<number>;
  createManifest(options?: Record<string, unknown>): ProviderManifest;
  writeManifest(filePath: string, options?: Record<string, unknown>): Promise<string>;
  loadManifest(filePath: string | ProviderManifest, options?: Record<string, unknown>): Promise<number>;
  waitForDeferred(reference: ServiceKey): Promise<unknown>;
  retryDeferred(reference: ServiceKey): boolean;
  retryDeferredAsync(reference: ServiceKey): Promise<boolean>;
  deferredState(reference: ServiceKey): Record<string, unknown> | null;
  close(): void;
  dispose(): void;
  snapshot(): Record<string, unknown>;
}

export class ProviderManifest {
  constructor(data?: Record<string, unknown>);
  static fromManager(manager: ServiceProviderManager, options?: Record<string, unknown>): ProviderManifest;
  static read(filePath: string): Promise<ProviderManifest>;
  readonly data: Record<string, unknown>;
  toJSON(): Record<string, unknown>;
  write(filePath: string, options?: { compact?: boolean; mode?: number }): Promise<string>;
  registerInto(manager: ServiceProviderManager, options?: Record<string, unknown>): Promise<number>;
}

export class Bootstrapper {
  constructor(container: ServiceContainer, providerManager: ServiceProviderManager, logger?: unknown, options?: Record<string, unknown>);
  state: string;
  boot(options?: Record<string, unknown>): Promise<void>;
  shutdown(options?: Record<string, unknown>): Promise<unknown[]>;
  snapshot(): Record<string, unknown>;
}

export class Application {
  constructor(rootPath?: string, options?: Record<string, unknown>);
  rootPath: string;
  environment: string;
  applicationProfile: string;
  state: string;
  isBooted: boolean;
  container: ServiceContainer;
  providerManager: ServiceProviderManager;
  bootstrapper: Bootstrapper;
  resolve<T>(key: ServiceKey<T>): T;
  make<T>(key: ServiceKey<T>): T;
  resolveAsync<T>(key: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  makeAsync<T>(key: ServiceKey<T>, options?: ResolutionOptions): Promise<T>;
  tryResolve<T>(key: ServiceKey<T>, fallback?: T | null): T | null;
  service<T>(key: ServiceKey<T>): BindingBuilder<T>;
  runInScope<T>(name: string, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInTenantScope<T>(tenantId: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInConnectionScope<T>(connection: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInMessageScope<T>(message: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  runInJobScope<T>(job: unknown, callback: (scope: Map<ServiceKey, unknown>) => T, initial?: Map<ServiceKey, unknown> | Record<PropertyKey, unknown> | null, options?: Record<string, unknown>): T;
  currentTenant(): unknown;
  readiness(context?: Record<string, unknown>): Promise<Record<string, unknown>>;
  liveness(context?: Record<string, unknown>): Promise<Record<string, unknown>>;
  installSignalHandlers(options?: Record<string, unknown>): this;
  removeSignalHandlers(): this;
  boot(options?: Record<string, unknown>): Promise<this>;
  ready(options?: Record<string, unknown>): Promise<this>;
  shutdown(options?: Record<string, unknown>): Promise<void>;
  health(): Record<string, unknown>;
}

export class ServiceProvider {
  constructor(app?: Application | ServiceContainer | null);
  app: Application | null;
  container: ServiceContainer | null;
}

export class MetricsRegistry {
  enabled: boolean;
  readonly bucketsMs: number[];
  reset(): void;
  snapshot(): Record<string, unknown>;
  toPrometheus(): string;
}

export class ContainerInspector {
  list(options?: Record<string, unknown>): unknown[];
  show(key: ServiceKey): unknown;
  graph(): { nodes: unknown[]; edges: unknown[] };
  toDot(): string;
  manifest(): ContainerManifest;
  why(key: ServiceKey): unknown;
  snapshot(): unknown;
}

export class ReadinessRegistry {
  register(name: string, check: (context?: unknown) => unknown | Promise<unknown>, options?: Record<string, unknown>): this;
  unregister(name: string): boolean;
  check(name: string, context?: unknown): Promise<Record<string, unknown> | null>;
  ready(context?: unknown): Promise<Record<string, unknown>>;
  live(context?: unknown): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}
