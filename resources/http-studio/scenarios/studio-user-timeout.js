'use strict';
import { HttpScenarioDefinition } from '#http/studio/index.js';
export default class StudioUserTimeoutScenario extends HttpScenarioDefinition {
  static id = 'studio.users.timeout.scenario';
  static simulation = 'timeout';
  static state = Object.freeze({ timeoutMs: 5, workMs: 20 });
  static expected = Object.freeze({ timeoutMs: 5, workMs: 20 });
}
