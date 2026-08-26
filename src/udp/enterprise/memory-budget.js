/** Global byte-accounting primitive used before allocating transport buffers. */
export class MemoryBudget {
  #limit;
  #used = 0;
  #highWater = 0;
  #rejected = 0;

  constructor(limitBytes) {
    if (!Number.isSafeInteger(limitBytes) || limitBytes < 1) {
      throw new TypeError('limitBytes must be a positive safe integer');
    }
    this.#limit = limitBytes;
  }

  get limit() { return this.#limit; }
  get used() { return this.#used; }
  get available() { return this.#limit - this.#used; }

  tryReserve(bytes, label = 'anonymous') {
    if (!Number.isSafeInteger(bytes) || bytes < 0) {
      throw new TypeError('bytes must be a non-negative safe integer');
    }
    if (this.#used + bytes > this.#limit) {
      this.#rejected += 1;
      return Object.freeze({ accepted: false, bytes, label, release: () => false });
    }
    this.#used += bytes;
    this.#highWater = Math.max(this.#highWater, this.#used);
    let released = false;
    return Object.freeze({
      accepted: true,
      bytes,
      label,
      release: () => {
        if (released) return false;
        released = true;
        this.#used -= bytes;
        return true;
      },
    });
  }

  snapshot() {
    return Object.freeze({
      limit: this.#limit,
      used: this.#used,
      available: this.available,
      highWater: this.#highWater,
      rejected: this.#rejected,
    });
  }
}
