import type { WritableLike, TerminalSession, TerminalSessionOptions, TerminalDisposalResult } from './terminal.js';
import type { ProgressBar, Spinner, Table, Box, Dashboard } from './components.js';
import type { ColorsPlugin, HookBus, PluginHandle, PluginManager } from './plugins.js';
import type { ThemeDefinition, ThemeOptions, ThemeRecord, ThemeListEntry, ThemeValidation, ThemeRegistry } from './themes.js';

export * from './terminal.js';
export * from './components.js';
export * from './plugins.js';
export * from './themes.js';
export * from './testing.js';
export * from './renderers.js';

export type ColorLevel = 0 | 1 | 2 | 3;
export type ColorsProfile = 'compat' | 'safe' | 'strict';
export type RenderTarget = 'ansi' | 'plain' | 'html' | 'tokens';

export interface RGBColor { space?: 'rgb'; r: number; g: number; b: number; a?: number }
export interface HSLColor { space?: 'hsl'; h: number; s: number; l: number; a?: number }
export interface OKLabColor { space?: 'oklab'; L: number; a: number; b: number; alpha?: number }
export interface OKLCHColor { space?: 'oklch'; L: number; C: number; h?: number; H?: number; alpha?: number }
export type ColorTuple = [number, number, number] | [number, number, number, number];
export type ColorInput = string | ColorTuple | RGBColor | HSLColor | OKLabColor | OKLCHColor;

export interface StyleApplyOptions {
  forceLevel?: ColorLevel;
  sanitize?: boolean;
  stream?: WritableLike;
}

export interface CompiledStyle {
  readonly level: ColorLevel;
  readonly open: string;
  readonly close: string;
  readonly pipeline: readonly unknown[];
  apply(value: unknown, options?: { sanitize?: boolean }): string;
}

export interface FormatFunction {
  (format: string, ...args: unknown[]): string;
  with(options: { forceLevel?: ColorLevel; level?: ColorLevel; stream?: WritableLike }, format: string, ...args: unknown[]): string;
  parse(format: string, options?: Record<string, unknown>): unknown;
}

export interface StyleBuilder {
  (value?: unknown, options?: StyleApplyOptions): string;
  readonly reset: StyleBuilder;
  readonly bold: StyleBuilder;
  readonly dim: StyleBuilder;
  readonly italic: StyleBuilder;
  readonly underline: StyleBuilder;
  readonly blink: StyleBuilder;
  readonly inverse: StyleBuilder;
  readonly hidden: StyleBuilder;
  readonly strikethrough: StyleBuilder;
  readonly overline: StyleBuilder;
  readonly black: StyleBuilder;
  readonly red: StyleBuilder;
  readonly green: StyleBuilder;
  readonly yellow: StyleBuilder;
  readonly blue: StyleBuilder;
  readonly magenta: StyleBuilder;
  readonly cyan: StyleBuilder;
  readonly white: StyleBuilder;
  readonly gray: StyleBuilder;
  readonly grey: StyleBuilder;
  readonly bgBlack: StyleBuilder;
  readonly bgRed: StyleBuilder;
  readonly bgGreen: StyleBuilder;
  readonly bgYellow: StyleBuilder;
  readonly bgBlue: StyleBuilder;
  readonly bgMagenta: StyleBuilder;
  readonly bgCyan: StyleBuilder;
  readonly bgWhite: StyleBuilder;
  readonly bgGray: StyleBuilder;
  readonly bgGrey: StyleBuilder;
  fg(color: ColorInput): StyleBuilder;
  bg(color: ColorInput): StyleBuilder;
  rgb(r: number, g: number, b: number): StyleBuilder;
  bgRgb(r: number, g: number, b: number): StyleBuilder;
  hex(value: string): StyleBuilder;
  bgHex(value: string): StyleBuilder;
  compile(options?: { level?: ColorLevel; forceLevel?: ColorLevel; optimize?: boolean }): CompiledStyle;
  format: FormatFunction;
  readonly __rnc?: { id: number; pipeline: readonly unknown[] };
  readonly [legacyProperty: string]: any;
}

export type StyleInput = StyleBuilder | string | ColorInput | Array<StyleInput>;

