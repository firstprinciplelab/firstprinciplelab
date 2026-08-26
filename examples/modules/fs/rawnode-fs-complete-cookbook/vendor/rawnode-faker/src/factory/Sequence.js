'use strict';

import { FakerFactoryError } from '../core/errors.js';

export class Sequence {
  constructor(...states) {
    this.states = states.flat();
    if (!this.states.length) throw new FakerFactoryError('A factory sequence requires at least one state.');
  }

  resolve(index, context) {
    const state = this.states[index % this.states.length];
    return typeof state === 'function' ? state({ ...context, index, sequence: index }) : state;
  }
}

export default Sequence;
