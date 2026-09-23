'use strict';

export default class FileScanner {
  constructor(options = {}) {
    this.id = String(options.id || this.constructor.name);
    this.required = options.required === true;
  }
  async scan() { throw new Error('scan() is not implemented.'); }
}
