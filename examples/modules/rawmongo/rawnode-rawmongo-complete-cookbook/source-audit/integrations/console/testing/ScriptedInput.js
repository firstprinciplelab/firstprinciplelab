'use strict';

import { Readable } from 'node:stream';

export class ScriptedInput extends Readable {
  constructor(values = [], options = {}) {
    super();
    this.values = [...values];
    this.isTTY = options.isTTY !== false;
    this._sent = false;
  }
  _read() {
    if (this._sent) return;
    this._sent = true;
    for (const value of this.values) this.push(`${value}\n`);
    this.push(null);
  }
}
export default ScriptedInput;
