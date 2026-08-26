export type SdspaAssetType =
  | 'style' | 'module' | 'script' | 'image' | 'font' | 'preload'
  | 'module-preload' | 'preconnect' | 'fetch' | 'json' | 'media';

export type SdspaAssetScope =
  | 'application' | 'core' | 'shell' | 'layout' | 'page' | 'region'
  | 'component' | 'transient' | 'prefetch-only';

export type SdspaAssetPhase = 'before-commit' | 'after-commit' | 'deferred';

export interface SdspaAssetInput {
  id?: string;
  name?: string;
  type?: SdspaAssetType;
  url?: string | null;
  content?: string | null;
  dependencies?: string[];
  dependsOn?: string[];
  scope?: SdspaAssetScope;
  lifetime?: SdspaAssetScope;
  owner?: string | null;
  phase?: SdspaAssetPhase;
  required?: boolean;
  critical?: boolean;
  blocking?: boolean;
  preload?: boolean;
  unload?: 'never' | 'when-unused';
  priority?: string;
  integrity?: string | null;
  nonce?: string | null;
  crossorigin?: string | boolean | null;
  crossOrigin?: string | boolean | null;
  referrerpolicy?: string | null;
  referrerPolicy?: string | null;
  media?: string | null;
  as?: string | null;
  fetchpriority?: string | null;
  fetchPriority?: string | null;
  timeoutMs?: number;
  retries?: number;
  attributes?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  fingerprint?: string;
}

export interface SdspaModuleInput {
  id?: string;
  name?: string;
  specifier?: string;
  url?: string;
  module?: string;
  dependencies?: string[];
  dependsOn?: string[];
  scope?: string;
  required?: boolean;
  mount?: string | false;
  unmount?: string | false;
  activate?: string;
  deactivate?: string;
  props?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  timeoutMs?: number;
  fingerprint?: string;
}

export interface SdspaLayoutInput {
  id?: string | false;
  key?: string | false;
  name?: string;
  version?: string;
  target?: string;
  pageTarget?: string;
  assets?: string[];
  build?: string | null;
  buildId?: string | null;
  importMap?: string | null;
  compatibilityKey?: string | null;
  metadata?: Record<string, unknown>;
}

export interface SdspaRegionInput {
  name?: string;
  selector: string;
  html?: string | null;
  mode?: string;
  morph?: boolean;
  required?: boolean;
  owner?: string;
}

export interface SdspaPageInput {
  protocol?: number;
  protocolVersion?: number;
  requestId?: string | null;
  traceId?: string | null;
  navigationId?: string | null;
  build?: string | null;
  buildId?: string | null;
  importMap?: string | null;
  importMapBuildId?: string | null;
  importMapHash?: string | null;
  url?: string | null;
  status?: number;
  target?: string;
  layoutTarget?: string;
  layout?: string | false | SdspaLayoutInput | SdspaLayoutDescriptor;
  id?: string;
  pageId?: string;
  title?: string | null;
  html?: string;
  documentHtml?: string | null;
  document?: Record<string, unknown> | null;
  head?: string | Record<string, unknown>;
  regions?: Array<string | SdspaRegionInput>;
  assets?: Array<string | SdspaAssetInput | SdspaAssetDescriptor>;
  modules?: Array<string | SdspaModuleInput | SdspaModuleDescriptor>;
  pageModules?: Array<string | SdspaModuleInput | SdspaModuleDescriptor>;
  state?: Record<string, unknown>;
  redirect?: string | { url: string; status?: number; replace?: boolean; external?: boolean } | null;
  errors?: Array<string | Error | Record<string, unknown>>;
  morph?: boolean;
  preserveScroll?: boolean;
  titleStrategy?: 'server' | 'client' | 'preserve';
  history?: Record<string, unknown>;
  cache?: Record<string, unknown>;
  prefetch?: Record<string, unknown>;
  hydration?: Record<string, unknown>;
  transition?: Record<string, unknown>;
  focus?: Record<string, unknown>;
  scroll?: Record<string, unknown>;
  shellMode?: 'preserve' | 'replace';
  metadata?: Record<string, unknown>;
}

