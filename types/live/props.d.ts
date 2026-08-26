export type LivePropPrimitiveType =
  | 'any'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'array'
  | 'object'
  | 'date'
  | 'json';

export type LivePropType =
  | LivePropPrimitiveType
  | (abstract new (...args: any[]) => unknown)
  | readonly LivePropType[];

export type LiveUnknownPropsPolicy = 'preserve' | 'strip' | 'error';

export interface LivePropContext {
  component?: Function;
  prop?: string;
  context?: Record<string, unknown>;
}

export interface LivePropOptions {
  required?: boolean;
  default?: unknown;
  hasDefault?: boolean;
  coerce?: boolean | ((value: unknown, context: LivePropContext) => unknown | Promise<unknown>);
  validate?: (value: unknown, context: LivePropContext) => boolean | string | void | Promise<boolean | string | void>;
  alias?: string | null;
  maxBytes?: number;
  maxDepth?: number;
  sensitive?: boolean;
  expose?: boolean;
  immutable?: boolean;
  modelable?: boolean;
  nullable?: boolean;
  serialize?: (value: unknown, context: LivePropContext) => unknown;
}

export interface LivePropsResolverOptions {
  production?: boolean;
  unknown?: LiveUnknownPropsPolicy;
  maxProps?: number;
  maxKeys?: number;
  maxBytes?: number | string;
  maxDepth?: number;
  freeze?: boolean;
}

export interface LiveResolvedProps<T extends Record<string, unknown> = Record<string, unknown>> {
  readonly props: Readonly<T>;
  readonly publicProps: Readonly<Partial<T>>;
  readonly protectedProps: Readonly<Partial<T>>;
  readonly sensitive: readonly string[];
  readonly definitions: Readonly<Record<string, LivePropDefinition>>;
  readonly revision: string;
  readonly publicRevision: string;
}

export interface LivePropsReconciliation<T extends Record<string, unknown> = Record<string, unknown>> extends LiveResolvedProps<T> {
  readonly changed: Readonly<Record<string, { previous: unknown; current: unknown }>>;
  readonly immutableChanged: readonly string[];
}

export class LivePropError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;
}

export class LivePropDefinition {
  constructor(type?: LivePropType, options?: LivePropOptions);
  readonly type: LivePropType;
  readonly options: Readonly<LivePropOptions>;
  required(value?: boolean): LivePropDefinition;
  optional(): LivePropDefinition;
  default(value: unknown): LivePropDefinition;
  coerce(value?: boolean | LivePropOptions['coerce']): LivePropDefinition;
  validate(callback: NonNullable<LivePropOptions['validate']>): LivePropDefinition;
  alias(value: string): LivePropDefinition;
  maxBytes(value: number): LivePropDefinition;
  maxDepth(value: number): LivePropDefinition;
  sensitive(value?: boolean): LivePropDefinition;
  expose(value?: boolean): LivePropDefinition;
  immutable(value?: boolean): LivePropDefinition;
  modelable(value?: boolean): LivePropDefinition;
  nullable(value?: boolean): LivePropDefinition;
  serialize(callback: NonNullable<LivePropOptions['serialize']>): LivePropDefinition;
}

export function prop(type?: LivePropType, options?: LivePropOptions): LivePropDefinition;

export class LivePropsResolver {
  constructor(options?: LivePropsResolverOptions);
  compile(ComponentClass: Function): Readonly<Record<string, LivePropDefinition>>;
  resolve<T extends Record<string, unknown> = Record<string, unknown>>(
    ComponentClass: Function,
    input?: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<LiveResolvedProps<T>>;
  reconcile<T extends Record<string, unknown> = Record<string, unknown>>(
    ComponentClass: Function,
    previous?: Record<string, unknown>,
    incoming?: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<LivePropsReconciliation<T>>;
  public<T extends Record<string, unknown> = Record<string, unknown>>(ComponentClass: Function, props?: T): Readonly<Partial<T>>;
  snapshot(): Readonly<Record<string, unknown>>;
}

export function livePropsRevision(value: unknown): string;
