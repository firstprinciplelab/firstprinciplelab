'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

function stringify(value) { return `${JSON.stringify(value, null, 2)}\n`; }
function inside(root, candidate) { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function array(value) { return Array.isArray(value) ? value : value == null ? [] : [value]; }

class BaseCssCommand {
  constructor(app, manager) { this.app = app; this._manager = manager; }
  get manager() { return typeof this._manager === 'function' ? this._manager() : this._manager; }
  output(value, options = {}) { if (options.return === true) return value; process.stdout.write(typeof value === 'string' ? (value.endsWith('\n') ? value : `${value}\n`) : stringify(value)); return value; }
  async jsonFile(file, maxBytes = 32 * 1024 * 1024) {
    const root = this.manager.root || process.cwd();
    const target = path.resolve(root, String(file));
    if (!inside(root, target)) throw Object.assign(new Error('CSS command file path is outside application root.'), { code: 'CSS_COMMAND_PATH_OUTSIDE_ROOT' });
    const raw = await readFile(target);
    if (raw.length > maxBytes) throw Object.assign(new RangeError('CSS command JSON file exceeds byte limit.'), { code: 'CSS_COMMAND_FILE_BYTES' });
    return JSON.parse(raw.toString('utf8'));
  }
}

// Canonical v1-v3 command surface.
export class CssDoctorCommand extends BaseCssCommand { signature = 'css:doctor {--json}'; description = 'Inspect the complete RawNode CSS control plane.'; async handle(options = {}) { return this.output(this.manager.doctor(), options); } }
export class CssManifestCommand extends BaseCssCommand { signature = 'css:manifest {--write} {--verify} {--diff}'; description = 'Build, write, verify, or diff the RawNode CSS deployment manifest.'; async handle(options = {}) { const value = options.verify ? await this.manager.manifests.verify({ required: true, compareCurrent: true }) : options.diff ? await this.manager.manifests.diff() : options.write ? await this.manager.manifests.write() : this.manager.manifest(); return this.output(value, options); } }
export class CssTokensCommand extends BaseCssCommand { signature = 'css:tokens'; description = 'List design tokens and generated CSS variables.'; async handle(options = {}) { return this.output(this.manager.tokens.snapshot(), options); } }
export class CssThemesCommand extends BaseCssCommand { signature = 'css:themes'; description = 'List themes and inheritance metadata.'; async handle(options = {}) { return this.output(this.manager.themes.snapshot(), options); } }
export class CssRecipesCommand extends BaseCssCommand { signature = 'css:recipes'; description = 'List component recipes and variant contracts.'; async handle(options = {}) { return this.output(this.manager.recipes.snapshot(), options); } }
export class CssAtomicCommand extends BaseCssCommand { signature = 'css:atomic'; description = 'Inspect the deduplicated atomic CSS registry.'; async handle(options = {}) { return this.output(this.manager.atomic.snapshot(), options); } }
export class CssGraphCommand extends BaseCssCommand { signature = 'css:graph {--id=}'; description = 'Inspect CSS ownership and dependency graph.'; async handle(options = {}) { const value = options.id ? { node: this.manager.graph.get(options.id), dependencies: this.manager.graph.dependencies(options.id), dependents: this.manager.graph.dependents(options.id) } : this.manager.graph.snapshot(); return this.output(value, options); } }
export class CssAnalyzeCommand extends BaseCssCommand { signature = 'css:analyze {sheet}'; description = 'Analyze rules, specificity, provenance, and Style IR for a registered stylesheet.'; async handle(sheet, options = {}) { return this.output(this.manager.analyzeSheet(sheet), options); } }
export class CssCriticalCommand extends BaseCssCommand { signature = 'css:critical {root*}'; description = 'Plan dependency-aware critical CSS for owner/view roots.'; async handle(roots = [], options = {}) { const value = this.manager.criticalFor(array(roots)); return this.output({ ...value, cssText: options.css ? value.cssText : undefined }, options); } }
export class CssCoverageCommand extends BaseCssCommand { signature = 'css:coverage'; description = 'Inspect browser CSS coverage samples ingested by Studio.'; async handle(options = {}) { return this.output(this.manager.coverage.snapshot(), options); } }
export class CssCoverageIngestCommand extends BaseCssCommand { signature = 'css:coverage:ingest {file}'; description = 'Ingest a browser CSS coverage JSON sample from inside the application root.'; async handle(file, options = {}) { const sample = await this.jsonFile(file, this.manager.configuration.get('limits.maxBuildBytes')); return this.output(this.manager.ingestCoverage(sample), options); } }
export class CssProfileCommand extends BaseCssCommand { signature = 'css:profile'; description = 'Inspect browser CSS runtime profiling snapshots.'; async handle(options = {}) { return this.output(this.manager.profiles.snapshot(), options); } }
export class CssProfileIngestCommand extends BaseCssCommand { signature = 'css:profile:ingest {file}'; description = 'Ingest a browser CSS profiler JSON snapshot.'; async handle(file, options = {}) { const sample = await this.jsonFile(file, this.manager.configuration.get('limits.maxBuildBytes')); return this.output(this.manager.ingestProfile(sample), options); } }
export class CssDesignCommand extends BaseCssCommand { signature = 'css:design {file?} {--validate} {--preview} {--diff} {--write}'; description = 'Inspect, validate, preview, diff, or atomically write a RawNode design-system document.'; async handle(file = null, options = {}) { if (file && typeof file === 'object') { options = file; file = null; } const document = file ? await this.jsonFile(file, this.manager.configuration.get('limits.maxDesignSystemBytes')) : this.manager.designSystem.document(); const value = options.validate ? this.manager.designSystem.validate(document) : options.preview ? this.manager.designSystem.preview(document) : options.diff ? this.manager.designSystem.diff(document) : options.write ? await this.manager.designSystem.write(document) : document; return this.output(value, options); } }
export class CssBuildCommand extends BaseCssCommand { signature = 'css:build {--write} {--prewarm} {--prune-unused} {--coverage}'; description = 'Build optimized production CSS bundles with deterministic hashes.'; async handle(options = {}) { const prewarm = options.prewarm === true ? await this.manager.prewarmBuild(options) : null; const buildOptions = { pruneUnused: options['prune-unused'] === true, useCoverage: options.coverage === true }; const build = options.write ? await this.manager.writeBuild(buildOptions) : this.manager.build(buildOptions); return this.output(prewarm ? { prewarm, build } : build, options); } }
export class CssPrewarmCommand extends BaseCssCommand { signature = 'css:prewarm'; description = 'Discover and precompile application CSS through the bounded RawNode CSS worker pipeline.'; async handle(options = {}) { return this.output(await this.manager.prewarmBuild(options), options); } }
export class CssStudioCommand extends BaseCssCommand { signature = 'css:studio:snapshot'; description = 'Print the legacy and v4 CSS Studio control-plane snapshots.'; async handle(options = {}) { return this.output({ studio: this.manager.studio.snapshot(), intelligence: this.manager.intelligenceStudio.snapshot() }, options); } }
export class CssMetricsCommand extends BaseCssCommand { signature = 'css:metrics {--prometheus}'; description = 'Inspect RawNode CSS metrics.'; async handle(options = {}) { return this.output(options.prometheus ? this.manager.metrics.prometheus() : this.manager.metrics.snapshot(), options); } }

// V4 Style Intelligence and patch protocol.
export class CssIntelligenceDoctorCommand extends BaseCssCommand { signature = 'css:intelligence:doctor'; description = 'Inspect Style IR, provenance, revisions, and invalidation state.'; async handle(options = {}) { return this.output(this.manager.intelligence.snapshot(), options); } }
export class CssIntelligenceQueryCommand extends BaseCssCommand { signature = 'css:intelligence:query {query?} {--kind=} {--owner=} {--sheet=}'; description = 'Query the canonical Style IR registry.'; async handle(query = '', options = {}) { if (query && typeof query === 'object') { options = query; query = ''; } return this.output(this.manager.intelligence.query({ text: query || options.query, kind: options.kind, owner: options.owner, sheetId: options.sheet }), options); } }
export class CssIntelligenceExplainCommand extends BaseCssCommand { signature = 'css:intelligence:explain {id}'; description = 'Explain a stylesheet or IR node with provenance.'; async handle(id, options = {}) { return this.output({ explain: this.manager.intelligence.explain(id), provenance: this.manager.intelligence.trace(id) }, options); } }
export class CssPatchInspectCommand extends BaseCssCommand { signature = 'css:patch:inspect {file}'; description = 'Validate, verify, and inspect a style-patch envelope.'; async handle(file, options = {}) { const value = await this.jsonFile(file, this.manager.configuration.get('limits.maxPatchBytes')); return this.output(this.manager.inspectStylePatch(value), options); } }
export class CssPatchPublishCommand extends BaseCssCommand { signature = 'css:patch:publish {sheet} {--tenant=} {--theme=}'; description = 'Publish the latest minimal patch for a registered stylesheet.'; async handle(sheet, options = {}) { return this.output(await this.manager.publishStylePatch(sheet, options), options); } }
export class CssPatchJournalCommand extends BaseCssCommand { signature = 'css:patch:journal {--state=} {--limit=}'; description = 'Inspect patch admission, application, conflict, and acknowledgement history.'; async handle(options = {}) { return this.output(options.state || options.limit ? this.manager.patchJournal.list({ state: options.state, limit: options.limit }) : this.manager.patchJournal.snapshot(), options); } }

// V4 DesignOps.
export class CssDesignBranchCommand extends BaseCssCommand { signature = 'css:design:branch {name} {--from=}'; description = 'Create a versioned design-system branch.'; async handle(name, options = {}) { return this.output(this.manager.designOps.branch(name, { from: options.from, protected: options.protected === true }), options); } }
export class CssDesignCommitCommand extends BaseCssCommand { signature = 'css:design:commit {file} {--branch=} {--message=} {--author=}'; description = 'Commit a design-system document as an immutable version.'; async handle(file, options = {}) { const document = await this.jsonFile(file, this.manager.configuration.get('limits.maxDesignSystemBytes')); return this.output(await this.manager.designOps.commit(document, options), options); } }
export class CssDesignDiffCommand extends BaseCssCommand { signature = 'css:design:diff {left} {right}'; description = 'Produce a semantic design-system change set.'; async handle(left, right, options = {}) { return this.output(this.manager.designOps.diff(left, right), options); } }
export class CssDesignReleaseCommand extends BaseCssCommand { signature = 'css:design:release {version} {--environment=} {--actor=}'; description = 'Create a policy-checked design-system release candidate.'; async handle(version, options = {}) { return this.output(await this.manager.designOps.createRelease(version, options), options); } }
export class CssDesignApproveCommand extends BaseCssCommand { signature = 'css:design:approve {release} {--actor=} {--reason=}'; description = 'Approve a design-system release.'; async handle(release, options = {}) { return this.output(await this.manager.designOps.approveRelease(release, options), options); } }
export class CssDesignCanaryCommand extends BaseCssCommand { signature = 'css:design:canary {release} {tenant*}'; description = 'Canary a signed design release to selected tenants.'; async handle(release, tenants = [], options = {}) { return this.output(await this.manager.designOps.canaryRelease(release, array(tenants), options), options); } }
export class CssDesignPromoteCommand extends BaseCssCommand { signature = 'css:design:promote {release}'; description = 'Promote an approved design-system release.'; async handle(release, options = {}) { return this.output(await this.manager.designOps.promoteRelease(release, options), options); } }
export class CssDesignRollbackCommand extends BaseCssCommand { signature = 'css:design:rollback {release}'; description = 'Roll back a design-system release and its tenant rollout.'; async handle(release, options = {}) { return this.output(await this.manager.designOps.rollbackRelease(release, options), options); } }

// V4 federation and differential delivery.
export class CssFederationDoctorCommand extends BaseCssCommand { signature = 'css:federation:doctor'; description = 'Inspect federated CSS contracts, namespaces, layers, and compatibility.'; async handle(options = {}) { return this.output(this.manager.federation.inspect(options), options); } }
export class CssFederationRegisterCommand extends BaseCssCommand { signature = 'css:federation:register {file} {--replace}'; description = 'Register a CSS federation manifest.'; async handle(file, options = {}) { const manifest = await this.jsonFile(file, this.manager.configuration.get('limits.maxManifestBytes')); return this.output(this.manager.federation.register(manifest, { replace: options.replace === true }), options); } }
export class CssFederationNegotiateCommand extends BaseCssCommand { signature = 'css:federation:negotiate {host} {application}'; description = 'Negotiate version, capabilities, tokens, namespaces, and chunks.'; async handle(host, application, options = {}) { return this.output(this.manager.federation.negotiate(host, application, options), options); } }
export class CssDeliveryPlanCommand extends BaseCssCommand { signature = 'css:delivery:plan {file?}'; description = 'Plan route/component/tenant/theme/capability-specific CSS delivery.'; async handle(file = null, options = {}) { if (file && typeof file === 'object') { options = file; file = null; } const context = file ? await this.jsonFile(file, this.manager.configuration.get('limits.maxManifestBytes')) : options; return this.output(this.manager.deliveryPlan(context), options); } }

// V4 visual continuity, adaptive design, and executable contracts.
export class CssTransitionDefineCommand extends BaseCssCommand { signature = 'css:transition:define {file}'; description = 'Register a transactional visual transition definition.'; async handle(file, options = {}) { return this.output(this.manager.continuity.define(await this.jsonFile(file)), options); } }
export class CssTransitionGraphCommand extends BaseCssCommand { signature = 'css:transition:graph'; description = 'Inspect visual continuity graph, shared elements, and recent transactions.'; async handle(options = {}) { return this.output(this.manager.continuity.snapshot(), options); } }
export class CssAdaptiveDefineCommand extends BaseCssCommand { signature = 'css:adaptive:define {file}'; description = 'Register a semantic adaptive recipe.'; async handle(file, options = {}) { return this.output(this.manager.adaptive.define(await this.jsonFile(file)), options); } }
export class CssAdaptivePlanCommand extends BaseCssCommand { signature = 'css:adaptive:plan {recipe} {file?}'; description = 'Resolve an adaptive recipe for viewport, locale, density, accessibility, and resource context.'; async handle(recipe, file = null, options = {}) { if (file && typeof file === 'object') { options = file; file = null; } const context = file ? await this.jsonFile(file) : options; return this.output(this.manager.adaptive.resolve(recipe, context), options); } }
export class CssVisualRegisterCommand extends BaseCssCommand { signature = 'css:visual:register {file} {--replace}'; description = 'Register an executable visual contract.'; async handle(file, options = {}) { return this.output(this.manager.registerVisualContract(await this.jsonFile(file), { replace: options.replace === true }), options); } }
export class CssVisualTestCommand extends BaseCssCommand { signature = 'css:visual:test {contract} {evidence}'; description = 'Run a visual contract against structured browser evidence.'; async handle(contract, evidence, options = {}) { return this.output(this.manager.runVisualContract(contract, await this.jsonFile(evidence), options), options); } }
export class CssVisualMatrixCommand extends BaseCssCommand { signature = 'css:visual:matrix {file}'; description = 'Expand themes, viewports, containers, locales, and accessibility modes into a bounded matrix.'; async handle(file, options = {}) { return this.output(this.manager.visualMatrixPlan(await this.jsonFile(file)), options); } }
export class CssAccessibilityCommand extends BaseCssCommand { signature = 'css:accessibility:check {file}'; description = 'Evaluate contrast, focus, motion, theme-completeness, and style-budget policies.'; async handle(file, options = {}) { return this.output(this.manager.accessibility.evaluate(await this.jsonFile(file), options), options); } }

// V4 collaboration and closed-loop optimization.
export class CssCollaborationSnapshotCommand extends BaseCssCommand { signature = 'css:collaboration:snapshot'; description = 'Inspect design sessions, presence, comments, reviews, and time-travel state.'; async handle(options = {}) { return this.output(this.manager.collaboration.snapshot(), options); } }
export class CssOptimizeIngestCommand extends BaseCssCommand { signature = 'css:optimize:ingest {file}'; description = 'Ingest CSS coverage, latency, route, and recalculation telemetry.'; async handle(file, options = {}) { return this.output(this.manager.ingestOptimizationTelemetry(await this.jsonFile(file)), options); } }
export class CssOptimizeCandidateCommand extends BaseCssCommand { signature = 'css:optimize:candidate'; description = 'Generate a deterministic bundle-topology optimization candidate.'; async handle(options = {}) { return this.output(this.manager.continuousOptimizer.candidate(options), options); } }
export class CssOptimizeCanaryCommand extends BaseCssCommand { signature = 'css:optimize:canary {candidate} {--percentage=}'; description = 'Validate and start a CSS optimization canary.'; async handle(candidate, options = {}) { return this.output(await this.manager.continuousOptimizer.canary(candidate, options), options); } }
export class CssOptimizePromoteCommand extends BaseCssCommand { signature = 'css:optimize:promote {canary}'; description = 'Promote a CSS optimization canary that meets policy.'; async handle(canary, options = {}) { return this.output(this.manager.continuousOptimizer.promote(canary, options), options); } }
export class CssOptimizeRollbackCommand extends BaseCssCommand { signature = 'css:optimize:rollback {canary}'; description = 'Roll back a CSS optimization canary.'; async handle(canary, options = {}) { return this.output(await this.manager.continuousOptimizer.rollback(canary, options), options); } }

const COMMANDS = Object.freeze([
  CssDoctorCommand, CssManifestCommand, CssTokensCommand, CssThemesCommand,
  CssRecipesCommand, CssAtomicCommand, CssGraphCommand, CssAnalyzeCommand,
  CssCriticalCommand, CssCoverageCommand, CssCoverageIngestCommand,
  CssProfileCommand, CssProfileIngestCommand, CssDesignCommand, CssPrewarmCommand,
  CssBuildCommand, CssStudioCommand, CssMetricsCommand,
  CssIntelligenceDoctorCommand, CssIntelligenceQueryCommand, CssIntelligenceExplainCommand,
  CssPatchInspectCommand, CssPatchPublishCommand, CssPatchJournalCommand,
  CssDesignBranchCommand, CssDesignCommitCommand, CssDesignDiffCommand,
  CssDesignReleaseCommand, CssDesignApproveCommand, CssDesignCanaryCommand,
  CssDesignPromoteCommand, CssDesignRollbackCommand,
  CssFederationDoctorCommand, CssFederationRegisterCommand, CssFederationNegotiateCommand,
  CssDeliveryPlanCommand, CssTransitionDefineCommand, CssTransitionGraphCommand,
  CssAdaptiveDefineCommand, CssAdaptivePlanCommand, CssVisualRegisterCommand,
  CssVisualTestCommand, CssVisualMatrixCommand, CssAccessibilityCommand,
  CssCollaborationSnapshotCommand, CssOptimizeIngestCommand, CssOptimizeCandidateCommand,
  CssOptimizeCanaryCommand, CssOptimizePromoteCommand, CssOptimizeRollbackCommand,
]);

export function createCssCommands(app, manager) {
  return COMMANDS.map((Command) => new Command(app, manager));
}

export default createCssCommands;
