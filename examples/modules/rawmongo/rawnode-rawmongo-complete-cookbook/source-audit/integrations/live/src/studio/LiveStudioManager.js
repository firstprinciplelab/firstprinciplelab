'use strict';

import { LiveDefinitionRegistry } from './registry/LiveDefinitionRegistry.js';
import { LiveStoryLoader } from './registry/LiveStoryLoader.js';
import { LiveManifestManager } from './manifest/LiveManifestManager.js';
import { LiveManifestValidator } from './manifest/LiveManifestValidator.js';
import { LiveGenerator } from './generation/LiveGenerator.js';
import { LivePreviewManager } from './preview/LivePreviewManager.js';
import { LiveStudioServer } from './preview/LiveStudioServer.js';
import { LiveScenarioRunner } from './testing/LiveScenarioRunner.js';
import { LiveSnapshotManager } from './testing/LiveSnapshotManager.js';
import { LiveComponentValidator } from './validation/LiveComponentValidator.js';
import { LiveStateDiagnostics } from './diagnostics/LiveStateDiagnostics.js';
import { LiveSchedulerDiagnostics } from './diagnostics/LiveSchedulerDiagnostics.js';
import { LiveResumeDiagnostics } from './diagnostics/LiveResumeDiagnostics.js';
import { LiveDeliveryDiagnostics } from './diagnostics/LiveDeliveryDiagnostics.js';
import { LiveClusterDiagnostics } from './diagnostics/LiveClusterDiagnostics.js';
import { LiveStudioEventBridge } from './events/LiveStudioEventBridge.js';
import { bool, integer, parseDuration, resolveService, rootOf } from './support/index.js';

function envConfig() {
  return {
    enabled: bool(process.env.LIVE_STUDIO_ENABLED, true),
    definitions: (process.env.LIVE_STUDIO_DEFINITION_PATHS || 'app/Http/Live,app/Live').split(',').map((v) => v.trim()).filter(Boolean),
    stories: process.env.LIVE_STUDIO_STORIES_PATH || 'resources/live/stories',
    manifest: process.env.LIVE_STUDIO_MANIFEST_PATH || 'storage/framework/live/manifests/live-studio.json',
    previews: process.env.LIVE_STUDIO_PREVIEW_PATH || 'storage/framework/live/previews',
    snapshots: process.env.LIVE_STUDIO_SNAPSHOT_PATH || 'storage/framework/live/snapshots',
    strict: bool(process.env.LIVE_STUDIO_STRICT, process.env.NODE_ENV === 'production'),
    host: process.env.LIVE_STUDIO_HOST || '127.0.0.1',
    port: integer(process.env.LIVE_STUDIO_PORT, 0, { min: 0, max: 65535 }),
    token: process.env.LIVE_STUDIO_TOKEN || null,
    previewTimeoutMs: parseDuration(process.env.LIVE_STUDIO_PREVIEW_TIMEOUT_MS, 10000),
  };
}

export class LiveStudioManager {
  constructor({ app = null, root = null, config = {} } = {}) {
    this.app = app; this.root = rootOf(app, root || process.cwd()); this.config = { ...envConfig(), ...config };
    this.registry = new LiveDefinitionRegistry({ app, root: this.root, paths: this.config.definitions, strict: this.config.strict });
    this.stories = new LiveStoryLoader({ app, root: this.root, path: this.config.stories });
    this.manifest = new LiveManifestManager({ app, root: this.root, registry: this.registry, stories: this.stories, path: this.config.manifest });
    this.manifestValidator = new LiveManifestValidator();
    this.generator = new LiveGenerator({ app, root: this.root });
    this.preview = new LivePreviewManager({ app, root: this.root, registry: this.registry, stories: this.stories, path: this.config.previews });
    this.scenarios = new LiveScenarioRunner({ app, stories: this.stories, registry: this.registry });
    this.snapshots = new LiveSnapshotManager({ app, root: this.root, path: this.config.snapshots });
    this.validator = new LiveComponentValidator({ app, root: this.root });
    this.events = new LiveStudioEventBridge({ app });
    this.diagnostics = {
      state: new LiveStateDiagnostics({ app }), scheduler: new LiveSchedulerDiagnostics({ app }),
      resume: new LiveResumeDiagnostics({ app }), delivery: new LiveDeliveryDiagnostics({ app }),
      cluster: new LiveClusterDiagnostics({ app }),
    };
    this.server = null;
  }

  async boot({ refresh = false } = {}) { if (!this.config.enabled) return { ok: true, enabled: false }; await this.registry.discover({ refresh }); return this.health(); }

  async health() {
    const definitions = await this.registry.discover().catch(() => []);
    const live = resolveService(this.app, ['live', 'live.runtime'], null);
    const view = resolveService(this.app, ['view', 'view.engine'], null);
    return {
      ok: this.config.enabled && Boolean(live || definitions.length >= 0), enabled: this.config.enabled,
      definitions: definitions.length, live: Boolean(live), view: Boolean(view),
      manifest: await this.manifest.verify({ required: false }).catch((error) => ({ ok: false, error: error.message })),
      diagnostics: {
        state: await this.diagnostics.state.inspect(), scheduler: await this.diagnostics.scheduler.inspect(),
        resume: await this.diagnostics.resume.inspect(), delivery: await this.diagnostics.delivery.inspect(),
        cluster: await this.diagnostics.cluster.inspect(),
      },
    };
  }

  async validate(identity = null, { strict = false } = {}) {
    const definitions = identity ? [this.registry.get(identity)] : await this.registry.discover();
    const results = [];
    for (const definition of definitions) results.push(await this.validator.validate(definition, { registry: this.registry, strict }));
    return { ok: results.every((item) => item.report.ok), results };
  }

  studio(options = {}) {
    if (!this.server) this.server = new LiveStudioServer({ app: this.app, manager: this, host: options.host || this.config.host, port: options.port ?? this.config.port, accessToken: options.token || this.config.token });
    return this.server;
  }

  async close() { await this.server?.close(); this.server = null; }
}

export function createLiveStudio(options = {}) { return new LiveStudioManager(options); }
export default LiveStudioManager;
