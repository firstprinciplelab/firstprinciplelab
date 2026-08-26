export type HighlighterProfileName = 'compat' | 'enterprise' | 'production' | 'strict' | 'test';
export type RenderTarget = 'html' | 'plain' | 'tokens' | 'semantic' | 'ansi';
export type CacheStatus = 'hit' | 'miss' | 'ssr';
export type DuplicatePolicy = 'replace' | 'reject' | 'ignore';
export type WorkerFailurePolicy = 'text' | 'sync' | 'throw';

export interface LineRangeLike extends Iterable<number> {
  readonly size?: number;
  has(line: number): boolean;
  toString(): string;
}
export type LineRangeInput = string | Set<number> | LineRangeSet | LineRangeLike | null;
export type LineStateName = 'added' | 'removed' | 'warning' | 'error' | 'focused';
export interface LineStates {
  added?: LineRangeInput;
  removed?: LineRangeInput;
  warning?: LineRangeInput;
  error?: LineRangeInput;
  focused?: LineRangeInput;
  focus?: LineRangeInput;
}
export interface LineAnnotation {
  label?: string;
  title?: string;
  kind?: string;
  [key: string]: unknown;
}
export type LineAnnotations = Map<number, string | LineAnnotation> | Record<number | `${number}`, string | LineAnnotation>;

export interface Token {
  type: string;
  value: string;
  start?: number;
  end?: number;
  line?: number;
  column?: number;
  language?: string | null;
  scopes?: readonly string[] | string;
  flags?: readonly string[];
  [key: string]: unknown;
}
export interface SemanticToken {
  readonly line: number;
  readonly column: number;
  readonly start: number;
  readonly length: number;
  readonly type: string;
  readonly scopes: readonly string[];
  readonly language: string | null;
}
export interface TokenizerContext {
  language: string;
  definition: InternalLanguageDefinition;
  signal: AbortSignal | null;
  profile: Readonly<Record<string, unknown>> | null;
  limits: HighlighterLimits | null;
  state?: unknown;
}
export type Tokenizer = (source: string, context?: TokenizerContext) => Token[] | readonly Token[];

