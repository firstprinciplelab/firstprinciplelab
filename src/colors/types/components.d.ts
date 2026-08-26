import type { TerminalSession } from './terminal.js';

export interface ComponentErrorSnapshot {
  readonly name: string;
  readonly code: string | null;
  readonly message: string;
}

export type ProgressRenderResult = string | Promise<unknown>;

export interface ProgressOptions {
  total?: number;
  value?: number;
  current?: number;
  width?: number;
  label?: string;
  format?: string;
  completeChar?: string;
  complete?: string;
  incompleteChar?: string;
  incomplete?: string;
  clearOnComplete?: boolean;
  renderThrottleMs?: number;
  nonTTY?: 'log' | 'final' | 'silent';
  style?: string | ((value: string, options?: Record<string, unknown>) => string);
  completeStyle?: string | ((value: string, options?: Record<string, unknown>) => string);
  incompleteStyle?: string | ((value: string, options?: Record<string, unknown>) => string);
  id?: string;
  signal?: AbortSignal;
  stream?: unknown;
  terminal?: TerminalSession;
  session?: TerminalSession;
  [key: string]: unknown;
}

export interface ProgressSnapshot {
  id: string;
  total: number;
  value: number;
  percent: number;
  elapsedMs: number;
  visibleWidth: number;
  finished: boolean;
  disposed: boolean;
  lastError: ComponentErrorSnapshot | null;
  [key: string]: unknown;
}

export class ProgressBar {
  constructor(sessionOrOptions?: TerminalSession | ProgressOptions, options?: ProgressOptions);
  total: number;
  value: number;
  readonly percent: number;
  readonly elapsedMs: number;
  readonly finished: boolean;
  start(total?: number, value?: number): this;
  setTotal(total: number): this;
  increment(amount?: number, metadata?: Record<string, unknown>): ProgressRenderResult;
  tick(amount?: number, metadata?: Record<string, unknown>): ProgressRenderResult;
  update(value: number, metadata?: Record<string, unknown>): ProgressRenderResult;
  render(metadata?: Record<string, unknown>): ProgressRenderResult;
  finish(metadata?: Record<string, unknown>): Promise<this>;
  complete(metadata?: Record<string, unknown>): Promise<this>;
  stop(metadata?: Record<string, unknown>): Promise<this>;
  dispose(): Promise<void>;
  snapshot(): ProgressSnapshot;
}

export interface SpinnerOptions {
  frames?: string[];
  interval?: number;
  intervalMs?: number;
  speed?: number;
  text?: string;
  role?: string;
  prefix?: string;
  id?: string;
  nonTTY?: 'final' | 'log' | 'silent';
  unref?: boolean;
  signal?: AbortSignal;
  style?: string | ((value: string, options?: Record<string, unknown>) => string);
  frameStyle?: string | ((value: string, options?: Record<string, unknown>) => string);
  clock?: {
    setInterval(callback: (...args: unknown[]) => void, delay?: number): unknown;
    clearInterval(handle: unknown): void;
  };
  terminal?: TerminalSession;
  session?: TerminalSession;
  [key: string]: unknown;
}

export interface SpinnerSnapshot {
  id: string;
  text: string;
  running: boolean;
  frame: number;
  disposed: boolean;
  lastError: ComponentErrorSnapshot | null;
}

export class Spinner {
  constructor(sessionOrOptions?: TerminalSession | SpinnerOptions, options?: SpinnerOptions);
  readonly running: boolean;
  start(text?: string): this;
  updateText(value: string): this;
  stop(finalText?: string | null, options?: { newline?: boolean; [key: string]: unknown }): Promise<this>;
  succeed(text?: string): Promise<this>;
  fail(text?: string): Promise<this>;
  warn(text?: string): Promise<this>;
  info(text?: string): Promise<this>;
  dispose(): Promise<void>;
  snapshot(): SpinnerSnapshot;
}

export interface TableOptions {
  headers?: string[];
  columns?: Array<string | { key?: string; label?: string; align?: 'left' | 'right' | 'center'; width?: number }>;
  border?: boolean;
  maxWidth?: number;
  padding?: number;
  [key: string]: unknown;
}

export class Table {
  constructor(runtime: unknown, rows?: unknown[], options?: TableOptions);
  render(): string;
  toString(): string;
}

export interface BoxOptions {
  title?: string;
  padding?: number;
  width?: number;
  border?: string;
  align?: 'left' | 'right' | 'center';
  [key: string]: unknown;
}

export class Box {
  constructor(runtime: unknown, value: unknown, options?: BoxOptions);
  render(): string;
  toString(): string;
}

export interface DashboardPanelOptions {
  order?: number;
  interval?: number;
  rows?: number;
  [key: string]: unknown;
}

export interface DashboardPanelContext {
  session: TerminalSession;
  signal: AbortSignal;
  width: number;
  height: number;
  name: string;
}

export interface DashboardSnapshot {
  running: boolean;
  disposed: boolean;
  panels: string[];
  intervalMs: number;
  lastError: ComponentErrorSnapshot | null;
}

export class Dashboard {
  constructor(session: TerminalSession, options?: Record<string, unknown>);
  onDispose(fn: () => void | Promise<void>): this;
  panel(name: string, renderer: (context: DashboardPanelContext) => unknown | Promise<unknown>, options?: DashboardPanelOptions): this;
  remove(name: string): boolean;
  start(): Promise<this>;
  render(): Promise<unknown | null>;
  stop(): Promise<this>;
  dispose(): Promise<void>;
  snapshot(): DashboardSnapshot;
}
