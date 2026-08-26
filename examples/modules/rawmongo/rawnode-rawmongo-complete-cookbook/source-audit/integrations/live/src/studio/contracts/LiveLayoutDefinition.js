'use strict';
import LiveComponentDefinition from './LiveComponentDefinition.js';
export class LiveLayoutDefinition extends LiveComponentDefinition {
  constructor(input = {}) { super({ ...input, type: input.type || 'layout', page: { enabled: true, ...(input.page || {}) } }); }
}
export default LiveLayoutDefinition;
