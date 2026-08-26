export type UniversalViewHydrationStrategy = 'load' | 'idle' | 'visible' | 'interaction' | 'media' | 'manual' | 'never';
export type UniversalViewCapability =
  | 'reactivity' | 'directives' | 'resources' | 'cache' | 'persistence'
  | 'cross-tab' | 'offline' | 'mvc' | 'realtime' | 'live' | 'sdspa'
  | 'editor' | 'islands' | 'companions' | (string & {});

export interface UniversalViewArtifact {
  module?: string | null;
  path?: string | null;
  sha256?: string | null;
  bytes?: number | null;
}

export interface UniversalViewIslandDescriptor {
  id?: string;
  name: string;
  selector?: string;
  strategy?: UniversalViewHydrationStrategy;
  hydrate?: UniversalViewHydrationStrategy;
  media?: string | null;
  rootMargin?: string | null;
  events?: string[];
  module?: string | null;
  integrity?: string | null;
  required?: boolean;
  timeoutMs?: number;
  capabilities?: UniversalViewCapability[];
}

export interface UniversalViewCompanionDescriptor {
  id?: string;
  module: string;
  integrity?: string | null;
  strategy?: UniversalViewHydrationStrategy;
  required?: boolean;
  timeoutMs?: number;
  capabilities?: UniversalViewCapability[];
}

export interface UniversalViewResourceDescriptor {
  key: string;
  endpoint?: string | null;
  method?: string;
  cache?: false | Record<string, unknown>;
  persist?: boolean | Record<string, unknown>;
  offline?: boolean | Record<string, unknown>;
}

export interface UniversalViewDescriptorValue {
  schemaVersion: 1;
  protocolVersion: number;
  runtimeVersion: string;
  id: string;
  view: string;
  variant: string | null;
  buildId: string | null;
  sourceHash: string | null;
  rootSelector: string | null;
  hydration: {
    enabled: boolean;
    strategy: UniversalViewHydrationStrategy;
    timeoutMs: number;
    mismatch: 'recover-boundary' | 'warn' | 'throw' | 'reload';
    media: string | null;
    rootMargin: string | null;
    events: string[] | null;
  };
  artifacts: { dom: UniversalViewArtifact | null; ssr: UniversalViewArtifact | null };
  capabilities: UniversalViewCapability[];
  publicState: { id: string; keys: string[]; sha256: string | null; bytes: number };
  islands: UniversalViewIslandDescriptor[];
  companions: UniversalViewCompanionDescriptor[];
  resources: UniversalViewResourceDescriptor[];
  ownership: Record<string, string>;
  metadata: Record<string, unknown>;
  integrity: { algorithm: 'sha256'; descriptor: string };
}

export interface UniversalViewRenderOptions {
  hydrate?: boolean;
  embed?: boolean;
  autoBoot?: boolean;
  wrapRoot?: boolean;
  rootTag?: string;
  rootClass?: string;
  rootSelector?: string | null;
  publicState?: unknown;
  publicStateKeys?: string[];
  capabilities?: UniversalViewCapability[];
  islands?: UniversalViewIslandDescriptor[];
  companions?: UniversalViewCompanionDescriptor[];
  resources?: UniversalViewResourceDescriptor[];
  strategy?: UniversalViewHydrationStrategy;
  mismatch?: 'recover-boundary' | 'warn' | 'throw' | 'reload';
  nonce?: string;
  cspNonce?: string;
  buildId?: string;
  domArtifact?: UniversalViewArtifact;
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
  render?: Record<string, unknown>;
}

export interface UniversalViewRenderResult<TState = Record<string, unknown>> {
  html: string;
  body: string;
  descriptor: UniversalViewDescriptorValue;
  publicState: TState;
  state: { bytes: number; sha256: string | null };
  scripts: { descriptor: string; state: string; boot: string; html: string };
  assets: { browserEntry: string; browserBoot: string; required: boolean };
  headers: Record<string, string>;
  durationMs: number;
}

export class UniversalViewDescriptor {
  constructor(input: Partial<UniversalViewDescriptorValue> & { view?: string; viewName?: string }, options?: Record<string, unknown>);
  readonly id: string;
  readonly view: string;
  toJSON(): UniversalViewDescriptorValue;
  snapshot(): UniversalViewDescriptorValue;
}
export function createUniversalViewDescriptor(input: ConstructorParameters<typeof UniversalViewDescriptor>[0], options?: Record<string, unknown>): UniversalViewDescriptor;

