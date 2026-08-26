import type { BsonRuntime } from './index.js';
export function runCli(argv?: string[]): Promise<number>;
export function runDoctor(runtime: BsonRuntime, options?: { depth?: number }): Promise<Readonly<Record<string, unknown>>>;
export function runCompatibilityCheck(api: Record<string, unknown>): Readonly<Record<string, unknown>>;
export function runBenchmark(runtime: BsonRuntime, options?: { iterations?: number }): Readonly<Record<string, unknown>>;
