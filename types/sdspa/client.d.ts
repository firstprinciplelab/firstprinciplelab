import type { SdspaPageInput } from './index.d.ts';

export interface SdspaClientOptions {
  window?: Window;
  document?: Document;
  fetch?: typeof globalThis.fetch;
  config?: Record<string, unknown>;
  assetRuntime?: unknown;
  integrations?: unknown;
}

export interface SdspaNavigateOptions extends Record<string, unknown> {
  method?: string;
  body?: BodyInit | null;
  replace?: boolean;
  popstate?: boolean;
  force?: boolean;
  form?: boolean;
  navigationId?: string;
}

export class SdspaClient {
  constructor(options?: SdspaClientOptions);
  static create(options?: SdspaClientOptions): Promise<SdspaClient>;
  static instance(): SdspaClient | null;
  started: boolean;
  destroyed: boolean;
  currentPage: SdspaPageInput | null;
  readonly currentNavigation: unknown;
  readonly currentLayout: unknown;
  readonly currentAssets: readonly unknown[];
  start(): Promise<this>;
  stop(): Promise<void>;
  destroy(): Promise<void>;
  navigate(url: string | URL, options?: SdspaNavigateOptions): Promise<SdspaPageInput | null>;
  reload(options?: SdspaNavigateOptions): Promise<SdspaPageInput | null>;
  prefetch(url: string | URL, options?: Record<string, unknown>): Promise<SdspaPageInput | null>;
  prefetchUrl(url: string | URL, options?: Record<string, unknown>): Promise<SdspaPageInput | null>;
  prefetchPage(url: string | URL, options?: Record<string, unknown>): Promise<SdspaPageInput | null>;
  prefetchResource(url: string | URL, options?: Record<string, unknown>): Promise<SdspaPageInput | null>;
  back(): this;
  forward(): this;
  clearCache(): unknown;
  on(name: string, listener: (event: unknown) => void, options?: Record<string, unknown>): () => void;
  status(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  trace(): Record<string, unknown>[];
}

export function bootSdspa(options?: SdspaClientOptions): Promise<SdspaClient>;
export const startSdspa: typeof bootSdspa;
export function getSdspa(): SdspaClient | null;
export function navigate(url: string | URL, options?: SdspaNavigateOptions): Promise<SdspaPageInput | null>;
export function prefetch(url: string | URL, options?: Record<string, unknown>): Promise<SdspaPageInput | null>;
export function stopSdspa(): Promise<void | undefined>;
export function status(): Record<string, unknown>;

declare const sdspa: Readonly<{
  boot: typeof bootSdspa;
  start: typeof startSdspa;
  stop: typeof stopSdspa;
  get: typeof getSdspa;
  navigate: typeof navigate;
  prefetch: typeof prefetch;
  status: typeof status;
}>;
export default sdspa;
