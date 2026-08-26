'use strict';

import { validateEditorConfig } from '../config/EditorConfig.js';

export class EditorDoctorCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:doctor';
    this.signature = 'editor:doctor {--json}';
    this.description = 'Validate editor configuration, schema, persistence, history, outbox, and realtime readiness.';
  }

  async handle() {
    const config = this.app.resolve('editor.config');
    const validation = validateEditorConfig(config, { freeze: false });
    const engine = this.app.resolve('editor');
    const realtime = (() => { try { return this.app.resolve('editor.realtime'); } catch { return null; } })();
    const health = await engine.health({ realtime });
    const checks = {
      config: validation,
      health,
      schema: engine.schema.snapshot(),
      compatibility: {
        legacyRoutes: true,
        legacyOperations: ['insert_block', 'update_block', 'remove_block', 'move_block', 'replace_document', 'set_meta'],
        legacyExports: true,
      },
    };
    return { ok: validation.ok && health.ok, checks };
  }
}
