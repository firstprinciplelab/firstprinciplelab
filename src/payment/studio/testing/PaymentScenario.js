'use strict';

import { clone } from '../support/index.js';

export class PaymentScenario {
  constructor(input = {}) { this.name = String(input.name || 'scenario'); this.operation = String(input.operation || 'charge'); this.data = Object.freeze(clone(input.data || {}, { circular: 'throw' })); this.context = Object.freeze(clone(input.context || {}, { circular: 'throw' })); this.fake = Object.freeze(clone(input.fake || {}, { circular: 'throw' })); this.expected = Object.freeze(clone(input.expected || {}, { circular: 'throw' })); Object.freeze(this); }
  static create(value) { return value instanceof PaymentScenario ? value : new PaymentScenario(value); }
  toJSON() { return clone(this); }
}
export default PaymentScenario;
