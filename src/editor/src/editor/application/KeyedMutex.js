'use strict';

export class KeyedMutex {
  constructor() {
    this.chains = new Map();
  }

  async run(key, callback) {
    const name = String(key);
    const previous = this.chains.get(name) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    this.chains.set(name, tail);

    await previous;
    try {
      return await callback();
    } finally {
      release();
      if (this.chains.get(name) === tail) this.chains.delete(name);
    }
  }

  get size() {
    return this.chains.size;
  }
}