export interface ColorsSecurityOptions {
  mode?: ColorsProfile;
  allowTrustedAnsi?: boolean;
  allowRelativeLinks?: boolean;
  allowedLinkProtocols?: string[];
  maxTextBytes?: number;
  maxUrlBytes?: number;
  blockBidiControls?: boolean;
}

export interface ColorsOptions {
  profile?: ColorsProfile;
  stream?: WritableLike;
  forcedLevel?: ColorLevel;
  legacy?: boolean;
  optimizePipelines?: boolean;
  cache?: {
    dynamicStyles?: number;
    parsedColors?: number;
    compiledStyles?: number;
  };
  security?: ColorsSecurityOptions;
  metrics?: { enabled?: boolean; prefix?: string; historyLimit?: number } | false;
  hooks?: { errorPolicy?: 'throw' | 'report' | 'isolate'; maxDepth?: number };
  plugins?: { duplicate?: 'reject' | 'replace' | 'reuse' };
  terminal?: TerminalSessionOptions;
  theme?: { active?: string };
  [key: string]: unknown;
}

export interface RenderOptions {
  target?: RenderTarget;
  level?: ColorLevel;
  forceLevel?: ColorLevel;
  stream?: WritableLike;
  theme?: string;
  [key: string]: unknown;
}

export interface StyledTextNode {
  type: string;
  value?: string;
  style?: StyleInput;
  role?: string;
  url?: string;
  children?: readonly StyledTextNode[];
  [key: string]: unknown;
}

export class StyledText {
  constructor(nodes?: StyledTextNode[]);
  readonly __rawnodeStyledText: true;
  readonly nodes: readonly StyledTextNode[];
  static from(...parts: unknown[]): StyledText;
  concat(...parts: unknown[]): StyledText;
  style(style: StyleInput, ...parts: unknown[]): StyledText;
  role(name: string, ...parts: unknown[]): StyledText;
  link(url: string, ...parts: unknown[]): StyledText;
  plain(): string;
  toJSON(): { type: 'StyledText'; nodes: readonly StyledTextNode[] };
  toString(): string;
}

export function isStyledText(value: unknown): value is StyledText;
export function fragment(...parts: unknown[]): StyledText;

export class TrustedAnsi {
  constructor(value: unknown, metadata?: Record<string, unknown> | null);
  readonly value: string;
  readonly metadata: Readonly<Record<string, unknown>> | null;
  toString(): string;
}

export interface SequenceInspection {
  input: string;
  stripped: string;
  sequences: unknown[];
  dangerous: boolean;
  [key: string]: unknown;
}

export function scanTerminalSequences(value: unknown, options?: Record<string, unknown>): SequenceInspection;

export class TerminalSecurityPolicy {
  constructor(options?: ColorsSecurityOptions, metrics?: unknown);
  clone(overrides?: ColorsSecurityOptions): TerminalSecurityPolicy;
  trustedAnsi(value: unknown, metadata?: Record<string, unknown> | null): TrustedAnsi;
  trusted(value: unknown, metadata?: Record<string, unknown> | null): TrustedAnsi;
  isTrustedAnsi(value: unknown): value is TrustedAnsi;
  strip(value: unknown): string;
  stripEscapes(value: unknown, options?: Record<string, unknown>): string;
  sanitize(value: unknown, options?: Record<string, unknown>): string;
  sanitizeText(value: unknown, options?: Record<string, unknown>): string;
  sanitizeUrl(value: unknown, options?: Record<string, unknown>): string | null;
  hyperlink(text: unknown, url: unknown, enabled?: boolean, options?: Record<string, unknown>): string;
  inspect(value: unknown): SequenceInspection;
  explain(value: unknown): SequenceInspection;
  report(value: unknown): SequenceInspection;
}

export interface RuntimeDisposalError {
  where: string;
  name: string;
  code: string | null;
  message: string;
}

export interface RuntimeDisposalResult {
  readonly closed: true;
  readonly errors: readonly RuntimeDisposalError[];
}

export interface FrameworkCommand {
  readonly signature: string;
  readonly description: string;
  readonly namespace: string;
  handle(input?: Record<string, unknown>): Promise<unknown>;
}

