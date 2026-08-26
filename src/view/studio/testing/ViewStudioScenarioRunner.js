'use strict';

import ViewStudioScenario
  from './ViewStudioScenario.js';

export class ViewStudioScenarioRunner {
  constructor(options = {}) {
    this.manager =
      options.manager;
  }

  async run(input) {
    const scenario =
      input
        instanceof ViewStudioScenario
        ? input
        : new ViewStudioScenario(
            input,
          );

    const definition =
      this.manager.registry.get(
        scenario.subject,
      );

    const viewName =
      definition?.view
      || scenario.subject;

    if (!viewName) {
      throw new Error(
        `View scenario [${scenario.id}] has no subject view.`,
      );
    }

    const rendered =
      await this.manager.render(
        viewName,
        scenario.state,
        {
          scenario:
            scenario.id,
        },
      );

    const output =
      typeof rendered === 'string'
        ? rendered
        : rendered?.html
        || String(rendered ?? '');

    const expectedStatus =
      Number(
        scenario.expected.status
        || 200,
      );

    const expectedContains =
      scenario.expected.contains;

    return {
      id:
        scenario.id,
      subject:
        scenario.subject,
      view:
        viewName,
      status:
        200,
      bytes:
        Buffer.byteLength(output),
      output,
      passed:
        expectedStatus === 200
        && (
          expectedContains == null
          || output.includes(
            String(expectedContains),
          )
        ),
    };
  }
}

export default ViewStudioScenarioRunner;