export interface SdspaConfigurationValue extends Record<string, unknown> {
  enabled: boolean;
  profile: string;
  layout: string | false;
  target: string;
  layoutTarget: string;
  layoutOnSpa: boolean;
  morph: boolean;
  preserveScroll: boolean;
  protocol: Record<string, unknown>;
  navigation: Record<string, unknown>;
  client: Record<string, unknown>;
  lifecycle: Record<string, unknown>;
  assets: Record<string, unknown>;
  cache: Record<string, unknown>;
  prefetch: Record<string, unknown>;
  security: Record<string, unknown>;
  diagnostics: Record<string, unknown>;
  metrics: Record<string, unknown>;
  trace: Record<string, unknown>;
  manifest: Record<string, unknown>;
  limits: Record<string, unknown>;
}

export class SdspaAssetDescriptor {
  constructor(input: string | SdspaAssetInput, defaults?: Partial<SdspaAssetInput>);
  readonly id: string;
  readonly type: SdspaAssetType;
  readonly url: string | null;
  readonly content: string | null;
  readonly dependencies: readonly string[];
  readonly scope: SdspaAssetScope;
  readonly lifetime: SdspaAssetScope;
  readonly owner: string | null;
  readonly phase: SdspaAssetPhase;
  readonly required: boolean;
  readonly critical: boolean;
  readonly blocking: boolean;
  readonly preload: boolean;
  readonly timeoutMs: number;
  readonly fingerprint: string;
  toJSON(): Record<string, unknown>;
  static from(value: string | SdspaAssetInput | SdspaAssetDescriptor, defaults?: Partial<SdspaAssetInput>): SdspaAssetDescriptor;
  static list(values?: Array<string | SdspaAssetInput | SdspaAssetDescriptor> | string | SdspaAssetInput, defaults?: Partial<SdspaAssetInput>): readonly SdspaAssetDescriptor[];
}

export class SdspaModuleDescriptor {
  constructor(input: string | SdspaModuleInput, defaults?: Partial<SdspaModuleInput>);
  readonly id: string;
  readonly specifier: string;
  readonly dependencies: readonly string[];
  readonly scope: string;
  readonly required: boolean;
  readonly mount: string | null;
  readonly unmount: string | null;
  readonly timeoutMs: number;
  readonly fingerprint: string;
  toJSON(): Record<string, unknown>;
  static from(value: string | SdspaModuleInput | SdspaModuleDescriptor, defaults?: Partial<SdspaModuleInput>): SdspaModuleDescriptor;
  static list(values?: Array<string | SdspaModuleInput | SdspaModuleDescriptor> | string | SdspaModuleInput, defaults?: Partial<SdspaModuleInput>): readonly SdspaModuleDescriptor[];
}

export class SdspaLayoutDescriptor {
  constructor(input?: string | false | SdspaLayoutInput, defaults?: SdspaLayoutInput);
  readonly id: string | false;
  readonly key: string | false;
  readonly version: string;
  readonly target: string;
  readonly pageTarget: string;
  readonly build: string | null;
  readonly importMap: string | null;
  readonly compatibilityKey: string | null;
  compatibleWith(value: unknown): boolean;
  toJSON(): Record<string, unknown>;
}

export class SdspaLayoutIdentity extends SdspaLayoutDescriptor {}

export class SdspaPageDescriptor {
  constructor(input?: string | SdspaPageInput, defaults?: SdspaPageInput & { limits?: Record<string, number> });
  readonly protocol: number;
  readonly protocolVersion: number;
  readonly url: string | null;
  readonly target: string;
  readonly layoutTarget: string;
  readonly layout: SdspaLayoutDescriptor;
  readonly id: string;
  readonly title: string | null;
  readonly html: string;
  readonly assets: readonly SdspaAssetDescriptor[];
  readonly modules: readonly SdspaModuleDescriptor[];
  readonly regions: readonly SdspaRegionInput[];
  readonly shellMode: 'preserve' | 'replace';
  allAssets(): Array<SdspaAssetDescriptor | SdspaModuleDescriptor>;
  toJSON(options?: { includeHtml?: boolean }): Record<string, unknown>;
}

export class SdspaConfiguration {
  constructor(input?: Record<string, unknown> | SdspaConfiguration);
  readonly value: SdspaConfigurationValue;
  readonly profile: Record<string, unknown>;
  get<T = unknown>(path: string, fallback?: T): T;
  toJSON(): SdspaConfigurationValue;
  static from(input?: Record<string, unknown> | SdspaConfiguration): SdspaConfiguration;
}