export interface RawNodeColors extends StyleBuilder {
  strip(value: unknown): string;
  sanitize(value: unknown, options?: Record<string, unknown>): string;
  visibleLength(value: unknown, options?: Record<string, unknown>): number;
  lineWidth(value: unknown, options?: Record<string, unknown>): number;
  maxLineWidth(value: unknown, options?: Record<string, unknown>): number;
  textHeight(value: unknown): number;
  sliceVisible(value: unknown, start: number, end?: number, options?: Record<string, unknown>): string;
  sliceAnsi(value: unknown, start: number, end?: number, options?: Record<string, unknown>): string;
  truncate(value: unknown, columns: number, options?: Record<string, unknown>): string;
  padEndVisible(value: unknown, columns: number, fill?: string, options?: Record<string, unknown>): string;
  padStartVisible(value: unknown, columns: number, fill?: string, options?: Record<string, unknown>): string;
  wrap(value: unknown, columns: number, options?: Record<string, unknown>): string;
  segmentGraphemes(value: unknown, options?: Record<string, unknown>): string[];
  link(text: unknown, url: string, options?: { when?: 'tty' | 'always' | 'never'; stream?: WritableLike }): string;
  format: FormatFunction;
  tag(strings: TemplateStringsArray, ...values: unknown[]): string;
  gradient(stops: ColorInput[], options?: Record<string, unknown>): { at(t: number): RGBColor; apply(value: string): string };
  theme(definitions: Record<string, StyleBuilder>): Readonly<Record<string, StyleBuilder>>;
  parse(value: ColorInput, options?: { strict?: boolean }): RGBColor | HSLColor | OKLabColor | OKLCHColor;
  to(space: string, color: ColorInput): unknown;
  mix(a: ColorInput, b: ColorInput, t: number): RGBColor;
  contrast(a: ColorInput, b: ColorInput): number;
  chooseOn(background: ColorInput, options?: Record<string, unknown>): RGBColor;
  use(plugin: ColorsPlugin | ((context: unknown) => unknown), options?: Record<string, unknown>): PluginHandle;
  useAsync(plugin: ColorsPlugin | ((context: unknown) => unknown), options?: Record<string, unknown>): Promise<PluginHandle>;
  hooks: HookBus & ((definition: Record<string, (...args: any[]) => unknown>, options?: Record<string, unknown>) => () => void);
  stats(): Record<string, unknown>;
  metrics(): Record<string, unknown>;
  resetMetrics(): void;
  prometheus(options?: Record<string, unknown>): string;
  health(): Record<string, unknown>;
  doctor(): Record<string, unknown>;
  capabilities(stream?: WritableLike): Record<string, unknown>;
  explain(value: unknown): Record<string, unknown>;
  create(options?: ColorsOptions): RawNodeColors;
  for(stream: WritableLike, options?: ColorsOptions): RawNodeColors;
  withLevel(level: ColorLevel, options?: ColorsOptions): RawNodeColors;
  configure(options?: ColorsOptions): RawNodeColors;
  readonly profile: ColorsProfile;
  fragment(...values: unknown[]): StyledText;
  text(value: unknown): StyledText;
  trustedAnsi(value: unknown, metadata?: Record<string, unknown>): TrustedAnsi;
  render(value: unknown, options?: RenderOptions): string | unknown[];
  plain(value: unknown, options?: Omit<RenderOptions, 'target'>): string;
  html(value: unknown, options?: Omit<RenderOptions, 'target'>): string;
  tokens(value: unknown, options?: Omit<RenderOptions, 'target'>): unknown[];
  compileStyle(style: StyleInput, options?: { level?: ColorLevel; forceLevel?: ColorLevel; optimize?: boolean }): CompiledStyle;
  compose(...styles: StyleInput[]): StyleBuilder;
  alias(name: string, style: StyleInput): RawNodeColors;
  when(condition: unknown, style: StyleInput): StyleBuilder;
  unless(condition: unknown, style: StyleInput): StyleBuilder;
  role(name: string): StyleBuilder;
  defineTheme(name: string, definitions: ThemeDefinition, options?: ThemeOptions): ThemeRecord;
  extendTheme(name: string, parent: string, definitions: ThemeDefinition, options?: ThemeOptions): ThemeRecord;
  useTheme(name: string): RawNodeColors;
  themesList(): ThemeListEntry[];
  validateTheme(name: string): ThemeValidation;
  terminal(options?: TerminalSessionOptions): TerminalSession;
  terminal(stream: WritableLike, options?: TerminalSessionOptions): TerminalSession;
  progress(options?: Record<string, unknown>): ProgressBar;
  createSpinner(options?: Record<string, unknown>): Spinner;
  table(rows: unknown[], options?: Record<string, unknown>): Table;
  box(value: unknown, options?: Record<string, unknown>): Box;
  createDashboard(options?: Record<string, unknown>): Dashboard;
  registerRenderer(name: string, renderer: unknown): () => void;
  readonly dataSources: DataSourceRegistry;
  dispose(): Promise<RuntimeDisposalResult>;
  snapshot(): Record<string, unknown>;
  readonly runtime: ColorsRuntime;
  readonly StyledText: typeof StyledText;
  readonly legacy: Record<string, unknown>;
  readonly compatibility: {
    capture(): unknown[];
    compare(baseline: unknown[]): Record<string, unknown>;
  };
}

