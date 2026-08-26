import type { RawNodeConfig, ConfigOptions } from './core.js';

export * from './core.js';
export * from './enterprise.js';
export * from './schema.js';
export * from './security.js';
export * from './env.js';
export * from './observability.js';
export * from './compatibility.js';

export class Config {
  constructor(options?: Record<string, unknown>);
  load(options?: Record<string, unknown>): Promise<this>;
  boot(options?: Record<string, unknown>): Promise<this>;
  get(path: string, fallback?: unknown): unknown;
  set(path: string, value: unknown): this;
  snapshot(): Record<string, unknown>;
}
export class SchemaManager { constructor(options?: Record<string, unknown>); }
export class PubSubService { constructor(options?: Record<string, unknown>); }
export class HttpServiceClass { constructor(options?: Record<string, unknown>); }
export const HttpService: {
  HttpService: typeof HttpServiceClass;
  createWebhookServer: Function;
  InMemoryCache: new (...args: any[]) => unknown;
  fetchSSE: Function;
};
export const httpClient: Record<string, Function> & { HTTPClient: new (...args: any[]) => unknown };
export const http: Record<string, Function>;
export const plugins: Record<string, unknown>;
export const defaultPlugins: Record<string, unknown>;
export const pubsubBridge: unknown;
export const httpRemote: unknown;
export const httpWebhookSource: unknown;
export const config: RawNodeConfig;
export function createConfig(options?: ConfigOptions): RawNodeConfig;

declare const rawnodeConfig: RawNodeConfig & {
  config: RawNodeConfig;
  createConfig: typeof createConfig;
  Config: typeof Config;
  SchemaManager: typeof SchemaManager;
  PubSubService: typeof PubSubService;
  HttpService: typeof HttpService;
  HttpServiceClass: typeof HttpServiceClass;
  http: typeof http;
  plugins: typeof plugins;
  enterprise: Record<string, unknown>;
};
export default rawnodeConfig;
