import type { ConfigTree } from './core.js';
export default class Config {
  constructor(options?: Record<string, unknown>);
  readonly profileName: string;
  readonly enterprise: Record<string, unknown>;
  ready: boolean;
  load(): Promise<this>;
  reload(): Promise<this>;
  loadSnapshot(snapshot: ConfigTree, options?: Record<string, unknown>): Promise<this>;
  loadSnapshotSync(snapshot: ConfigTree, options?: Record<string, unknown>): this;
  loadSnapshotAsyncLegacy(snapshot: ConfigTree, options?: Record<string, unknown>): Promise<this>;
  get(path: string, fallback?: unknown): unknown;
  require(path: string): unknown;
  has(path: string): boolean;
  ns(namespace: string): unknown;
  set(path: string, value: unknown, options?: unknown): this;
  merge(value: ConfigTree, options?: unknown): this;
  transaction(callback: Function): Promise<this>;
  snapshot(options?: Record<string, unknown>): ConfigTree;
  close(): Promise<this>;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  asCallable(): Function;
  static create(options?: Record<string, unknown>): Function;
}
