export type MaybePromise<T> = T | Promise<T>;
export type SdspaAuthorizer = string | boolean | ((context: SdspaPageContext) => MaybePromise<boolean | {
  allowed?: boolean;
  ok?: boolean;
  message?: string;
  code?: string;
  status?: number;
}>);
export type SdspaDataProvider<T extends Record<string, unknown> = Record<string, unknown>> =
  T | ((context: SdspaPageContext) => MaybePromise<T>);

export interface SdspaPageContext {
  readonly app: unknown;
  readonly config: unknown;
  readonly request: unknown;
  readonly response: unknown;
  readonly req: unknown;
  readonly res: unknown;
  readonly route: unknown;
  readonly routeName: string | null;
  readonly path: string;
  readonly currentPath: string;
  readonly url: string;
  readonly method: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly query: Readonly<Record<string, string>>;
  readonly auth: unknown;
  readonly user: unknown;
  readonly tenant: unknown;
  readonly session: unknown;
  readonly locale: unknown;
  readonly signal: AbortSignal | null;
  readonly requestId: string | null;
  readonly traceId: string | null;
  readonly isInitialRequest: boolean;
  readonly isSdspaNavigation: boolean;
  readonly application: SdspaApplicationDefinition | null;
  readonly shell: SdspaShellDefinition | null;
  readonly layout: SdspaShellDefinition | null;
  readonly page: SdspaPageDefinition | null;
  readonly data: Readonly<Record<string, unknown>>;
  resolve<T = unknown>(key: string, fallback?: T | null): T | null;
  routeIs(...patterns: Array<string | RegExp | Array<string | RegExp>>): boolean;
  urlFor(name: string, params?: Record<string, unknown>, query?: Record<string, unknown> | null): string;
  throwIfAborted(message?: string): this;
  inspect(): Readonly<Record<string, unknown>>;
}

export interface SdspaApplicationInput {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  enabled?: boolean;
  basePath?: string;
  namespace?: string;
  viewRoot?: string;
  routeNamePrefix?: string;
  shell?: string;
  middleware?: string[];
  defaults?: Record<string, unknown>;
  data?: SdspaDataProvider;
  layoutData?: SdspaDataProvider;
  menu?: unknown | ((context: SdspaPageContext) => MaybePromise<unknown>);
  authorize?: SdspaAuthorizer;
  security?: Record<string, unknown>;
  discovery?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface SdspaShellInput {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  enabled?: boolean;
  view?: string;
  target?: string;
  pageTarget?: string;
  compatibilityKey?: string | null;
  key?: string | null;
  buildId?: string | null;
  importMapBuildId?: string | null;
  importMapHash?: string | null;
  assets?: unknown[];
  modules?: unknown[];
  regions?: unknown[];
  defaults?: Record<string, unknown>;
  layoutData?: SdspaDataProvider;
  data?: SdspaDataProvider;
  menu?: unknown | ((context: SdspaPageContext) => MaybePromise<unknown>);
  security?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface SdspaPageInput {
  id?: string;
  name?: string;
  version?: string;
  application?: string;
  path?: string;
  methods?: string[];
  routeName?: string | null;
  view?: string;
  shell?: string | null;
  layout?: string | null | false;
  title?: string | ((context: SdspaPageContext) => MaybePromise<string | null>);
  description?: string;
  data?: SdspaDataProvider;
  layoutData?: SdspaDataProvider;
  props?: SdspaDataProvider;
  authorize?: SdspaAuthorizer;
  middleware?: string[];
  assets?: unknown[];
  modules?: unknown[];
  pageModules?: unknown[];
  regions?: unknown[];
  cache?: Record<string, unknown>;
  prefetch?: Record<string, unknown>;
  hydration?: Record<string, unknown>;
  transition?: string | Record<string, unknown>;
  focus?: Record<string, unknown>;
  scroll?: Record<string, unknown>;
  security?: Record<string, unknown>;
  morph?: boolean;
  preserveScroll?: boolean;
  titleStrategy?: 'server' | 'client' | 'preserve';
  autoRoute?: boolean;
  metadata?: Record<string, unknown>;
}

export class SdspaApplicationDefinition {
  static readonly kind: 'application';
  constructor(source?: SdspaApplicationInput, Target?: Function | null);
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly basePath: string;
  readonly shell: string | null;
  readonly routeNamePrefix: string;
  readonly viewRoot: string;
  readonly data: SdspaApplicationInput['data'];
  readonly layoutData: SdspaApplicationInput['layoutData'];
  readonly menu: SdspaApplicationInput['menu'];
  readonly authorize: SdspaAuthorizer | null;
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaApplicationInput | typeof SdspaApplicationDefinition): SdspaApplicationDefinition;
}

export class SdspaShellDefinition {
  static readonly kind: 'layout';
  constructor(source?: SdspaShellInput, Target?: Function | null);
  readonly id: string;
  readonly view: string;
  readonly target: string;
  readonly pageTarget: string;
  readonly compatibilityKey: string | null;
  readonly buildId: string | null;
  readonly layoutData: SdspaShellInput['layoutData'];
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaShellInput | typeof SdspaShellDefinition): SdspaShellDefinition;
}

