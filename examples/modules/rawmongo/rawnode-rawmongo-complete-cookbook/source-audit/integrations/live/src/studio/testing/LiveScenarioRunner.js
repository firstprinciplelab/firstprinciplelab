'use strict';
import { resolveService, redact } from '../support/index.js';
import { LiveScenario } from './LiveScenario.js';

export class LiveScenarioRunner {
  constructor({ app = null, stories, registry } = {}) { this.app = app; this.stories = stories; this.registry = registry; }
  async run(component, storyName = 'default') {
    const story = await this.stories.get(component, storyName);
    const definition = this.registry.get(component);
    const runtime = resolveService(this.app, ['live.runtime', 'live'], null);
    const scenario = new LiveScenario(story);
    const steps = await scenario.run(async (step) => {
      if (step?.action && typeof runtime?.invoke === 'function') {
        return redact(await runtime.invoke(definition.key, step.action, step.params || {}, { story: story.id }));
      }
      return { skipped: true, step };
    });
    return { ok: true, definition: definition.id, story: story.toJSON(), steps };
  }
}
export default LiveScenarioRunner;
