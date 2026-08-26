export type CssDictionary = Readonly<Record<string, unknown>>;
export type CssRevision = Readonly<{ sequence: number; hash: string; createdAt?: string; application?: string | null; tenant?: string | null; buildId?: string | null }>;

export interface CompiledCss {
  id: string;
  scopeId: string | null;
  scopeAttribute: string | null;
  selector: string | null;
  cssText: string;
  bytes: number;
  hash: string;
  durationMs: number;
  critical?: boolean;
  owner?: string | null;
  dependencies?: readonly string[];
  capabilities?: readonly string[];
  media?: string | null;
  layer?: string | null;
  route?: string | null;
  component?: string | null;
  tenant?: string | null;
  theme?: string | null;
  href?: string | null;
  integrity?: string | null;
  styleRevision?: CssRevision | null;
}

export interface AtomicResult { className: string; classes: readonly string[]; cssText: string; created: readonly unknown[]; }
export interface RecipeResult { recipe: string; className: string; classes: Readonly<Record<string, string>>; variants: CssDictionary; cssText: string; created: readonly unknown[]; }
export interface CssCoverageSummary { rules: number; used: number; unused: number; unknown: number; bytes: number; usedBytes: number; unusedBytes: number; unknownBytes: number; usedPercent: number; usedBytePercent: number; }
export interface CssBuildBundle { id: string; critical: boolean; media: string | null; sourceSheets: readonly string[]; cssText: string; hash: string; bytes: number; }
export interface CssBuildPlan { version: number; roots: readonly string[]; sheets: number; bundles: readonly CssBuildBundle[]; originalBytes: number; bytes: number; savedBytes: number; savedPercent: number; }

export interface StyleIRNodeValue {
  id: string;
  kind: string;
  sheetId: string;
  parentId?: string | null;
  selector?: string | null;
  property?: string | null;
  value?: string | null;
  dependencies?: readonly string[];
  metadata?: CssDictionary;
}

export interface StylePatchOperation { type: string; sheetId?: string; [key: string]: unknown; }
export interface StylePatchEnvelopeValue {
  schemaVersion: number;
  protocol: string;
  id: string;
  idempotencyKey: string;
  application: string;
  tenant: string | null;
  theme: string | null;
  baseRevision: CssRevision | null;
  targetRevision: CssRevision | null;
  operations: readonly StylePatchOperation[];
  signature?: string | null;
  keyId?: string | null;
  createdAt: number;
  expiresAt?: number | null;
}

export class CssCompiler { constructor(options?: CssDictionary); compile(source: string, options?: CssDictionary): CompiledCss; }
export class AtomicCssCompiler { constructor(options?: CssDictionary); compile(style: Record<string, unknown>, options?: CssDictionary): AtomicResult; cssText(): string; snapshot(): unknown; freeze(): this; }
export class RecipeRegistry { constructor(options?: CssDictionary); define(name: string, definition: Record<string, unknown>): this; resolve(name: string, props?: Record<string, unknown>, options?: CssDictionary): RecipeResult; snapshot(): unknown; freeze(): this; }
export class TokenRegistry { define(name: string, value: unknown, options?: CssDictionary): this; defineMany(values: Record<string, unknown>): this; set(name: string, value: unknown): this; get(name: string, fallback?: unknown): unknown; ref(name: string, fallback?: string | null): string; variable(name: string): string; toCss(selector?: string, values?: Record<string, unknown> | null): string; snapshot(): unknown; }
export class ThemeRegistry { define(name: string, values?: Record<string, unknown>, options?: CssDictionary): this; get(name: string): unknown; resolve(name: string): Record<string, unknown>; toCss(name: string): string; allCss(): string; snapshot(): unknown; }
export class CssDependencyGraph { register(id: string, type?: string, metadata?: CssDictionary): unknown; link(from: string, to: string, metadata?: CssDictionary): this; dependencies(id: string, options?: CssDictionary): readonly unknown[]; dependents(id: string, options?: CssDictionary): readonly unknown[]; closure(roots: string[], options?: CssDictionary): readonly unknown[]; snapshot(): unknown; }
export class CssCollector { add(input: string | CompiledCss, options?: CssDictionary): unknown; css(options?: CssDictionary): string; render(options?: CssDictionary): string; snapshot(): unknown; clear(): this; }
export class CssCoverageReport { constructor(options?: CssDictionary); ingest(sample: Record<string, unknown>): unknown; snapshot(): { summary: CssCoverageSummary }; clear(): this; }
export class CssProfileReport { constructor(options?: CssDictionary); ingest(sample: Record<string, unknown>): unknown; snapshot(): unknown; clear(): this; }
export class DesignSystemSchemaValidator { validate(document: Record<string, unknown>): unknown; }
export class DesignSystemAuthoringManager { document(): unknown; validate(document: Record<string, unknown>): unknown; preview(document: Record<string, unknown>): unknown; diff(document: Record<string, unknown>): unknown; export(document: Record<string, unknown>, options?: CssDictionary): string; write(document: Record<string, unknown>, options?: CssDictionary): Promise<unknown>; }
export class CssBuildOptimizer { build(options?: CssDictionary): CssBuildPlan; optimizeSheet(entry: CompiledCss, options?: CssDictionary): unknown; }
export class CssProductionBuilder { plan(options?: CssDictionary): CssBuildPlan; write(options?: CssDictionary): Promise<unknown>; }
export class CssPrewarmManager { discover(paths?: string[]): Promise<string[]>; run(options?: CssDictionary): Promise<unknown>; }
export class CssManifestManager { build(context?: CssDictionary): unknown; write(manifest?: unknown): Promise<unknown>; verify(options?: CssDictionary): Promise<unknown>; diff(): Promise<unknown>; }

