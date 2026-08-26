import type { WritableLike } from './terminal.js';

export interface MemoryTTYOptions {
  isTTY?: boolean;
  colorDepth?: number;
  columns?: number;
  rows?: number;
  backpressureEvery?: number;
  autoDrain?: boolean;
}

export class MemoryTTY implements WritableLike {
  constructor(options?: MemoryTTYOptions);
  isTTY: boolean;
  columns: number;
  rows: number;
  write(chunk: string | Uint8Array): boolean;
  getColorDepth(): number;
  setColorDepth(depth: number): this;
  resize(columns: number, rows?: number): this;
  drain(): void;
  output(): string;
  chunks(): string[];
  clear(): this;
  end(): void;
  on(event: string, listener: (...args: any[]) => void): this;
  once(event: string, listener: (...args: any[]) => void): this;
  removeListener(event: string, listener: (...args: any[]) => void): this;
}

export class FakeClock {
  constructor(start?: number);
  now(): number;
  setTimeout(callback: (...args: any[]) => void, delay?: number, ...args: any[]): number;
  clearTimeout(id: number): void;
  setInterval(callback: (...args: any[]) => void, delay?: number, ...args: any[]): number;
  clearInterval(id: number): void;
  tick(ms?: number): void;
  runAll(): void;
  pending(): number;
}

export class OutputRecorder {
  constructor(stream?: MemoryTTY);
  readonly stream: MemoryTTY;
  text(): string;
  plain(): string;
  frames(): string[];
  clear(): this;
  snapshot(): Record<string, unknown>;
}

export function createDeterministicRandom(seed?: string | number): () => number;
