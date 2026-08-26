export interface WritableLike {
  write(chunk: string | Uint8Array): boolean;
  on?(event: string, listener: (...args: any[]) => void): this;
  once?(event: string, listener: (...args: any[]) => void): this;
  off?(event: string, listener: (...args: any[]) => void): this;
  removeListener?(event: string, listener: (...args: any[]) => void): this;
  isTTY?: boolean;
  columns?: number;
  rows?: number;
  getColorDepth?(): number;
}

export interface ReadableLike {
  on?(event: string, listener: (...args: any[]) => void): this;
  removeListener?(event: string, listener: (...args: any[]) => void): this;
  resume?(): this;
  setRawMode?(enabled: boolean): this;
  isTTY?: boolean;
}

export interface TerminalSessionOptions {
  stream?: WritableLike;
  inputStream?: ReadableLike;
  highWaterMarkBytes?: number;
  maxPendingBytes?: number;
  maxPendingItems?: number;
  overflow?: 'coalesce' | 'drop-oldest' | 'drop-new' | 'error';
  drainTimeoutMs?: number;
  fps?: number;
  renderBudgetMs?: number;
  autoUnref?: boolean;
  manageSignals?: boolean;
  handleSignals?: boolean;
  signals?: string[];
  fresh?: boolean;
  [key: string]: unknown;
}

export type TerminalOptions = TerminalSessionOptions;

export interface TerminalDisposalError {
  where: string;
  name: string;
  code: string | null;
  message: string;
}

export interface TerminalDisposalResult {
  readonly disposed: true;
  readonly errors: readonly TerminalDisposalError[];
}

export interface WriteResult {
  written: boolean;
  bytes?: number;
  backpressured?: boolean;
  reason?: string;
  unchanged?: boolean;
}

export class TerminalWriter {
  constructor(stream?: WritableLike, options?: TerminalSessionOptions);
  readonly stream: WritableLike;
  readonly pendingBytes: number;
  readonly pendingItems: number;
  readonly maxPendingBytes: number;
  readonly maxPendingItems: number;
  readonly closed: boolean;
  write(value: unknown, options?: { coalesceKey?: string }): Promise<WriteResult | void>;
  writeln(value?: unknown, options?: { coalesceKey?: string }): Promise<WriteResult | void>;
  flush(): Promise<void>;
  close(options?: { flush?: boolean }): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class RenderScheduler {
  constructor(options?: { fps?: number; budgetMs?: number; renderBudgetMs?: number; unref?: boolean; metrics?: unknown });
  request(key: string, render: () => unknown | Promise<unknown>): boolean;
  schedule<T = unknown>(key: string, render: () => T | Promise<T>): Promise<T>;
  cancel(key: string, reason?: Error): boolean;
  flush(): Promise<void>;
  close(reason?: Error): void;
  shutdown(reason?: Error): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export interface CursorRegion {
  readonly id: unknown;
  readonly lines: number;
  release(): boolean;
}

export class CursorManager {
  constructor(writer: TerminalWriter);
  hide(owner?: unknown): Promise<void>;
  show(owner?: unknown): Promise<boolean>;
  acquireHidden(owner?: unknown): Promise<() => Promise<boolean>>;
  save(): Promise<unknown>;
  restore(): Promise<unknown>;
  clearLine(): Promise<unknown>;
  clearScreen(): Promise<unknown>;
  up(lines?: number): Promise<unknown>;
  down(lines?: number): Promise<unknown>;
  right(columns?: number): Promise<unknown>;
  left(columns?: number): Promise<unknown>;
  acquireRegion(lines?: number, owner?: unknown): CursorRegion;
  releaseRegion(id: unknown): boolean;
  restoreAll(): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class SignalManager {
  constructor(options?: { signals?: string[]; onError?: (error: unknown, signal: string) => unknown });
  register(callback: (signal: string) => unknown): () => void;
  start(callback?: (signal: string) => unknown): this | (() => void);
  close(): void;
  dispose(): void;
  static dispatch(signal: string): void;
  static snapshot(signals?: string[]): Record<string, number>;
  static installed(signals?: string[]): Record<string, boolean>;
}

export class ScreenBuffer {
  constructor(width?: number, height?: number, fill?: string);
  width: number;
  height: number;
  fill: string;
  lines: string[];
  resize(width: number, height?: number): this;
  clear(fill?: string): this;
  write(row: number, column: number, value: unknown): this;
  drawBox(row: number, column: number, width: number, height: number, options?: Record<string, unknown>): this;
  toString(): string;
  snapshot(): string[];
}

export class ScreenDiffer {
  constructor(options?: { resetEachLine?: boolean });
  diff(nextLines: string[] | string, options?: { rowOffset?: number }): string;
  reset(): void;
  snapshot(): string[];
}

export class InputManager {
  constructor(stream?: ReadableLike, options?: Record<string, unknown>);
  acquire(handler: (chunk: unknown) => unknown, options?: { raw?: boolean }): () => void;
  release(handler: (chunk: unknown) => unknown, options?: { raw?: boolean }): boolean;
  close(): void;
  snapshot(): { closed: boolean; leases: number; listeners: number; rawRefs: number; rawMode: boolean };
}

export class TerminalSession {
  constructor(options?: TerminalSessionOptions);
  readonly id: number;
  readonly signal: AbortSignal;
  readonly disposed: boolean;
  readonly columns: number;
  readonly rows: number;
  readonly stream: WritableLike;
  readonly writer: TerminalWriter;
  readonly scheduler: RenderScheduler;
  readonly cursor: CursorManager;
  readonly input: InputManager;
  readonly screenDiffer: ScreenDiffer;
  on(event: string, listener: (...args: any[]) => void): this;
  once(event: string, listener: (...args: any[]) => void): this;
  off(event: string, listener: (...args: any[]) => void): this;
  emit(event: string, ...args: any[]): boolean;
  write(value: unknown, options?: { coalesceKey?: string }): Promise<WriteResult | void>;
  writeln(value?: unknown, options?: { coalesceKey?: string }): Promise<WriteResult | void>;
  requestFrame(key: string, render: () => unknown | Promise<unknown>): boolean;
  render(key: string, value: unknown, options?: { coalesceKey?: string }): Promise<unknown>;
  renderScreen(lines: string[] | string, options?: { rowOffset?: number }): Promise<unknown>;
  interrupt(value: unknown): Promise<unknown>;
  hideCursor(owner?: unknown): Promise<void>;
  showCursor(owner?: unknown): Promise<boolean | void>;
  clearLine(): Promise<void>;
  moveCursor(dx?: number, dy?: number): Promise<unknown>;
  enterAlternateScreen(): Promise<void>;
  leaveAlternateScreen(): Promise<void>;
  register(component: { dispose?(): unknown | Promise<unknown> }): () => boolean;
  unregister(component: object): boolean;
  flush(): Promise<void>;
  health(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  dispose(options?: { flush?: boolean; reason?: Error; throwOnError?: boolean }): Promise<TerminalDisposalResult>;
  close(options?: { flush?: boolean; reason?: Error; throwOnError?: boolean }): Promise<TerminalDisposalResult>;
}
