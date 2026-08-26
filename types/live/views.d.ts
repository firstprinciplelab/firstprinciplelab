export type LiveViewFormat = 'rnv' | 'markdown' | 'docs';
export type LiveMarkdownTrust = 'application' | 'tenant' | 'untrusted';

export interface LiveViewDescriptorOptions {
  layout?: string | false | null;
  toc?: boolean;
  tocDepth?: 1 | 2 | 3 | 4 | 5 | 6 | number;
  components?: boolean | Record<string, unknown>;
  tokens?: boolean | Record<string, unknown>;
  title?: string;
  pageModules?: readonly string[] | string;
  sdspaRegions?: readonly string[] | string;
  morph?: boolean;
  render?: Record<string, unknown> | null;
  markdown?: Record<string, unknown>;
  tokenOptions?: Record<string, unknown>;
  componentOptions?: Record<string, unknown>;
}

export interface LiveViewDescriptorInput {
  name: string;
  format?: LiveViewFormat | 'md' | 'view' | 'html' | 'documentation' | 'docs-markdown';
  trust?: LiveMarkdownTrust;
  options?: LiveViewDescriptorOptions;
  layout?: LiveViewDescriptorOptions['layout'];
  toc?: boolean;
  tocDepth?: number;
  components?: LiveViewDescriptorOptions['components'];
  tokens?: LiveViewDescriptorOptions['tokens'];
  title?: string;
  pageModules?: LiveViewDescriptorOptions['pageModules'];
  sdspaRegions?: LiveViewDescriptorOptions['sdspaRegions'];
  morph?: boolean;
}

export interface LiveViewDescriptor {
  readonly __rawnodeLiveViewDescriptor: true;
  readonly name: string;
  readonly format: LiveViewFormat;
  readonly trust: LiveMarkdownTrust;
  readonly options: Readonly<LiveViewDescriptorOptions>;
  readonly legacyString: boolean;
  readonly fingerprint: string;
}

export interface LiveViewRenderResult {
  readonly html: string;
  readonly format: LiveViewFormat;
  readonly view: string | null;
  readonly trust: LiveMarkdownTrust;
  readonly descriptor: LiveViewDescriptor;
  readonly title: string | null;
  readonly meta: Readonly<Record<string, unknown>>;
  readonly toc: readonly Readonly<Record<string, unknown>>[];
  readonly layout: string | false | null;
  readonly pageModules: readonly string[];
  readonly sdspaRegions: readonly string[];
  readonly morph: boolean | null;
  readonly filePath: string | null;
  readonly sourceBytes: number;
  readonly htmlBytes: number;
  readonly renderedAt: number;
}


export interface LiveViewPublicMetadata {
  readonly format: LiveViewFormat | null;
  readonly view: string | null;
  readonly trust: LiveMarkdownTrust | null;
  readonly title: string | null;
  readonly toc: readonly Readonly<Record<string, unknown>>[];
  readonly layout: string | null;
  readonly pageModules: readonly string[];
  readonly sdspaRegions: readonly string[];
  readonly morph: boolean | null;
  readonly sourceBytes: number;
  readonly htmlBytes: number;
}

export interface LiveViewAdapter {
  readonly name?: string;
  readonly aliases?: readonly string[];
  render(context: LiveViewRenderContext): Promise<LiveViewRenderResult>;
  inspect?(context: LiveViewRenderContext): Promise<unknown>;
  warm?(context: LiveViewRenderContext): Promise<boolean>;
}

export interface LiveViewFormatRegistryOptions {
  production?: boolean;
  duplicatePolicy?: 'error' | 'replace' | 'ignore';
  allowUnregister?: boolean;
}

export class LiveViewFormatRegistry {
  constructor(options?: LiveViewFormatRegistryOptions);
  readonly frozen: boolean;
  register(name: string, adapter: LiveViewAdapter, options?: Record<string, unknown>): this;
  alias(alias: string, target: string): this;
  unregister(name: string): boolean;
  has(name: string): boolean;
  resolve(name: string): LiveViewAdapter;
  inspect(name: string): Readonly<Record<string, unknown>> | null;
  list(): Readonly<Record<string, unknown>>[];
  freeze(): this;
  snapshot(): Readonly<Record<string, unknown>>;
}

export interface LiveViewRenderContextOptions {
  component?: import('./index.js').LiveComponent | null;
  descriptor?: LiveViewDescriptor;
  renderer?: LiveViewRenderer | null;
  registry?: LiveViewFormatRegistry | null;
  app?: unknown;
  view?: unknown;
  runtime?: import('./index.js').LiveRuntime | null;
  logger?: unknown;
  metrics?: unknown;
  production?: boolean;
  config?: Record<string, unknown>;
  renderOptions?: Record<string, unknown>;
}

