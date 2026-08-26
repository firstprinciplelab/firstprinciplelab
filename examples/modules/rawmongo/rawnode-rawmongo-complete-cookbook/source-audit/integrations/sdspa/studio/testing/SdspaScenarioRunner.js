'use strict';
import { SdspaScenario } from './SdspaScenario.js';
import { deepFreeze } from '../support/index.js';
export class SdspaScenarioRunner {
  constructor(options = {}) { this.manager = options.manager; }
  async run(subject, story = 'default', options = {}) { const preview = await this.manager.preview.render(subject, story, options); const scenario = new SdspaScenario({ subject, story, steps: ['resolve-definition', 'load-story', 'validate-variables', 'render-view', 'compile-page-descriptor'], expected: preview.story?.expected || {} }); const checks = []; const expected = preview.story?.expected || {}; if (expected.status != null) checks.push({ name: 'status', ok: Number(preview.descriptor?.status || 200) === Number(expected.status), expected: expected.status, actual: preview.descriptor?.status || 200 }); return deepFreeze({ ok: checks.every((item) => item.ok !== false), scenario: scenario.toJSON(), checks, preview }); }
}
export default SdspaScenarioRunner;