export class SdspaRequest {
  constructor(req?: unknown, options?: Record<string, unknown>);
  readonly requested: boolean;
  readonly enabled: boolean;
  readonly accepted: boolean;
  readonly method: string;
  readonly version: number;
  readonly navigationId: string | null;
  readonly layout: string | null;
  readonly layoutBuild: string | null;
  readonly build: string | null;
  readonly importMap: string | null;
  layoutCompatible(layout: SdspaLayoutDescriptor | SdspaLayoutInput | string | false): boolean;
  buildCompatible(page: SdspaPageDescriptor | SdspaPageInput): boolean;
  importMapCompatible(page: SdspaPageDescriptor | SdspaPageInput): boolean;
  wantsJson(): boolean;
  toJSON(): Record<string, unknown>;
}

export class SdspaProtocol {
  constructor(options?: { configuration?: SdspaConfiguration | Record<string, unknown> } & Record<string, unknown>);
  request(req: unknown): SdspaRequest;
  headers(res: unknown, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): unknown;
  payload(html: string, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
  json(html: string, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
  initial(html: string, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
  send(res: unknown, html: string, page: SdspaPageDescriptor | SdspaPageInput, request: SdspaRequest, options?: Record<string, unknown>): string;
  manifest(page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
  vary(res: unknown): unknown;
}

export class SdspaAssetRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, descriptor?: string | SdspaAssetInput | null, options?: Record<string, unknown>): SdspaAssetDescriptor;
  registerMany(values: Record<string, SdspaAssetInput | string> | Array<string | SdspaAssetInput>, options?: Record<string, unknown>): readonly SdspaAssetDescriptor[];
  has(id: string): boolean;
  get(id: string): SdspaAssetDescriptor | null;
  resolve(values: unknown, options?: Record<string, unknown>): readonly SdspaAssetDescriptor[];
  remove(id: string): boolean;
  clear(): number;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export class SdspaManifest {
  constructor(options?: Record<string, unknown>);
  register(route: Record<string, unknown>, options?: { replace?: boolean }): Readonly<Record<string, unknown>>;
  registerPage(name: string, descriptor?: Record<string, unknown>, options?: { replace?: boolean }): Readonly<Record<string, unknown>>;
  registerLayout(name: string, descriptor?: Record<string, unknown>, options?: { replace?: boolean }): Readonly<Record<string, unknown>>;
  registerAsset(name: string, descriptor?: string | SdspaAssetInput | null, defaults?: Partial<SdspaAssetInput>, options?: { replace?: boolean }): SdspaAssetDescriptor;
  registerModule(name: string, descriptor?: string | SdspaModuleInput | null, defaults?: Partial<SdspaModuleInput>, options?: { replace?: boolean }): SdspaModuleDescriptor;
  has(name: string): boolean;
  get(name: string): Readonly<Record<string, unknown>> | null;
  list(): readonly Readonly<Record<string, unknown>>[];
  unregister(name: string): boolean;
  resolveAssets(references?: string[], inline?: SdspaAssetInput[], options?: Record<string, unknown>): readonly SdspaAssetDescriptor[];
  resolveModules(references?: string[], inline?: SdspaModuleInput[], options?: Record<string, unknown>): readonly SdspaModuleDescriptor[];
  compose(input?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}

export class SdspaManager {
  constructor(app?: unknown, options?: Record<string, unknown>);
  readonly app: unknown;
  readonly configuration: SdspaConfiguration;
  readonly protocol: SdspaProtocol;
  readonly manifest: SdspaManifest;
  readonly assets: SdspaAssetRegistry;
  closed: boolean;
  lastError: Record<string, unknown> | null;
  isEnabled(): boolean;
  config(): SdspaConfigurationValue;
  publicConfig(): Record<string, unknown>;
  detect(req: unknown): SdspaRequest;
  renderRoute(context: Record<string, unknown>): Promise<unknown>;
  transformRenderedDocument(html: string, context?: Record<string, unknown>): Promise<string>;
  transformResponseHtml(html: string, context?: Record<string, unknown>): string;
  snapshot(): Record<string, unknown>;
  diagnostics(): Record<string, unknown>;
  close(): Promise<void>;
}

export class SdspaMiddleware {
  constructor(options?: Record<string, unknown>);
  handle(req: unknown, res: unknown, next: (error?: unknown) => unknown): Promise<unknown>;
}

export class SdspaServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}

export class SdspaSecurityPolicy {
  constructor(options?: Record<string, unknown>);
  assertPage(page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): true;
  assertUrl(value: string, base?: string, options?: Record<string, unknown>): URL;
  assertRedirect(redirect: unknown, base?: string): true;
  assertAsset(asset: SdspaAssetDescriptor | SdspaAssetInput, base?: string): true;
  assertModule(module: SdspaModuleDescriptor | SdspaModuleInput, base?: string): true;
}

export class SdspaNavigationPolicy {
  constructor(options?: Record<string, unknown>);
  allows(value: string, base?: string): boolean;
  assert(value: string, base?: string): URL;
  assertRedirect(redirect: unknown, base?: string): URL;
}

export class SdspaMetrics {
  constructor(options?: Record<string, unknown>);
  increment(name: string, amount?: number): number;
  observe(name: string, value: number): number;
  time(name: string): () => number;
  mark(name: string, value: unknown): void;
  snapshot(): Record<string, unknown>;
  prometheus(): string;
}

export class SdspaTrace {
  constructor(options?: Record<string, unknown>);
  push(name: string, metadata?: Record<string, unknown>): Record<string, unknown> | null;
  start(name: string, metadata?: Record<string, unknown>): { id: string; event(name: string, data?: Record<string, unknown>): unknown; finish(status?: string, data?: Record<string, unknown>): Record<string, unknown>; fail(error: unknown): Record<string, unknown> };
  list(limit?: number): Record<string, unknown>[];
  find(id: string): Record<string, unknown> | null;
  clear(): number;
  snapshot(): Record<string, unknown>;
}

export class SdspaHealth {
  constructor(options?: Record<string, unknown>);
  check(): Promise<Record<string, unknown>>;
}

export class SdspaDiagnostics {
  constructor(options?: Record<string, unknown>);
  doctor(): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}

export class SdspaPageRenderer { constructor(options?: Record<string, unknown>); render(input: unknown, context?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class SdspaViewAdapter { constructor(options?: Record<string, unknown>); render(view: string, data?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>; }
export class SdspaLiveAdapter { constructor(options?: Record<string, unknown>); available(): boolean; canRender(component: unknown, options?: Record<string, unknown>): boolean; render(component: unknown, props?: Record<string, unknown>, context?: Record<string, unknown>): Promise<string>; }
export class SdspaResponseBuilder { constructor(options?: Record<string, unknown>); }

export class SdspaError extends Error { code: string; status: number; details: unknown; toJSON(): Record<string, unknown>; }
export class SdspaConfigurationError extends SdspaError {}
export class SdspaProtocolError extends SdspaError {}
export class SdspaSecurityError extends SdspaError {}
export class SdspaLifecycleError extends SdspaError {}
export class SdspaRenderError extends SdspaError {}

export const SDSPA_PROTOCOL_VERSION: 3;
export const SDSPA_MIN_PROTOCOL_VERSION: 2;
export const SDSPA_SUPPORTED_VERSIONS: readonly [3, 2];
export const SDSPA_VERSION: number;
export const SDSPA_MEDIA_TYPE: string;
export const SDSPA_HTML_MEDIA_TYPE: string;
export const SDSPA_HEADERS: Readonly<Record<string, string>>;
export const SDSPA_REQUEST_HEADERS: readonly string[];
export const SDSPA_QUERY_KEYS: readonly string[];
export const SDSPA_VARY_HEADERS: readonly string[];
export const SDSPA_ASSET_TYPES: ReadonlySet<string>;
export const SDSPA_ASSET_SCOPES: ReadonlySet<string>;
export const SDSPA_OWNERS: Readonly<Record<string, string>>;
export const SDSPA_NAVIGATION_STATES: readonly string[];
export const SDSPA_EVENTS: Readonly<Record<string, string>>;

export function detectSdspaRequest(req: unknown, options?: Record<string, unknown>): Record<string, unknown>;
export function isSdspaRequest(req: unknown, options?: Record<string, unknown>): boolean;
export function setSdspaHeaders(res: unknown, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): unknown;
export function appendSdspaVary(res: unknown, values?: string[]): unknown;
export function encodeSdspaManifest(page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
export function toSdspaPayload(html: string, page?: SdspaPageDescriptor | SdspaPageInput | Record<string, unknown>, options?: Record<string, unknown>): string;
export function toSdspaJson(html: string, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
export function injectInitialSdspaDocument(html: string, page: SdspaPageDescriptor | SdspaPageInput, options?: Record<string, unknown>): string;
export function sendSdspaResponse(res: unknown, html: string, page: SdspaPageDescriptor | SdspaPageInput, request: SdspaRequest, options?: Record<string, unknown>): string;

export default SdspaManager;