export class ColorsConfiguration {
  constructor(options?: ColorsOptions);
  readonly value: Readonly<ColorsOptions>;
  get(path?: string, fallback?: unknown): any;
  with(overrides?: ColorsOptions): ColorsConfiguration;
  toJSON(): Record<string, unknown>;
}

export const COLORS_DEFAULTS: Readonly<ColorsOptions>;

export class ColorsRuntime {
  constructor(options?: ColorsOptions | ColorsConfiguration);
  readonly config: ColorsConfiguration;
  readonly metrics: ColorsMetrics;
  readonly hooks: HookBus;
  readonly security: TerminalSecurityPolicy;
  readonly capability: ColorCapability;
  readonly dataSources: DataSourceRegistry;
  readonly themes: ThemeRegistry;
  readonly plugins: PluginManager;
  readonly compatibility: CompatibilityRegistry;
  readonly healthMonitor: ColorsHealth;
  readonly formatter: Formatter;
  readonly renderers: Map<string, { render(value: unknown, options?: RenderOptions): unknown }>;
  readonly aliases: Map<string, StyleBuilder>;
  readonly root: RawNodeColors;
  readonly disposed: boolean;
  bindRoot(root: RawNodeColors, styleEnvironment?: unknown): this;
  assertActive(): void;
  registerRenderer(name: string, renderer: { render(value: unknown, options?: RenderOptions): unknown }): () => boolean;
  render(value: unknown, options?: RenderOptions): string | unknown[];
  fragment(...values: unknown[]): StyledText;
  text(value: unknown): StyledText;
  isStyledText(value: unknown): value is StyledText;
  resolveStyle(style: StyleInput): StyleBuilder;
  hasStyleToken(value: unknown): boolean;
  role(name: string): StyleBuilder;
  builderFromPipeline(pipeline?: readonly unknown[]): StyleBuilder;
  compose(...styles: StyleInput[]): StyleBuilder;
  compileStyle(style: StyleInput, options?: Record<string, unknown>): CompiledStyle;
  alias(name: string, style: StyleInput): RawNodeColors;
  removeAlias(name: string, expected?: StyleBuilder): boolean;
  format(template: string, ...args: unknown[]): string;
  gradient(stops: ColorInput[], options?: Record<string, unknown>): { at(t: number): RGBColor; apply(value: string): string };
  link(text: unknown, url: string, options?: { when?: 'tty' | 'always' | 'never'; stream?: WritableLike }): string;
  terminal(options?: TerminalSessionOptions): TerminalSession;
  terminal(stream: WritableLike, options?: TerminalSessionOptions): TerminalSession;
  capabilities(stream?: WritableLike): Record<string, unknown>;
  health(): Record<string, unknown>;
  doctor(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  close(options?: { throwOnError?: boolean }): Promise<RuntimeDisposalResult>;
}

export class Formatter {
  constructor(runtime: ColorsRuntime);
  format(template: string, ...args: unknown[]): string;
  formatWith(options: Record<string, unknown>, template: string, ...args: unknown[]): string;
  parse(template: string, options?: Record<string, unknown>): unknown;
}

export class CompatibilityRegistry {
  capture(target: object): unknown[];
  compare(target: object, baseline: unknown[]): Record<string, unknown>;
}

export class ColorCapability {
  constructor(options?: Record<string, unknown>);
  detect(stream?: WritableLike): ColorLevel;
  level(stream?: WritableLike): ColorLevel;
  setLevel(level: ColorLevel): ColorLevel;
  clearLevel(): ColorLevel;
  supportsHyperlinks(stream?: WritableLike): boolean;
  supportsUnicode(stream?: WritableLike): boolean;
  snapshot(stream?: WritableLike): Record<string, unknown>;
}

export interface TerminalProfileOptions {
  stream?: WritableLike;
  detector?: ColorCapability;
  env?: Record<string, string | undefined>;
  colorLevel?: ColorLevel;
  hyperlinks?: boolean;
  unicode?: boolean;
  columns?: number;
  rows?: number;
}

export class TerminalProfile {
  constructor(options?: TerminalProfileOptions);
  constructor(stream?: WritableLike, detector?: ColorCapability);
  stream: WritableLike;
  detector: ColorCapability | null;
  isTTY: boolean;
  colorLevel: ColorLevel;
  hyperlinks: boolean;
  columns: number;
  rows: number;
  unicode: boolean;
  ci: boolean;
  term: string;
  termProgram: string;
  platform: string;
  refresh(stream?: WritableLike): this;
  snapshot(): Record<string, unknown>;
}


export interface DataSourceStreamOptions extends Record<string, unknown> {
  signal?: AbortSignal;
  intervalMs?: number;
  maxReads?: number;
  unref?: boolean;
  continueOnError?: boolean;
  onError?: (error: unknown, context: { source: DataSource; index: number; options: DataSourceStreamOptions }) => 'continue' | 'stop' | boolean | void | Promise<'continue' | 'stop' | boolean | void>;
}

export class DataSource<T = unknown> {
  read(context?: Record<string, unknown>): Promise<T>;
  stream(options?: DataSourceStreamOptions): AsyncIterable<T>;
  close(): Promise<void>;
  dispose(): Promise<void>;
}

export function dataSourceDelay(ms: number, options?: { signal?: AbortSignal; unref?: boolean }): Promise<void>;
export function throwIfDataSourceAborted(signal?: AbortSignal): void;

export class DataSourceRegistry {
  readonly _closed: boolean;
  set(name: string, source: unknown): this;
  register(name: string, source: unknown): () => boolean;
  get<T = unknown>(name: string): T | null;
  getOrFail<T = unknown>(name: string): T;
  has(name: string): boolean;
  delete(name: string): boolean;
  remove(name: string, options?: { close?: boolean; expected?: unknown }): Promise<boolean>;
  list(): string[];
  entries(): Array<[string, unknown]>;
  read<T = unknown>(name: string, context?: Record<string, unknown>): Promise<T>;
  stream<T = unknown>(name: string, options?: DataSourceStreamOptions): AsyncIterable<T>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
  dispose(): Promise<void>;
}

export interface HttpDataSourceResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Uint8Array;
  bytes: number;
  url: string;
  redirects: number;
}

