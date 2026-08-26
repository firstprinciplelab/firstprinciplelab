'use strict';

import EditorScenario from './EditorScenario.js';
import { safeError } from '../support/index.js';

export class EditorScenarioRunner {
  constructor(options = {}) { this.studio = options.studio; }
  async run(definition, story = 'default', options = {}) {
    const loaded = await this.studio.stories.load(definition, story, options);
    const scenario = new EditorScenario({ definition, name: story, ...loaded });
    const started = performance.now();
    try {
      const rendered = await this.studio.render(definition, { story, document: scenario.document, variables: scenario.variables, context: scenario.context });
      const operationResults = [];
      if (options.executeOperations === true && scenario.operations.length) {
        let document = rendered.document;
        for (const operation of scenario.operations) {
          const analyzer = this.studio.conflicts.analyze({ document, operation });
          operationResults.push({ operation, analyzer });
          if (!analyzer.safe && options.failOnConflict !== false) break;
        }
      }
      return { ok: rendered.ok, definition, story, durationMs: Number((performance.now() - started).toFixed(3)), rendered: rendered.toJSON(), operations: operationResults, expect: scenario.expect };
    } catch (error) { return { ok: false, definition, story, durationMs: Number((performance.now() - started).toFixed(3)), error: safeError(error), expect: scenario.expect }; }
  }
}
export default EditorScenarioRunner;
