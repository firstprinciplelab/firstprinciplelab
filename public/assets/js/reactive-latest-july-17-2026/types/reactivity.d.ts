export interface Signal<T> {
  (): T;
  set(value: T | ((current: T) => T)): void;
  trigger(): void;
  value: T;
  readonly __v_isRef: true;
  readonly __rn_isRef: true;
}
export interface Computed<T> { (): T; set?(value: T): void; value: T; stop?(): void; readonly __v_isRef: true; }
export interface EffectOptions { name?: string; priority?: 'high' | 'normal' | 'low'; sync?: boolean; onError?(error: unknown): void; }
export interface WatchOptions extends EffectOptions { immediate?: boolean; deep?: boolean; flush?: 'pre' | 'post' | 'sync'; }
export function signal<T>(initial: T, options?: { name?: string; equals?: (next: T, previous: T) => boolean }): Signal<T>;
export const createSignal: typeof signal;
export function computed<T>(getter: (() => T) | { get(): T; set?(value: T): void }, dependencies?: Array<() => unknown>, options?: EffectOptions): Computed<T>;
export function effect(fn: () => unknown | (() => void), dependencies?: Array<() => unknown>, options?: EffectOptions): () => void;
export const createEffect: typeof effect;
export function batch<T>(fn: () => T): T;
export function nextTick(fn?: () => void): Promise<void>;
export function watch<T>(source: Signal<T> | (() => T) | Array<Signal<unknown> | (() => unknown)>, callback: (value: T, previous: T | undefined, onCleanup: (fn: () => void) => void) => void, options?: WatchOptions): () => void;
export function watchEffect(fn: () => unknown | (() => void), options?: WatchOptions): () => void;
export function ref<T>(value: T): Signal<T>;
export function shallowRef<T>(value: T): Signal<T>;
export function reactive<T extends object>(value: T): T;
export function readonly<T extends object>(value: T): Readonly<T>;
export function shallowReactive<T extends object>(value: T): T;
export function shallowReadonly<T extends object>(value: T): Readonly<T>;
export function isSignal(value: unknown): value is Signal<unknown>;
export function isRef(value: unknown): value is Signal<unknown>;
export function unref<T>(value: T | Signal<T>): T;
export function toRefs<T extends object>(value: T): { [K in keyof T]: Signal<T[K]> };
export function startTransition<T>(fn: () => T): T;
export function effectScope(detached?: boolean): { active: boolean; run<T>(fn: () => T): T; stop(): void };
export function getActiveSignalsSnapshot(): Record<string, unknown>;
export function restoreSignals(snapshot: Record<string, unknown>): void;
