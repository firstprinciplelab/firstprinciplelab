export interface ViewStudioDiagnosticOptions {
  readonly maxDepth?: number;
  readonly maxEntries?: number;
  readonly maxArrayItems?: number;
  readonly maxStringBytes?: number;
  readonly maxNodes?: number;
  readonly includeStack?: boolean;
  readonly sensitivePaths?: readonly string[];
  readonly replacement?: string;
}

export declare function diagnosticValue(
  value: unknown,
  options?: ViewStudioDiagnosticOptions,
): unknown;

export declare function errorSnapshot(
  error: unknown,
  options?: ViewStudioDiagnosticOptions,
): unknown;

export declare function redact(
  value: unknown,
  sensitivePaths?: readonly string[],
  replacement?: string,
  options?: ViewStudioDiagnosticOptions,
): unknown;

export declare function cloneSafe<T>(value: T): T;
export declare function deepFreeze<T>(value: T): Readonly<T>;

export type ViewDefinitionKind =
  | 'view'
  | 'layout'
  | 'component'
  | 'partial'
  | 'macro'
  | 'helper'
  | 'filter'
  | 'directive'
  | 'global'
  | 'composer'
  | 'creator'
  | 'namespace'
  | 'theme'
  | 'tenant'
  | 'markdown-extension'
  | 'markdown-transform'
  | 'universal-view'
  | 'island'
  | 'companion'
  | 'integration'
  | 'story'
  | 'fixture';

export interface ViewDefinitionShape {
  readonly kind: ViewDefinitionKind;
  readonly id: string;
  readonly version: string;
  readonly view: string | null;
  readonly source: string | null;
  readonly format: string;
  readonly layout: string | null;
  readonly assets: readonly string[];
  readonly modules: readonly string[];
  readonly dependencies: readonly string[];
}

export declare class ViewVariableContract {
  constructor(
    name: string,
    input?: Record<string, unknown> | string,
  );
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly nullable: boolean;
  readonly sensitive: boolean;
  readonly maxBytes: number;
  validate(
    value: unknown,
    context?: Record<string, unknown>,
  ): readonly Record<string, unknown>[];
  toJSON(): Record<string, unknown>;
}

export declare class ViewDefinition {
  static kind: ViewDefinitionKind;
  static id: string | null;
  static version: string;
  static view: string | null;
  static source: string | null;
  static format: string;
  static layout: string | null;
  static variables: Readonly<Record<string, unknown>>;
  static assets: readonly string[];
  static modules: readonly string[];
  static dependencies: readonly string[];
  static describe(): Readonly<ViewDefinitionShape>;
}

export declare class ViewLayoutDefinition
  extends ViewDefinition {
  static target: string;
  static pageTarget: string;
  static regions: readonly string[];
  static compatibilityKey: string | null;
}

export declare class ViewComponentDefinition
  extends ViewDefinition {
  static tagName: string | null;
  static props: Readonly<Record<string, unknown>>;
  static slots: readonly string[];
  static universal: boolean;
  static browserModule: string | null;
}

export declare class ViewHelperDefinition
  extends ViewDefinition {
  static name: string | null;
  static pure: boolean;
  static async: boolean;
  static handle(...args: unknown[]): unknown;
}

export declare class ViewDirectiveDefinition
  extends ViewDefinition {
  static name: string | null;
  static modes: readonly string[];
  static compile(
    expression: string,
    context?: Record<string, unknown>,
  ): unknown;
}

export declare class ViewStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly settings: Readonly<Record<string, unknown>>;
  readonly registry: unknown;
  boot(): Promise<this>;
  close(): Promise<void>;
  ensureDefinitions(
    options?: Record<string, unknown>,
  ): Promise<unknown>;
  registerRuntimeDefinitions(): Promise<Record<string, unknown>>;
  catalog(
    kind?: ViewDefinitionKind | null,
  ): Promise<readonly Record<string, unknown>[]>;
  show(
    id: string,
    kind?: ViewDefinitionKind | null,
  ): Promise<Record<string, unknown>>;
  validate(
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  doctor(
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  render(
    viewName: string,
    data?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
  renderDefinition(
    id: string,
    data?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
  generate(
    kind: string,
    name: string,
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  release(
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  startWatch(
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  startServer(
    options?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
}

export declare function installViewStudio(
  app: unknown,
  options?: Record<string, unknown>,
): ViewStudioManager;

export declare function createViewStudio(
  options?: Record<string, unknown>,
): ViewStudioManager;

export declare function createViewStudioCommands(
  manager: ViewStudioManager,
): unknown[];

export declare class ViewPartialDefinition extends ViewDefinition {}
export declare class ViewMacroDefinition extends ViewDefinition {}
export declare class ViewFilterDefinition extends ViewHelperDefinition {}
export declare class ViewGlobalDefinition extends ViewDefinition {}
export declare class ViewComposerDefinition extends ViewDefinition {}
export declare class ViewCreatorDefinition extends ViewDefinition {}
export declare class ViewNamespaceDefinition extends ViewDefinition {}
export declare class ViewThemeDefinition extends ViewDefinition {}
export declare class ViewTenantDefinition extends ViewDefinition {}
export declare class ViewMarkdownExtensionDefinition extends ViewDefinition {}
export declare class ViewMarkdownTransformDefinition extends ViewDefinition {}
export declare class UniversalViewDefinition extends ViewDefinition {}
export declare class ViewIslandDefinition extends ViewDefinition {}
export declare class ViewCompanionDefinition extends ViewIslandDefinition {}
export declare class ViewIntegrationDefinition extends ViewDefinition {}
export declare class ViewStoryDefinition extends ViewDefinition {}
export declare class ViewFixtureDefinition extends ViewStoryDefinition {}