export class StyleIRNode { constructor(input?: CssDictionary); id: string; kind: string; sheetId: string; toJSON(): StyleIRNodeValue; }
export class StyleIR { static fromSource(source: string, options?: CssDictionary): StyleIR; sheetId: string; owner: string | null; cssText: string; revision: CssRevision; get(id: string): StyleIRNode | null; all(kind?: string | null): readonly StyleIRNode[]; descendants(id: string, options?: CssDictionary): readonly StyleIRNode[]; dependents(reference: string): readonly StyleIRNode[]; digest(): string; snapshot(): unknown; }
export class StyleIRRegistry { constructor(options?: CssDictionary); register(input: StyleIR | CssDictionary, options?: CssDictionary): unknown; remove(sheetId: string): boolean; get(sheetId: string): StyleIR | null; node(id: string): StyleIRNode | null; all(): readonly StyleIR[]; byOwner(owner: string): readonly StyleIR[]; dependingOn(reference: string): readonly StyleIRNode[]; revision(): string; snapshot(): unknown; clear(): void; }
export class StyleDiffEngine { diff(previous: StyleIR | null, next: StyleIR | null, options?: CssDictionary): unknown; }
export class StylePatchCompiler { compile(diff: unknown, context?: CssDictionary): { strategy: string; operations: readonly StylePatchOperation[]; baseRevision: CssRevision | null; targetRevision: CssRevision | null }; }
export class StyleIntelligenceManager { constructor(options?: CssDictionary); compile(id: string, source: string, options?: CssDictionary): unknown; registerCompiled(compiled: CompiledCss, options?: CssDictionary): unknown; document(id: string): StyleIR | null; remove(id: string, options?: CssDictionary): unknown; query(input?: CssDictionary): unknown; explain(id: string): unknown; trace(id: string, options?: CssDictionary): unknown; invalidate(input?: CssDictionary): unknown; planAdaptive(context: CssDictionary, rules: readonly unknown[]): unknown; snapshot(): unknown; clear(): void; }

export class StylePatchEnvelope { constructor(input?: CssDictionary, options?: CssDictionary); id: string; idempotencyKey: string; baseRevision: CssRevision | null; targetRevision: CssRevision | null; operations: readonly StylePatchOperation[]; toJSON(): StylePatchEnvelopeValue; }
export class StylePatchSigner { constructor(options?: CssDictionary); sign(envelope: StylePatchEnvelope): StylePatchEnvelope; verify(envelope: StylePatchEnvelope | StylePatchEnvelopeValue): boolean; }
export class StylePatchValidator { constructor(options?: CssDictionary); validate(envelope: StylePatchEnvelope | StylePatchEnvelopeValue, context?: CssDictionary): unknown; }
export class StylePatchJournal { constructor(options?: CssDictionary); record(id: string, state: string, metadata?: CssDictionary): unknown; get(id: string): unknown; has(id: string): boolean; list(options?: CssDictionary): readonly unknown[]; snapshot(): unknown; clear(): void; }
export class StylePatchProtocol { constructor(options?: CssDictionary); create(input?: CssDictionary, options?: CssDictionary): StylePatchEnvelope; encode(input: StylePatchEnvelope | CssDictionary): string; decode(input: string | Uint8Array, context?: CssDictionary): StylePatchEnvelope; inspect(input: unknown, context?: CssDictionary): unknown; }
export class StylePatchReconciler { constructor(options?: CssDictionary); apply(target: unknown, envelope: unknown, context?: CssDictionary): unknown; }

