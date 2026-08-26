import type {
  SchemaInput,
  UniversalValidationResult,
  UniversalValidatorManager,
  ValidationContext,
  ValidationMode,
  ValidationOptions,
} from './universal.js';
export * from './universal.js';

export interface BrowserFieldSnapshot {
  name: string;
  value: unknown;
  initialValue: unknown;
  dirty: boolean;
  touched: boolean;
  visited: boolean;
  validating: boolean;
  pending: boolean;
  stale: boolean;
  valid: boolean;
  invalid: boolean;
  revision: number;
  errors: unknown[];
  warnings: unknown[];
  source: string | null;
  authority: string | null;
}

export class NativeConstraintBridge {
  constructor(options?: Record<string, unknown>);
  apply(form: HTMLFormElement, manifest: Record<string, unknown>): this;
  clear(form: HTMLFormElement): this;
  report(element: HTMLElement, issues?: unknown[]): void;
  snapshot(): Record<string, unknown>;
}

export class CrossTabValidationCoordinator {
  constructor(options?: Record<string, unknown>);
  start(): this;
  publish(payload: unknown): unknown;
  subscribe(listener: (payload: unknown) => void): () => void;
  get(key: string): unknown;
  set(key: string, value: unknown, options?: Record<string, unknown>): this;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export class RemoteValidationClient {
  constructor(options?: Record<string, unknown>);
  validate(request: Record<string, unknown>, options?: { signal?: AbortSignal; transport?: string }): Promise<Record<string, unknown>>;
  cancel(operationId: string): boolean;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export class BrowserFormController<T = Record<string, unknown>> extends EventTarget {
  constructor(form: HTMLFormElement, options?: Record<string, unknown>);
  readonly form: HTMLFormElement;
  readonly mode: ValidationMode;
  start(): this;
  stop(): this;
  field(name: string): BrowserFieldSnapshot | null;
  fields(): BrowserFieldSnapshot[];
  values(): Record<string, unknown>;
  setValue(name: string, value: unknown, options?: Record<string, unknown>): this;
  validateField(name: string, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  validateFields(names: string[], options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  validate(options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  submit(options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  reset(options?: Record<string, unknown>): this;
  hydrateErrors(result: UniversalValidationResult<T> | Record<string, unknown>, options?: Record<string, unknown>): this;
  focusFirstError(): HTMLElement | null;
  snapshot(): Record<string, unknown>;
  close(): void;
}

export class BrowserValidationRuntime {
  constructor(options?: Record<string, unknown>);
  readonly manager: UniversalValidatorManager;
  scan(root?: ParentNode): BrowserFormController[];
  mount(form: HTMLFormElement, options?: Record<string, unknown>): BrowserFormController;
  unmount(form: HTMLFormElement): boolean;
  controller(form: HTMLFormElement): BrowserFormController | null;
  validate<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): UniversalValidationResult<T>;
  validateAsync<T = Record<string, unknown>>(schema: SchemaInput, data: unknown, context?: ValidationContext, options?: ValidationOptions): Promise<UniversalValidationResult<T>>;
  start(root?: ParentNode): this;
  stop(): this;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export function installBrowserValidator(options?: Record<string, unknown>): BrowserValidationRuntime;
export default BrowserValidationRuntime;
