import type { BaseDriver, OperationOptions, RNFS, RNFSConfig, ReadableLike, StorageInput } from './index.js';
export declare function createTestRNFS(options?: RNFSConfig): RNFS;
export declare function collectStream(stream: ReadableLike, options: { maxBytes: number; signal?: AbortSignal }): Promise<Uint8Array>;
export declare function readableFrom(value: StorageInput): ReadableLike;
export interface FaultRule { delayMs?: number; failAt?: number | number[]; afterCalls?: number; always?: boolean; phase?: 'before' | 'after'; code?: string; message?: string; status?: number; retryable?: boolean; details?: Record<string, unknown>; transform?(value: unknown, context: Record<string, unknown>): unknown; }
export declare class FaultInjectionDriver extends BaseDriver { constructor(driver: BaseDriver, plan?: Record<string, number | FaultRule>); readonly driver: BaseDriver; count(operation: string): number; reset(): this; }