export { SdspaShellDefinition as SdspaLayoutDefinition };

export class SdspaPageDefinition {
  static readonly kind: 'page';
  constructor(source?: SdspaPageInput, Target?: Function | null);
  readonly id: string;
  readonly application: string | null;
  readonly path: string;
  readonly routeName: string | null;
  readonly view: string;
  readonly title: SdspaPageInput['title'];
  readonly data: SdspaPageInput['data'];
  readonly layoutData: SdspaPageInput['layoutData'];
  readonly authorize: SdspaAuthorizer | null;
  readonly autoRoute: boolean;
  resolveData(context: SdspaPageContext): Promise<Record<string, unknown>>;
  resolveLayoutData(context: SdspaPageContext): Promise<Record<string, unknown>>;
  resolveTitle(context: SdspaPageContext): Promise<string | null>;
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaPageInput | typeof SdspaPageDefinition): SdspaPageDefinition;
}

export interface SdspaEffectiveDescriptor {
  readonly application: SdspaApplicationDefinition;
  readonly shell: SdspaShellDefinition;
  readonly page: SdspaPageDefinition;
  readonly context: SdspaPageContext;
  readonly options: Readonly<Record<string, unknown>>;
  readonly origins: Readonly<Record<string, { source: string; action: string; value: unknown }>>;
  readonly layers: ReadonlyArray<{ name: string; precedence: number }>;
  readonly fingerprint: string;
  origin(path: string): { source: string; action: string; value: unknown } | null;
  explain(path?: string | null): Readonly<Record<string, unknown>>;
  toJSON(options?: { context?: boolean; origins?: boolean }): Readonly<Record<string, unknown>>;
}

export class SdspaExperienceManager {
  registerApplication(value: SdspaApplicationInput | typeof SdspaApplicationDefinition, options?: Record<string, unknown>): SdspaApplicationDefinition;
  registerShell(value: SdspaShellInput | typeof SdspaShellDefinition, options?: Record<string, unknown>): SdspaShellDefinition;
  registerPage(value: SdspaPageInput | typeof SdspaPageDefinition, options?: Record<string, unknown>): SdspaPageDefinition;
  boot(options?: Record<string, unknown>): Promise<this>;
  prepareRoute(input?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  prepareDocument(input?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  prepareView(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
  explain(input?: string | Record<string, unknown>): Promise<Record<string, unknown>>;
  compileManifest(options?: { path?: string; write?: boolean }): Promise<{ file: string; manifest: Record<string, unknown> }>;
  snapshot(): Readonly<Record<string, unknown>>;
}

export const SDSPA_CLEAR: unique symbol;
export function clearSdspa(): Readonly<{ __rawnodeSdspaClear: true }>;
export function defineSdspaApplication(value?: SdspaApplicationInput | typeof SdspaApplicationDefinition): SdspaApplicationDefinition;
export function defineSdspaShell(value?: SdspaShellInput | typeof SdspaShellDefinition): SdspaShellDefinition;
export function defineSdspaPage(value?: SdspaPageInput | typeof SdspaPageDefinition): SdspaPageDefinition;
export const defineApplication: typeof defineSdspaApplication;
export const defineShell: typeof defineSdspaShell;
export const defineLayout: typeof defineSdspaShell;
export const definePage: typeof defineSdspaPage;
