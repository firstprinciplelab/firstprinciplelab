'use strict';
import LiveComponentDefinition from './LiveComponentDefinition.js';
export class LiveFormDefinition extends LiveComponentDefinition {
  constructor(input = {}) { super({ ...input, type: input.type || 'form' }); }
}
export default LiveFormDefinition;
