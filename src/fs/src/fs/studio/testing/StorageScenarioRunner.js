'use strict';

import StorageScenario from './StorageScenario.js';
import { safeError } from '../support/index.js';

export class StorageScenarioRunner {
  constructor(options = {}) { this.studio = options.studio; this.storyLoader = options.storyLoader || options.studio?.stories; }
  async run(definitionName, storyName = 'default', options = {}) {
    try {
      const story = await this.storyLoader.load(definitionName, storyName);
      const scenario = StorageScenario.create({ definition: definitionName, name: storyName, ...(story.default || story.scenario || story) });
      const result = await this.studio.previewAsset(definitionName, { ...scenario.data, filename: scenario.filename, contentType: scenario.contentType }, { ...options, scenario });
      return { ok: true, scenario: scenario.toJSON(), result: result?.toJSON?.() || result };
    } catch (error) {
      if (options.failFast) throw error;
      return { ok: false, definition: definitionName, story: storyName, error: safeError(error) };
    }
  }
}

export default StorageScenarioRunner;
