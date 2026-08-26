import type { RawNodeConfig, ConfigOptions } from './core.js';
export class FakeSecretProvider { constructor(values?: Record<string, unknown>); resolve(key: string): Promise<unknown>; set(key: string, value: unknown): this; }
export class MemoryRolloutTransport { publish(channel: string, payload: unknown): Promise<number>; subscribe(channel: string, listener: (payload: unknown) => void): Promise<{ unsubscribe(): void }>; }
export function createTestConfig(snapshot?: Record<string, unknown>, options?: ConfigOptions): RawNodeConfig;
