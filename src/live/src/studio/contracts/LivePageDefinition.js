'use strict';
import LiveComponentDefinition from './LiveComponentDefinition.js';
export class LivePageDefinition extends LiveComponentDefinition {
  constructor(input = {}) { super({ ...input, type: input.type || 'page', page: { enabled: true, ...(input.page || {}) } }); }
}
export default LivePageDefinition;
