'use strict';
import { clone } from '../support/index.js';
export class PhoneScenario {
  constructor(options = {}) { this.definition=options.definition||null; this.story=options.story||'default'; this.data=Object.freeze(clone(options.data||{}, {circular:'throw'})); this.context=Object.freeze(clone(options.context||{}, {circular:'throw'})); this.expected=Object.freeze(clone(options.expected||{}, {circular:'throw'})); this.consent=options.consent ?? options.context?.consent ?? null; Object.freeze(this); }
  toJSON(){return clone(this);}
}
export default PhoneScenario;
