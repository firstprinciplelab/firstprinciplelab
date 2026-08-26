export * from './mocking.js';
export declare class DSLRegistry { constructor(options?: object); readonly root: object; readonly fixtures: Map<string, unknown>; seal(): this; manifest(): unknown[] }
export declare class MemoryTTY { constructor(options?: { isTTY?: boolean; columns?: number; rows?: number }); isTTY: boolean; columns: number; rows: number; toString(): string; clear(): void }
export declare class OutputRecorder { records: Array<{ type: string; value: string; timestamp: number }>; write(type: string, value: unknown): boolean; text(type?: string | null): string; clear(): void }
export declare function runRegistered(options?: object): Promise<import('./index.js').RunSummary>;