export class DesignOpsManager { constructor(options?: CssDictionary); branch(name: string, options?: CssDictionary): unknown; commit(document: CssDictionary, options?: CssDictionary): Promise<unknown>; diff(left: string, right: string): unknown; createRelease(versionId: string, options?: CssDictionary): Promise<unknown>; approveRelease(id: string, options?: CssDictionary): unknown; canaryRelease(id: string, tenants: readonly string[], options?: CssDictionary): Promise<unknown>; promoteRelease(id: string, options?: CssDictionary): Promise<unknown>; rollbackRelease(id: string, options?: CssDictionary): Promise<unknown>; snapshot(): unknown; }
export class CssFederationManager { constructor(options?: CssDictionary); register(manifest: CssDictionary, options?: CssDictionary): unknown; negotiate(host: string | CssDictionary, application: string | CssDictionary, context?: CssDictionary): unknown; inspect(options?: CssDictionary): unknown; snapshot(): unknown; }
export class CssDeliveryCoordinator { constructor(options?: CssDictionary); plan(context?: CssDictionary): unknown; deliver(response: unknown, context?: CssDictionary): Promise<unknown>; observeNavigation(from: string, to: string, weight?: number): unknown; snapshot(): unknown; }
export class VisualContinuityManager { constructor(options?: CssDictionary); define(input: CssDictionary): unknown; transition(input: CssDictionary): Promise<unknown>; transition(from: string, to: string, context?: CssDictionary): Promise<unknown>; run(from: string, to: string, context?: CssDictionary): Promise<unknown>; snapshot(): unknown; }
export class AdaptiveDesignManager { constructor(options?: CssDictionary); define(input: CssDictionary): unknown; resolve(id: string, input?: CssDictionary): unknown; snapshot(): unknown; }
export class VisualContractRegistry { constructor(options?: CssDictionary); register(input: CssDictionary, options?: CssDictionary): unknown; get(id: string): unknown; all(): readonly unknown[]; snapshot(): unknown; }
export class VisualContractRunner { constructor(options?: CssDictionary); run(contract: unknown, evidence: CssDictionary, context?: CssDictionary): Promise<unknown>; }
export class ResponsiveMatrix { constructor(options?: CssDictionary); build(input?: CssDictionary): unknown; }
export class AccessibilityPolicyEngine { constructor(options?: CssDictionary); evaluate(input?: CssDictionary, options?: CssDictionary): unknown; }
export class CollaborativeDesignManager { constructor(options?: CssDictionary); session(id: string): unknown; createSession(input?: CssDictionary): unknown; apply(sessionId: string, input?: CssDictionary): unknown; createReview(input?: CssDictionary): unknown; review(id: string, actor: string, decision: string, reason?: string): unknown; stateAt(sessionId: string, clock: number): unknown; close(sessionId: string): unknown; snapshot(): unknown; }
export class ContinuousCssOptimizer { constructor(options?: CssDictionary); ingest(sample: CssDictionary): unknown; candidate(options?: CssDictionary): unknown; validate(id: string, context?: CssDictionary): Promise<unknown>; canary(id: string, options?: CssDictionary): Promise<unknown>; observe(canaryId: string, sample: CssDictionary): unknown; evaluate(canaryId: string, options?: CssDictionary): unknown; promote(canaryId: string, options?: CssDictionary): unknown; rollback(canaryId: string, options?: CssDictionary): Promise<unknown>; snapshot(): unknown; }

export class ViewNativeCssIntegration { constructor(options?: CssDictionary); install(): unknown; }
export function installViewNativeCssIntegration(view: unknown, css: CssManager, options?: CssDictionary): unknown;

export class CssManager {
  compiler: CssCompiler;
  atomic: AtomicCssCompiler;
  recipes: RecipeRegistry;
  tokens: TokenRegistry;
  themes: ThemeRegistry;
  graph: CssDependencyGraph;
  ssr: CssCollector;
  manifests: CssManifestManager;
  coverage: CssCoverageReport;
  profiles: CssProfileReport;
  designSystem: DesignSystemAuthoringManager;
  optimizer: CssBuildOptimizer;
  builder: CssProductionBuilder;
  prewarm: CssPrewarmManager;
  intelligence: StyleIntelligenceManager;
  patchProtocol: StylePatchProtocol;
  patchJournal: StylePatchJournal;
  patchReconciler: StylePatchReconciler;
  designOps: DesignOpsManager;
  federation: CssFederationManager;
  delivery: CssDeliveryCoordinator;
  continuity: VisualContinuityManager;
  adaptive: AdaptiveDesignManager;
  visualContractRegistry: VisualContractRegistry;
  visualContracts: VisualContractRunner;
  visualMatrix: ResponsiveMatrix;
  accessibility: AccessibilityPolicyEngine;
  collaboration: CollaborativeDesignManager;
  continuousOptimizer: ContinuousCssOptimizer;
  metrics: unknown;
  studio: unknown;
  intelligenceStudio: unknown;