export class HttpDataSource {
  constructor(options?: Record<string, unknown>);
  request(url: string | URL, options?: Record<string, unknown>): Promise<HttpDataSourceResponse>;
  json<T = unknown>(url: string | URL, options?: Record<string, unknown>): Promise<T>;
}

export class HttpJsonDataSource<T = unknown> extends DataSource<T> {
  constructor(options?: Record<string, unknown>);
  read(context?: Record<string, unknown>): Promise<T>;
}

export class ColorsMetrics {
  constructor(options?: Record<string, unknown>);
  snapshot(): Record<string, unknown>;
  reset(): void;
  prometheus(options?: Record<string, unknown>): string;
}

export class ColorsHealth {
  constructor(runtime: ColorsRuntime);
  snapshot(): Record<string, unknown>;
}

export function formatPrometheus(snapshot?: import('./observability.js').ColorsMetricsSnapshot | Record<string, unknown>, options?: Record<string, unknown>): string;

export class ColorsError extends Error { code: string; details: Readonly<Record<string, unknown>> | null; toJSON(): Record<string, unknown> }
export class InvalidColorError extends ColorsError {}
export class ColorParseError extends InvalidColorError {}
export class InvalidThemeError extends ColorsError {}
export class PluginConflictError extends ColorsError {}
export class TerminalUnavailableError extends ColorsError {}
export class SecurityRejectedError extends ColorsError {}
export class LayoutOverflowError extends ColorsError {}
export class BackpressureOverflowError extends ColorsError {}
export class ComponentDisposedError extends ColorsError {}
export class ColorsConfigurationError extends ColorsError {}
export class ColorsPluginError extends ColorsError {}
export class TerminalBackpressureError extends BackpressureOverflowError {}
export class ColorsDisposedError extends ColorsError {}