export class PublicStateSerializer {
  constructor(options?: Record<string, unknown>);
  select(source: unknown, allow?: string[], options?: Record<string, unknown>): Record<string, unknown>;
  sanitize(value: unknown, options?: Record<string, unknown>): unknown;
  serialize(value: unknown, options?: Record<string, unknown>): { value: unknown; json: string; bytes: number; sha256: string };
  renderScript(value: unknown, options: { id?: string; descriptorId?: string; nonce?: string }): string;
}

export class UniversalSourceAnalyzer {
  constructor(options?: Record<string, unknown>);
  analyze(viewName: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export class UniversalViewManifest {
  constructor(input?: Record<string, unknown>, options?: Record<string, unknown>);
  static fromFile(file: string, options?: Record<string, unknown>): Promise<UniversalViewManifest>;
  readonly buildId: string | null;
  readonly views: Record<string, UniversalViewDescriptorValue>;
  get(viewName: string): UniversalViewDescriptor | null;
  has(viewName: string): boolean;
  verify(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  toJSON(options?: { includeIntegrity?: boolean }): Record<string, unknown>;
}

export class UniversalViewRequest {
  with(data?: Record<string, unknown>): this;
  public(value?: unknown, keys?: string[] | null): this;
  capabilities(...capabilities: UniversalViewCapability[]): this;
  island(island: UniversalViewIslandDescriptor): this;
  companion(companion: UniversalViewCompanionDescriptor): this;
  resource(resource: UniversalViewResourceDescriptor): this;
  root(selector: string): this;
  wrap(value?: boolean, options?: { tag?: string; className?: string }): this;
  embed(value?: boolean): this;
  hydrate(value?: boolean): this;
  signal(signal: AbortSignal): this;
  render<TState = Record<string, unknown>>(options?: UniversalViewRenderOptions): Promise<UniversalViewRenderResult<TState>>;
  describe(options?: UniversalViewRenderOptions): Promise<UniversalViewDescriptor>;
}

export class UniversalViewManager {
  constructor(options: { view: unknown; app?: unknown; events?: unknown; logger?: unknown; config?: Record<string, unknown>; compatibility?: Record<string, unknown>; serializer?: PublicStateSerializer; analyzer?: UniversalSourceAnalyzer; manifest?: UniversalViewManifest });
  readonly view: unknown;
  readonly config: Readonly<Record<string, unknown>>;
  readonly closed: boolean;
  request(viewName: string): UniversalViewRequest;
  analyze(viewName: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  describe(viewName: string, options?: UniversalViewRenderOptions): Promise<UniversalViewDescriptor>;
  render<TState = Record<string, unknown>>(viewName: string, data?: Record<string, unknown>, options?: UniversalViewRenderOptions): Promise<UniversalViewRenderResult<TState>>;
  renderDescriptorScript(descriptor: UniversalViewDescriptor | UniversalViewDescriptorValue, options?: { nonce?: string }): string;
  renderBootScript(options?: { nonce?: string }): string;
  loadManifest(file?: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  precompile(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  health(): Record<string, unknown>;
  close(): void;
}

export function normalizeUniversalViewConfiguration(input?: Record<string, unknown>, compatibility?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export function precompileUniversalViews(options?: Record<string, unknown>): Promise<Record<string, unknown>>;

export class UniversalViewError extends Error { code: string; status: number; retryable: boolean; phase: string | null; viewName: string | null; details: unknown; toJSON(): Record<string, unknown>; }
export class UniversalViewConfigurationError extends UniversalViewError {}
export class UniversalViewSerializationError extends UniversalViewError {}
export class UniversalViewManifestError extends UniversalViewError {}
export class UniversalViewSecurityError extends UniversalViewError {}
export class UniversalViewCapabilityError extends UniversalViewError {}

export const UNIVERSAL_VIEW_VERSION: string;
export const UNIVERSAL_VIEW_PROTOCOL_VERSION: number;
export const UNIVERSAL_VIEW_MANIFEST_SCHEMA_VERSION: number;
export const UNIVERSAL_VIEW_MANIFEST_VERSION: string;
export const UNIVERSAL_HYDRATION_STRATEGIES: readonly UniversalViewHydrationStrategy[];
export const UNIVERSAL_BROWSER_CAPABILITIES: readonly UniversalViewCapability[];
