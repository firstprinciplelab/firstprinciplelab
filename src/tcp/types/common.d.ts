export type BinaryLike = Uint8Array | ArrayBuffer | string;
export type Awaitable<T> = T | Promise<T>;
export interface DisposableAsync { [Symbol.asyncDispose](): Promise<void>; }
export interface EventLike {
  on(event: string | symbol, listener: (...args: any[]) => any): this;
  once(event: string | symbol, listener: (...args: any[]) => any): this;
  off(event: string | symbol, listener: (...args: any[]) => any): this;
  emit(event: string | symbol, ...args: any[]): boolean;
}
export interface PressureSnapshot { saturated: boolean; [key: string]: unknown; }
export interface HealthSnapshot { status?: 'healthy' | 'degraded' | 'unhealthy'; ok?: boolean; [key: string]: unknown; }
export interface OperationOptions { timeoutMs?: number; signal?: AbortSignal; unrefTimers?: boolean; [key: string]: unknown; }
