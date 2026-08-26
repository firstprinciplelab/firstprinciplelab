'use strict';

import PhoneScenario from './PhoneScenario.js';

export class PhoneScenarioRunner {
  constructor(options = {}) { this.studio = options.studio || null; }

  async run(definition, story = 'default', options = {}) {
    if (!this.studio) throw new Error('PhoneScenarioRunner requires PhoneStudioManager.');
    const loaded = await this.studio.storiesLoader.load(definition, story, options);
    const scenario = new PhoneScenario({ ...loaded, definition, story });
    const rendered = await this.studio.renderNamed(definition, {
      ...scenario.context,
      data: scenario.data,
      story: null,
      consent: scenario.consent,
    });
    const lint = await this.studio.lintResult(rendered, {
      story,
      consent: scenario.consent,
      strict: options.strict === true,
    });
    if (options.execute === true) {
      return await this.studio.deliverRendered(rendered, {
        ...options,
        consent: scenario.consent,
      });
    }
    return {
      ok: lint.ok,
      scenario: scenario.toJSON(),
      rendered: rendered.toJSON({ includeBody: true }),
      lint: lint.toJSON(),
    };
  }
}

export default PhoneScenarioRunner;