export interface HighlighterLimits {
  maxSourceBytes?: number;
  maxLines?: number;
  maxTokens?: number;
  maxOutputBytes?: number;
  maxHighlightRanges?: number;
  maxHighlightSpan?: number;
  deadlineMs?: number;
  maxNestingDepth?: number;
  [key: string]: unknown;
}
export interface HighlighterCacheOptions {
  enabled?: boolean;
  maxItems?: number;
  maxBytes?: number;
  [key: string]: unknown;
}
export interface HighlighterWorkerOptions {
  enabled?: boolean;
  thresholdBytes?: number;
  timeoutMs?: number;
  maxQueued?: number;
  noWorkerPolicy?: 'sync' | 'text' | 'throw';
  serverSize?: number;
  serverThresholdBytes?: number;
  serverMaxQueued?: number;
  serverFailurePolicy?: WorkerFailurePolicy;
  [key: string]: unknown;
}
export interface HighlighterObservabilityOptions {
  enabled?: boolean;
  prefix?: string;
  slowMs?: number;
  historyLimit?: number;
  [key: string]: unknown;
}
export interface HighlightOptions {
  profile?: HighlighterProfileName | Readonly<Record<string, unknown>>;
  profileOverrides?: Record<string, unknown>;
  positions?: boolean;
  positionOptions?: Record<string, unknown>;
  wrapLines?: boolean;
  startLine?: number;
  lineNumberMode?: 'relative' | 'absolute';
  highlightLines?: LineRangeInput;
  lineStates?: LineStates;
  lineAnnotations?: LineAnnotations | null;
  addedLines?: LineRangeInput;
  removedLines?: LineRangeInput;
  warningLines?: LineRangeInput;
  errorLines?: LineRangeInput;
  focusLines?: LineRangeInput;
  maxSourceBytes?: number;
  maxLines?: number;
  maxTokens?: number;
  maxOutputBytes?: number;
  deadlineMs?: number;
  limits?: HighlighterLimits;
  includeTokens?: boolean;
  signal?: AbortSignal;
  cache?: boolean;
  throwOnError?: boolean;
  strictTokens?: boolean;
  validateTokens?: boolean;
  preserveSource?: boolean;
  maxExpansionRatio?: number;
  worker?: WorkerHighlighter | { highlight(source: string, language?: string, options?: HighlightOptions): Promise<HighlightResult> };
  detailed?: boolean;
  detect?: LanguageDetectionOptions;
  [key: string]: unknown;
}
export interface TokenizeResult {
  readonly version: string;
  readonly tokenSchema: number;
  readonly requestedLanguage: string;
  readonly language: string;
  readonly definition: PublicLanguageDefinition | null;
  readonly source: string;
  readonly sourceBytes: number;
  readonly sourceHash: string;
  readonly tokens: readonly Token[];
  readonly durationMs: number;
  readonly fallback: boolean;
}
export interface HighlightMetadata {
  readonly wrapLines?: boolean;
  readonly startLine?: number;
  readonly highlightLines?: string | null;
  readonly lineStates?: Readonly<Record<string, string | null>>;
  readonly grammarVersion?: string | null;
  [key: string]: unknown;
}
export interface HighlightResult {
  readonly version: string;
  readonly tokenSchema: number;
  readonly html: string;
  readonly tokens?: readonly Token[];
  readonly requestedLanguage?: string;
  readonly language: string;
  readonly sourceHash: string;
  readonly sourceBytes: number;
  readonly durationMs: number;
  readonly fallback: boolean;
  readonly cache: CacheStatus;
  readonly metadata?: HighlightMetadata;
}
export interface LanguageDetectionOptions {
  filename?: string;
  extension?: string;
  mimeType?: string;
  minimumConfidence?: number;
  [key: string]: unknown;
}
export interface LanguageDetectionResult {
  readonly language: string;
  readonly confidence: number;
  readonly evidence?: readonly Readonly<Record<string, unknown>>[];
  readonly candidates?: readonly Readonly<Record<string, unknown>>[];
}
export interface PublicLanguageDefinition {
  readonly name: string;
  readonly version: string;
  readonly aliases: readonly string[];
  readonly extensions: readonly string[];
  readonly mimeTypes: readonly string[];
  readonly builtIn: boolean;
  readonly workerSafe: boolean;
  readonly incremental: boolean;
  readonly owner: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
export interface InternalLanguageDefinition extends PublicLanguageDefinition {
  readonly tokenizer: Tokenizer;
  readonly tokenizeLine?: ((line: string, state: unknown, context?: Record<string, unknown>) => Token[] | { tokens: Token[]; state?: unknown }) | null;
}
export interface LanguageRegistrationOptions {
  version?: string;
  aliases?: readonly string[];
  extensions?: readonly string[];
  mimeTypes?: readonly string[];
  builtIn?: boolean;
  workerSafe?: boolean;
  owner?: string;
  duplicate?: DuplicatePolicy;
  tokenizeLine?: InternalLanguageDefinition['tokenizeLine'];
  metadata?: Record<string, unknown>;
}

export interface ThemeScopeRule { scopes: readonly string[]; css: string; }
export interface ThemeDefinition {
  name: string;
  scheme: 'light' | 'dark';
  font?: string;
  colors: Record<string, string>;
  aliases?: readonly string[];
  tokenColors?: readonly unknown[];
  scopeStyles?: readonly ThemeScopeRule[];
  scopeColors?: readonly ThemeScopeRule[];
  scopedColors?: boolean;
  validation?: ThemeValidationReport;
  [key: string]: unknown;
}
export interface ThemeValidationIssue { readonly level: 'warning' | 'error'; readonly code: string; readonly message: string; readonly details?: unknown; }
export interface ThemeValidationReport { readonly ok: boolean; readonly bytes: number; readonly issues: readonly ThemeValidationIssue[]; readonly requiredColors: readonly string[]; }
export interface ThemeContrastCheck { readonly key?: string; readonly foreground?: string; readonly background?: string; readonly ratio?: number; readonly required?: number; readonly ok?: boolean; readonly unresolved?: boolean; [key: string]: unknown; }
export interface ThemeContrastReport { readonly ok: boolean; readonly summary: { readonly total: number; readonly resolved: number; readonly passed: number; readonly failed: number; readonly unresolved: number }; readonly checks: readonly ThemeContrastCheck[]; }

export interface CodeBlockOptions extends HighlightOptions {
  language?: string;
  lang?: string;
  theme?: string;
  file?: string;
  lineNumbers?: boolean;
  wrap?: boolean;
  picker?: boolean;
  includeFallback?: boolean;
  ssrTrusted?: boolean;
  ssrSignature?: string | ((context: { source: string; language: string; result: HighlightResult; renderOptions: HighlightOptions }) => string | Promise<string>);
}
export interface CodeBlockPlan {
  readonly language: string;
  readonly theme: string;
  readonly startLine: number;
  readonly lineNumberMode: 'relative' | 'absolute';
  readonly sourceHighlightLines: LineRangeInput;
  readonly highlightLines: LineRangeInput;
  readonly sourceLineStates: Readonly<LineStates>;
  readonly lineStates: Readonly<LineStates>;
  readonly sourceLineAnnotations: Readonly<Record<string, LineAnnotation>> | null;
  readonly lineAnnotations: Readonly<Record<string, LineAnnotation>> | null;
  readonly renderOptions: HighlightOptions;
}

export class LineRangeSet implements LineRangeLike {
  constructor(intervals?: readonly (readonly [number, number] | { start: number; end?: number })[], options?: { maxRanges?: number; maxSpan?: number });
  readonly size: number;
  readonly intervals: readonly (readonly [number, number])[];
  readonly maxRanges: number;
  readonly maxSpan: number;
  static parse(spec: string, options?: { maxRanges?: number; maxSpan?: number; strict?: boolean }): LineRangeSet | null;
  has(line: number): boolean;
  shift(offset: number): LineRangeSet;
  toJSON(): readonly { readonly start: number; readonly end: number }[];
  toString(): string;
  [Symbol.iterator](): Iterator<number>;
}

export class LanguageRegistry {
  constructor(options?: object);
  register(name: string, tokenizer: Tokenizer | Partial<InternalLanguageDefinition>, options?: LanguageRegistrationOptions): InternalLanguageDefinition;
  alias(alias: string, language: string, options?: { replace?: boolean }): this;
  unregister(name: string): boolean;
  get(name: string): InternalLanguageDefinition | null;
  has(name: string): boolean;
  resolveName(name: string): string;
  byExtension(extension: string): string | null;
  byMime(mime: string): string | null;
  list(): readonly PublicLanguageDefinition[];
  freeze(): this;
  snapshot(): object;
}
export class ThemeRegistry {
  constructor(options?: object);
  register(key: string, theme: ThemeDefinition, options?: { duplicate?: DuplicatePolicy; aliases?: readonly string[]; security?: string }): ThemeDefinition;
  alias(alias: string, key: string, options?: { replace?: boolean }): this;
  unregister(key: string): boolean;
  resolveKey(key: string, fallback?: string | null): string | null;
  get(key: string, fallback?: string): ThemeDefinition | null;
  has(key: string): boolean;
  keys(): string[];
  list(): readonly { readonly key: string; readonly name: string; readonly scheme: 'light' | 'dark' }[];
  validate(theme: ThemeDefinition, options?: object): ThemeValidationReport;
  freeze(): this;
  snapshot(): object;
}

export class HighlighterRuntime {
  constructor(options: { registry: LanguageRegistry; profile?: HighlighterProfileName | object; [key: string]: unknown });
  readonly profile: Readonly<Record<string, unknown>>;
  readonly registry: LanguageRegistry;
  readonly metrics: HighlighterMetrics;
  readonly diagnostics: HighlighterDiagnostics;
  readonly closed: boolean;
  registerLanguage(name: string, tokenizer: Tokenizer, options?: LanguageRegistrationOptions): InternalLanguageDefinition;
  tokenize(source: string, language?: string, options?: HighlightOptions): readonly Token[];
  tokenizeDetailed(source: string, language?: string, options?: HighlightOptions): TokenizeResult;
  highlight(source: string, language?: string, options?: HighlightOptions): string;
  highlightDetailed(source: string, language?: string, options?: HighlightOptions): HighlightResult;
  highlightAsync(source: string, language?: string, options?: HighlightOptions): Promise<HighlightResult>;
  render(source: string, language?: string, target?: RenderTarget, options?: HighlightOptions): string | readonly Token[] | readonly SemanticToken[];
  toHtml(source: string, language?: string, options?: HighlightOptions): string;
  toPlain(source: string, language?: string, options?: HighlightOptions): string;
  toTokens(source: string, language?: string, options?: HighlightOptions): readonly Token[];
  toSemanticTokens(source: string, language?: string, options?: HighlightOptions): readonly SemanticToken[];
  toAnsi(source: string, language?: string, options?: HighlightOptions): string;
  detect(source: string, options?: LanguageDetectionOptions): LanguageDetectionResult;
  languages(): readonly PublicLanguageDefinition[];
  use(plugin: HighlighterPlugin, options?: object): this;
  on(name: string, listener: (payload: unknown) => unknown, options?: object): () => boolean;
  incremental(language: string, source?: string, options?: HighlightOptions): IncrementalHighlighter;
  clearCache(): this;
  freeze(): this;
  health(): object;
  snapshot(): object;
  close(): void;
}
export interface HighlighterPlugin { name?: string; install?(runtime: HighlighterRuntime, options?: object): void | (() => void); close?(): void; [key: string]: unknown; }
export class IncrementalHighlighter {
  constructor(runtime: HighlighterRuntime, language: string, source?: string, options?: HighlightOptions);
  readonly runtime: HighlighterRuntime;
  language: string;
  source: string;
  version: number;
  setSource(source: string): this;
  updateLine(index: number, value: string): this;
  updateRange(startLine: number, endLine: number, replacement: string): this;
  retokenize(startLine?: number): void;
  tokens(): readonly Token[];
  highlight(options?: HighlightOptions): string;
  snapshot(): object;
}
export class HighlighterBuilder {
  constructor(options?: object);
  profile(profile: HighlighterProfileName | object, overrides?: object): this;
  cache(options: HighlighterCacheOptions): this;
  metrics(options: HighlighterObservabilityOptions): this;
  diagnostics(options: object): this;
  language(name: string, tokenizer: Tokenizer, options?: LanguageRegistrationOptions): this;
  alias(name: string, target: string): this;
  build(): HighlighterRuntime;
}
export function createHighlighterBuilder(options?: object): HighlighterBuilder;

export class HighlighterMetrics {
  constructor(options?: object);
  readonly slowMs: number;
  inc(name: string, amount?: number): this;
  observe(name: string, value: number): this;
  snapshot(): object;
  prometheus(): string;
}
export class HighlighterDiagnostics {
  constructor(options?: object);
  record(type: string, value?: object): object;
  snapshot(): object;
  clear(): void;
}

export function tokenize(source: string, language?: string, options?: HighlightOptions): readonly Token[];
export function tokenizeDetailed(source: string, language?: string, options?: HighlightOptions): TokenizeResult;
export function highlight(source: string, language?: string, options?: HighlightOptions): string;
export function highlightDetailed(source: string, language?: string, options?: HighlightOptions): HighlightResult;
export function highlightAsync(source: string, language?: string, options?: HighlightOptions): Promise<HighlightResult>;
export function renderCode(source: string, language?: string, target?: RenderTarget, options?: HighlightOptions): string | readonly Token[] | readonly SemanticToken[];
export function codeToPlain(source: string, language?: string, options?: HighlightOptions): string;
export function codeToTokens(source: string, language?: string, options?: HighlightOptions): readonly Token[];
export function codeToSemanticTokens(source: string, language?: string, options?: HighlightOptions): readonly SemanticToken[];
export function codeToAnsi(source: string, language?: string, options?: HighlightOptions): string;
export function createHighlighter(options?: object): HighlighterRuntime;
export function highlighter(options?: object): HighlighterRuntime;
export function registerLanguage(name: string, tokenizer: Tokenizer, options?: LanguageRegistrationOptions): InternalLanguageDefinition;
export function registerLanguageDefinition(name: string, tokenizer: Tokenizer, options?: LanguageRegistrationOptions): InternalLanguageDefinition;
export function unregisterLanguage(name: string): boolean;
export function listLanguages(): readonly PublicLanguageDefinition[];
export function detectLanguage(source: string, options?: LanguageDetectionOptions): LanguageDetectionResult;
export function parseHighlightLines(spec: string, options?: { maxRanges?: number; maxSpan?: number; strict?: boolean }): LineRangeSet | null;
export function highlighterSnapshot(): object;
export function highlighterHealth(): object;
export const defaultHighlighter: HighlighterRuntime;
export const languageRegistry: LanguageRegistry;
export const CODE_HIGHLIGHTER_VERSION: string;
export const CODE_HIGHLIGHTER_TOKEN_SCHEMA: number;

export const themes: Record<string, ThemeDefinition>;
export const themeKeys: readonly string[];
export const themeRegistry: ThemeRegistry;
export function resolveThemeKey(key: string, fallback?: string): string;
export function getTheme(key: string, fallback?: string): ThemeDefinition;
export function registerTheme(name: string, theme: ThemeDefinition, options?: object): ThemeDefinition;
export function unregisterTheme(name: string): boolean;
export function listThemeKeys(): readonly string[];
export function listThemes(): readonly { readonly key: string; readonly name: string; readonly scheme: 'light' | 'dark' }[];
export function validateTheme(theme: ThemeDefinition, options?: object): ThemeValidationReport;
export function freezeThemes(): ThemeRegistry;
export function themeSnapshot(): object;
export function importVsCodeTheme(input: object, options?: object): ThemeDefinition;
export function auditThemeContrast(theme: ThemeDefinition, options?: object): ThemeContrastReport;
export function contrastRatio(foreground: object | string, background: object | string): number;
export function parseCssColor(value: string): object | null;
export function applyScopeStylesCss(theme: ThemeDefinition, options?: object): string;
export function applyScopeStylesInline(root: ParentNode, theme: ThemeDefinition, options?: object): number;

export interface CodeHighlighterManagerOptions {
  app?: object;
  config?: object;
  events?: object;
  logger?: object;
  runtime?: HighlighterRuntime;
  root?: string;
  [key: string]: unknown;
}
export class CodeHighlighterManager {
  constructor(options?: CodeHighlighterManagerOptions);
  readonly config: Readonly<Record<string, any>>;
  readonly runtime: HighlighterRuntime;
  readonly studio: CodeHighlighterStudioManager;
  readonly closed: boolean;
  highlight(source: string, language?: string, options?: HighlightOptions & { detailed?: false }): string;
  highlight(source: string, language: string | undefined, options: HighlightOptions & { detailed: true }): HighlightResult;
  highlightDetailed(source: string, language?: string, options?: HighlightOptions): HighlightResult;
  highlightAsync(source: string, language?: string, options?: HighlightOptions): Promise<HighlightResult>;
  tokenize(source: string, language?: string, options?: HighlightOptions): readonly Token[];
  tokenizeDetailed(source: string, language?: string, options?: HighlightOptions): TokenizeResult;
  render(source: string, language?: string, target?: RenderTarget, options?: HighlightOptions): string | readonly Token[] | readonly SemanticToken[];
  toHtml(source: string, language?: string, options?: HighlightOptions): string;
  toPlain(source: string, language?: string, options?: HighlightOptions): string;
  toTokens(source: string, language?: string, options?: HighlightOptions): readonly Token[];
  toSemanticTokens(source: string, language?: string, options?: HighlightOptions): readonly SemanticToken[];
  toAnsi(source: string, language?: string, options?: HighlightOptions): string;
  detect(source: string, options?: LanguageDetectionOptions): LanguageDetectionResult;
  codeBlockPlan(options?: CodeBlockOptions): CodeBlockPlan;
  highlightCodeBlock(source: string, options?: CodeBlockOptions): HighlightResult;
  renderCodeBlock(source: string, options?: CodeBlockOptions): string;
  renderCodeBlockAsync(source: string, options?: CodeBlockOptions): Promise<string>;
  composeCodeBlock(source: string, options: CodeBlockOptions, result: HighlightResult, plan?: CodeBlockPlan, signature?: string): string;
  composeCodeBlockAsync(source: string, options: CodeBlockOptions, result: HighlightResult, plan?: CodeBlockPlan): Promise<string>;
  registerLanguage(name: string, tokenizer: Tokenizer, options?: LanguageRegistrationOptions): InternalLanguageDefinition;
  registerTheme(name: string, theme: ThemeDefinition, options?: object): ThemeDefinition;
  importTheme(name: string, input: object, options?: object): ThemeDefinition;
  validateTheme(theme: ThemeDefinition, options?: object): ThemeValidationReport;
  auditTheme(theme: string | ThemeDefinition, options?: object): ThemeContrastReport;
  theme(name: string): ThemeDefinition;
  languages(): readonly PublicLanguageDefinition[];
  themes(): readonly { readonly key: string; readonly name: string; readonly scheme: 'light' | 'dark' }[];
  clearCache(): this;
  freeze(): this;
  doctor(options?: object): Promise<object>;
  benchmark(options?: object): { readonly iterations: number; readonly language: string; readonly sourceBytes: number; readonly durationMs: number; readonly operationsPerSecond: number; readonly averageMs: number };
  health(): object;
  snapshot(): object;
  metrics(): object;
  prometheus(): string;
  close(): void;
}

export class CodeHighlighterWorkerError extends Error { code: string; status: number; details: unknown; }
export class CodeHighlighterWorkerPool {
  constructor(options?: { size?: number; maxQueued?: number; timeoutMs?: number; maxSourceBytes?: number; workerUrl?: URL; config?: object });
  readonly size: number;
  readonly closed: boolean;
  highlight(source: string, options?: CodeBlockOptions & { signal?: AbortSignal; timeoutMs?: number }): Promise<HighlightResult>;
  snapshot(): object;
  close(): Promise<void>;
}
export class CodeHighlighterServerRenderer {
  constructor(options: { manager: CodeHighlighterManager; chunkBytes?: number; workerThresholdBytes?: number; thresholdBytes?: number; workers?: boolean; workerFailurePolicy?: WorkerFailurePolicy; workerCount?: number; maxQueued?: number; timeoutMs?: number; pool?: CodeHighlighterWorkerPool });
  readonly manager: CodeHighlighterManager;
  readonly closed: boolean;
  render(source: string, options?: CodeBlockOptions): string;
  renderAsync(source: string, options?: CodeBlockOptions & { worker?: boolean; workerThresholdBytes?: number; workerFailurePolicy?: WorkerFailurePolicy }): Promise<string>;
  stream(source: string, options?: CodeBlockOptions): AsyncGenerator<string, void, unknown>;
  snapshot(): object;
  close(): Promise<void>;
}

export class CodeHighlighterStudioManager {
  constructor(options?: object);
  validateGrammar(language: string, options?: object): object;
  validateTheme(theme: string | ThemeDefinition, options?: object): object;
  inspect(source: string, language?: string, options?: HighlightOptions): object;
  snapshot(): object;
}

export class WorkerHighlighter {
  constructor(options?: object);
  highlight(source: string, language?: string, options?: HighlightOptions): Promise<HighlightResult>;
  snapshot(): object;
  close(): void;
}
export function sharedWorkerHighlighter(options?: object): WorkerHighlighter;

export class DocsCode extends HTMLElement {
  static readonly observedAttributes: string[];
  source: string;
  language: string;
  theme: string;
  readonly options: object;
  lineAnnotations: LineAnnotations | null;
  setSource(value: string, options?: object): this;
  setLineAnnotations(value: LineAnnotations | null): this;
  updateSource(updater: string | ((source: string) => string)): this;
  configure(options?: object): this;
  invalidate(kind?: 'all' | 'source' | 'theme' | 'chrome' | string): this;
  refresh(options?: object): Promise<unknown>;
  render(options?: object): Promise<unknown>;
  reconcile(options?: object): Promise<unknown>;
  whenRendered(): Promise<unknown>;
  copy(): Promise<boolean>;
  copySelectedLines(): Promise<boolean>;
  focusLine(line: number, options?: object): boolean;
  scrollToLine(line: number, options?: object): boolean;
  selectLines(spec: string): this;
  snapshot(): object;
}
export class DocsCodeGroup extends HTMLElement {
  readonly items: DocsCode[];
  select(index: number, options?: object): boolean;
  refresh(): void;
}
export class DocsCodeStudio extends HTMLElement { update(): void; }

export class DocsCodeCoordinator {
  constructor(options?: object);
  schedule(root?: ParentNode, options?: object): Promise<object>;
  reconcile(root?: ParentNode, options?: object): Promise<object>;
  snapshot(): object;
  close(): void;
}
export function installDocsCodeLifecycle(options?: object): DocsCodeCoordinator;

export interface SsrMetadata { readonly version: string; readonly tokenSchema: number; readonly sourceHash: string; readonly sourceBytes: number; readonly optionsHash: string; readonly language: string; readonly grammarVersion: string | null; readonly trusted: boolean; readonly signature: string | null; }
export function createSsrMetadata(source: string, language: string, options?: object, result?: HighlightResult | null): SsrMetadata;
export function ssrMetadataAttributes(metadata: SsrMetadata): Record<string, string>;
export function verifySsrHighlight(codeElement: Element, source: string, language: string, options?: object, policy?: string): { ok: boolean; reason?: string; metadata?: SsrMetadata };
export function assertSsrHighlight(codeElement: Element, source: string, language: string, options?: object, policy?: string): true;

declare global {
  interface HTMLElementTagNameMap {
    'docs-code': DocsCode;
    'docs-code-group': DocsCodeGroup;
    'docs-code-studio': DocsCodeStudio;
  }
  interface Window {
    RawNodeDocsCode?: {
      refresh(root?: ParentNode, options?: object): Promise<object>;
      reconcile(root?: ParentNode, options?: object): Promise<object>;
      snapshot(): object;
      close?(): void;
      messages?: Record<string, Record<string, string>>;
    };
  }
}