export class LiveViewRenderContext {
  constructor(options?: LiveViewRenderContextOptions);
  readonly component: import('./index.js').LiveComponent | null;
  readonly descriptor: LiveViewDescriptor;
  rnvData(): Record<string, unknown>;
  markdownData(): Record<string, unknown>;
  docsData(): Record<string, unknown>;
  publicLiveContext(): Readonly<Record<string, unknown>>;
  markdownOptions(overrides?: Record<string, unknown>): Record<string, unknown>;
  renderEmbeddedLive(name: string, props?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  result(html: unknown, metadata?: Record<string, unknown>): LiveViewRenderResult;
}

export interface LiveViewRendererOptions {
  app?: unknown;
  view?: unknown;
  runtime?: import('./index.js').LiveRuntime | null;
  logger?: unknown;
  metrics?: unknown;
  production?: boolean;
  config?: Record<string, unknown>;
  registry?: LiveViewFormatRegistry;
}

export class LiveViewRenderer {
  constructor(options?: LiveViewRendererOptions);
  readonly registry: LiveViewFormatRegistry;
  descriptor(componentOrView: import('./index.js').LiveComponent | string | LiveViewDescriptorInput): LiveViewDescriptor;
  render(component: import('./index.js').LiveComponent, renderOptions?: Record<string, unknown>): Promise<LiveViewRenderResult>;
  renderHtml(component: import('./index.js').LiveComponent, renderOptions?: Record<string, unknown>): Promise<string>;
  inspect(componentOrDescriptor: import('./index.js').LiveComponent | string | LiveViewDescriptorInput, options?: Record<string, unknown>): Promise<unknown>;
  warm(componentOrDescriptor: import('./index.js').LiveComponent | string | LiveViewDescriptorInput, options?: Record<string, unknown>): Promise<boolean>;
  createContext(component: import('./index.js').LiveComponent | null, descriptor: LiveViewDescriptor, renderOptions?: Record<string, unknown>): LiveViewRenderContext;
  manifest(): Readonly<Record<string, unknown>>;
  health(): Readonly<Record<string, unknown>>;
  snapshot(): Readonly<Record<string, unknown>>;
  close(): Promise<boolean>;
}

export class LiveViewError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly details: Record<string, unknown> | null;
  toJSON(options?: { production?: boolean }): Readonly<Record<string, unknown>>;
  static wrap(error: unknown, options?: Record<string, unknown>): LiveViewError;
}

export const LIVE_VIEW_FORMAT: Readonly<{ RNV: 'rnv'; MARKDOWN: 'markdown'; DOCS: 'docs' }>;
export const LIVE_MARKDOWN_TRUST: Readonly<{ APPLICATION: 'application'; TENANT: 'tenant'; UNTRUSTED: 'untrusted' }>;
export function normalizeLiveViewDescriptor(input: string | LiveViewDescriptorInput, options?: Record<string, unknown>): LiveViewDescriptor;
export function normalizeLiveViewFormat(value: unknown): LiveViewFormat;
export function isLiveViewDescriptor(value: unknown): value is LiveViewDescriptor;
export function liveViewDescriptorFingerprint(descriptor: string | LiveViewDescriptorInput | LiveViewDescriptor): string;
export function createLiveViewRenderer(options?: LiveViewRendererOptions): LiveViewRenderer;
export function createDefaultLiveViewRegistry(options?: Record<string, unknown>): LiveViewFormatRegistry;

export class RnvLiveViewAdapter implements LiveViewAdapter {
  render(context: LiveViewRenderContext): Promise<LiveViewRenderResult>;
  inspect(context: LiveViewRenderContext): Promise<unknown>;
  warm(context: LiveViewRenderContext): Promise<boolean>;
}
export class MarkdownLiveViewAdapter implements LiveViewAdapter {
  render(context: LiveViewRenderContext): Promise<LiveViewRenderResult>;
  inspect(context: LiveViewRenderContext): Promise<unknown>;
  warm(context: LiveViewRenderContext): Promise<boolean>;
}
export class DocsLiveViewAdapter implements LiveViewAdapter {
  render(context: LiveViewRenderContext): Promise<LiveViewRenderResult>;
  inspect(context: LiveViewRenderContext): Promise<unknown>;
  warm(context: LiveViewRenderContext): Promise<boolean>;
}