  style(id: string, source: string, options?: CssDictionary): CompiledCss;
  styleAsync(id: string, source: string, options?: CssDictionary): Promise<CompiledCss>;
  global(id: string, source: string, options?: CssDictionary): CompiledCss;
  sheet(id: string): CompiledCss | null;
  sheets(): CompiledCss[];
  removeStyle(id: string): boolean;
  token(name: string, value?: unknown, options?: CssDictionary): unknown;
  theme(name: string, values?: Record<string, unknown> | null, options?: CssDictionary): unknown;
  defineRecipe(name: string, definition: Record<string, unknown>): this;
  recipe(name: string, props?: Record<string, unknown>, options?: CssDictionary): RecipeResult;
  atomicStyle(style: Record<string, unknown>, options?: CssDictionary): AtomicResult;
  tokenCss(selector?: string): string;
  themeCss(name?: string | null): string;
  analyzeSheet(id: string): unknown;
  criticalFor(roots: string | string[], options?: CssDictionary): unknown;
  flushCritical(writer: unknown, roots: string | string[], options?: CssDictionary): Promise<unknown>;
  styleChange(id: string): unknown;
  createStylePatch(id: string, options?: CssDictionary): StylePatchEnvelope;
  publishStylePatch(id: string, options?: CssDictionary): Promise<unknown>;
  inspectStylePatch(input: unknown, context?: CssDictionary): unknown;
  reconcileStylePatch(target: unknown, input: unknown, context?: CssDictionary): unknown;
  ingestCoverage(sample: Record<string, unknown>): unknown;
  ingestProfile(snapshot: Record<string, unknown>): unknown;
  ingestOptimizationTelemetry(sample: Record<string, unknown>): unknown;
  deliveryPlan(context?: CssDictionary): unknown;
  registerVisualContract(contract: CssDictionary, options?: CssDictionary): unknown;
  runVisualContract(id: string | unknown, evidence: CssDictionary, context?: CssDictionary): unknown;
  visualMatrixPlan(input?: CssDictionary): unknown;
  build(options?: CssDictionary): CssBuildPlan;
  writeBuild(options?: CssDictionary): Promise<unknown>;
  prewarmBuild(options?: CssDictionary): Promise<unknown>;
  publishTheme(name: string, values: Record<string, unknown>, options?: CssDictionary): Promise<unknown>;
  manifest(): unknown;
  doctor(): unknown;
  start(): Promise<this>;
  close(): Promise<void>;
}

export class CssServiceProvider { constructor(app: unknown); register(): void; boot(): Promise<void>; teardown(): Promise<void>; }

// Browser runtime.
export class BrowserStyleIR { constructor(options?: CssDictionary); capture(options?: CssDictionary): unknown; query(input?: CssDictionary): unknown; }
export class StylePatchClient { constructor(options?: CssDictionary); start(runtime?: unknown): this; receive(envelope: StylePatchEnvelopeValue): Promise<boolean>; drain(): Promise<void>; stop(): this; snapshot(): unknown; }
export class BrowserAdaptiveContext { constructor(options?: CssDictionary); start(options?: CssDictionary): this; stop(): void; snapshot(): unknown; }
export class AdaptiveStateRuntime { constructor(initial?: CssDictionary); get(path?: string | null): unknown; set(patch?: CssDictionary): this; subscribe(listener: (state: unknown, version: number) => void): () => void; snapshot(): unknown; }
export class VisualTransitionRuntime { constructor(options?: CssDictionary); run(options?: CssDictionary): Promise<unknown>; }
export class DesignCollaborationClient { constructor(options?: CssDictionary); start(runtime?: unknown): this; operation(type: string, path: string, value: unknown, metadata?: CssDictionary): unknown; subscribe(listener: (operation: unknown) => void): () => void; stop(): void; snapshot(): unknown; }
export class VisualContractRuntime { constructor(options?: CssDictionary); capture(contract: CssDictionary, options?: CssDictionary): Promise<unknown>; submit(report: unknown, options?: CssDictionary): Promise<unknown>; }
export class DifferentialCssClient { constructor(options?: CssDictionary); apply(plan: CssDictionary, options?: CssDictionary): Promise<unknown>; prefetch(plan: CssDictionary): Promise<unknown>; snapshot(): unknown; }
