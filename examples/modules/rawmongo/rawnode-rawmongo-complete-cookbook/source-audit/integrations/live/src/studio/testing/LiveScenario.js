'use strict';
import { freeze } from '../support/index.js';
export class LiveScenario {
  constructor(story) { this.story = story; this.steps = [...(story?.steps || [])]; }
  async run(executor) {
    const results = [];
    for (const step of this.steps) results.push(await executor(step));
    return freeze({ component: this.story?.component || null, story: this.story?.id || null, results });
  }
}
export default LiveScenario;