export function createColors(options?: ColorsOptions | ColorsConfiguration): RawNodeColors;
export function level(options?: { stream?: WritableLike } | WritableLike): ColorLevel;
export function detectColorLevel(options?: { stream?: WritableLike } | WritableLike): ColorLevel;
export function setColorLevel(level: ColorLevel, options?: { stream?: WritableLike } | WritableLike): ColorLevel;
export function supportsHyperlinks(stream?: WritableLike): boolean;

export function tokenizeAnsi(value: unknown, options?: Record<string, unknown>): unknown[];
export function stripAnsi(value: unknown, options?: Record<string, unknown>): string;
export function explainAnsi(value: unknown, options?: Record<string, unknown>): unknown[];
export function updateSgrState(state: Record<string, unknown>, params?: number[]): Record<string, unknown>;
export function sgrOpen(state: Record<string, unknown>): string;

export function segmentGraphemes(value: unknown, options?: Record<string, unknown>): string[];
export function widthOfGrapheme(value: string, options?: Record<string, unknown>): number;
export function visibleLength(value: unknown, options?: Record<string, unknown>): number;
export function lineWidth(value: unknown, options?: Record<string, unknown>): number;
export function maxLineWidth(value: unknown, options?: Record<string, unknown>): number;
export function textHeight(value: unknown): number;
export function sliceVisible(value: unknown, start: number, end?: number, options?: Record<string, unknown>): string;
export function truncate(value: unknown, columns: number, options?: Record<string, unknown>): string;
export function padEndVisible(value: unknown, columns: number, fill?: string, options?: Record<string, unknown>): string;
export function padStartVisible(value: unknown, columns: number, fill?: string, options?: Record<string, unknown>): string;
export function wrap(value: unknown, columns: number, options?: Record<string, unknown>): string[];


export function createColorsFrameworkCommands(
  colors: RawNodeColors,
  options?: { root?: string },
): readonly FrameworkCommand[];

export class ColorsDoctorCommand {
  constructor(app: unknown);
  signature: string;
  description: string;
  handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export class ColorsServiceProvider {
  static priority: number;
  static dependencies: string[];
  constructor(app: unknown, options?: ColorsOptions);
  register(): this;
  boot(): Promise<this>;
  teardown(): Promise<void>;
  close(): Promise<void>;
}

export interface ColorLogFormatterOptions {
  mode?: 'auto' | 'pretty' | 'plain' | 'json';
  stream?: WritableLike;
  timestamp?: boolean;
  uppercaseLevel?: boolean;
  levelRoles?: Record<string, string>;
  redact?: boolean | RegExp;
  maxDepth?: number;
  inspect?: Record<string, unknown>;
}

export class ColorLogFormatter {
  constructor(colors: RawNodeColors, options?: ColorLogFormatterOptions);
  format(entry: unknown, message?: unknown, context?: unknown): string;
}

export function createColorLogFormatter(colors: RawNodeColors, options?: ColorLogFormatterOptions): (entry: unknown, message?: unknown, context?: unknown) => string;

export const Colors: RawNodeColors;
declare const defaultColors: RawNodeColors;
export default defaultColors;
