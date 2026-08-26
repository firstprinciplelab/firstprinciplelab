'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaScenario { constructor(source = {}) { this.subject = String(source.subject || 'unknown'); this.story = String(source.story || 'default'); this.steps = deepFreeze([...(source.steps || [])]); this.expected = deepFreeze({ ...(source.expected || {}) }); Object.freeze(this); } toJSON() { return { subject: this.subject, story: this.story, steps: this.steps, expected: this.expected }; } }
export default SdspaScenario;
