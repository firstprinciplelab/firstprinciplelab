import type {
  UniversalViewCapability,
  UniversalViewCompanionDescriptor,
  UniversalViewDescriptorValue,
  UniversalViewIslandDescriptor,
} from './universal.js';

export interface DisposableLike {
  dispose?(): void | Promise<void>;
  close?(): void | Promise<void>;
  unmount?(reason?: unknown): void | Promise<void>;
  pause?(): void;
  resume?(): void;
  [Symbol.dispose]?(): void;
  [Symbol.asyncDispose]?(): Promise<void>;
}

export class ModulePolicy {
  constructor(options?: Record<string, unknown>);
  authorize(specifier: string): this;
  authorizeMany(specifiers?: string[]): this;
  revoke(specifier: string): this;
  isAuthorized(specifier: string): boolean;
  validate(specifier: string): string;
  import(specifier: string, context?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
}

export class BrowserCapabilityRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: UniversalViewCapability, definition: unknown, options?: { replace?: boolean }): this;
  freeze(): this;
  has(name: UniversalViewCapability): boolean;
  loaded(name: UniversalViewCapability): boolean;
  get<T = unknown>(name: UniversalViewCapability, fallback?: T | null): T | unknown;
  resolve<T = unknown>(name: UniversalViewCapability, context?: Record<string, unknown>): Promise<T>;
  resolveMany(names?: UniversalViewCapability[], context?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class HydrationScope implements AsyncDisposable {
  constructor(options?: Record<string, unknown>);
  readonly id: string;
  readonly root: Node | null;
  readonly signal: AbortSignal;
  own<T>(value: T, metadata?: Record<string, unknown>): T;
  child(options?: Record<string, unknown>): HydrationScope;
  effect(Reactive: unknown, fn: () => unknown, options?: Record<string, unknown>): unknown;
  listen(target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean): unknown;
  abortOn(signal: AbortSignal, listener?: ((reason: unknown) => void) | null): unknown;
  observe(observer: { observe(target: Node, options?: unknown): void; disconnect(): void }, target: Node, options?: unknown): unknown;
  timer(callback: () => void, delay: number, options?: { interval?: boolean; label?: string }): unknown;
  activate(): this;
  pause(): this;
  resume(): this;
  updateContext(values?: Record<string, unknown>): this;
  snapshot(): Record<string, unknown>;
  dispose(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  [Symbol.asyncDispose](): Promise<void>;
}

export class DomOwnershipRegistry {
  constructor(options?: Record<string, unknown>);
  register(owner: string, selector: string): this;
  claim(node: Node, owner: string, metadata?: Record<string, unknown>): () => boolean;
  release(node: Node, owner?: string | null): boolean;
  ownerOf(node: Node, stopAt?: Node | null): Record<string, unknown> | null;
  canMutate(node: Node, owner?: string, root?: Node | null): boolean;
  snapshot(): Record<string, unknown>;
}

export class IslandRuntime {
  constructor(options?: Record<string, unknown>);
  register(name: string, loader: (context: Record<string, unknown>) => unknown): this;
  unregister(name: string): boolean;
  scan(root: ParentNode, declarations?: UniversalViewIslandDescriptor[], context?: Record<string, unknown>): unknown[];
  settleInitial(records?: unknown[]): Promise<unknown[]>;
  hydrate(element: Element, declaration?: UniversalViewIslandDescriptor, context?: Record<string, unknown>): Promise<unknown>;
  hydrateManual(target: string | Element, context?: Record<string, unknown>): Promise<unknown>;
  dispose(root?: ParentNode | null): Promise<unknown[]>;
  snapshot(): Record<string, unknown>;
}

export class CompanionRuntime {
  constructor(options?: Record<string, unknown>);
  mountAll(root: Element, declarations?: UniversalViewCompanionDescriptor[], context?: Record<string, unknown>): Promise<unknown[]>;
  mount(root: Element, declaration: UniversalViewCompanionDescriptor, context?: Record<string, unknown>): Promise<unknown>;
  dispose(descriptorId?: string | null): Promise<unknown[]>;
  snapshot(): Record<string, unknown>;
}

export class UniversalViewRuntime implements AsyncDisposable {
  constructor(options?: Record<string, unknown>);
  start(root?: ParentNode | null): Promise<this>;
  scan(root?: ParentNode | null): Promise<unknown[]>;
  hydrate(id: string): Promise<unknown>;
  activatePage(context?: Record<string, unknown>): Promise<unknown>;
  deactivatePage(context?: Record<string, unknown>): Promise<unknown>;
  dispose(target?: string | Node | null): Promise<unknown>;
  reportError(error: unknown, context?: Record<string, unknown>): Error;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}

export function createUniversalViewRuntime(options?: Record<string, unknown>): UniversalViewRuntime;
export function hydrateBindings(root: ParentNode, bindings: unknown, context: Record<string, unknown>, options?: Record<string, unknown>): Record<string, unknown>;
export function createReactiveContext(publicState?: Record<string, unknown>, Reactive?: unknown, extras?: Record<string, unknown>): Record<string, unknown>;
export function installSdspaLifecycle(runtime: UniversalViewRuntime, options?: Record<string, unknown>): () => void;
export function installPageLifecycleGlobal(runtime: UniversalViewRuntime): () => void;
export function resolvePlatformRuntime(name: 'live' | 'sdspa' | 'editor'): unknown;

export class UniversalViewBrowserError extends Error { code: string; descriptorId: string | null; details: unknown; }
export class UniversalViewHydrationError extends UniversalViewBrowserError {}
export class UniversalViewModuleError extends UniversalViewBrowserError {}
export class UniversalViewStateError extends UniversalViewBrowserError {}

export default UniversalViewRuntime;
