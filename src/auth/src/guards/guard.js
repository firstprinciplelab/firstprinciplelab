'use strict';

export class Guard {
  constructor() {
    if (this.constructor === Guard) throw new Error("Abstract class 'Guard' cannot be instantiated directly.");
    this.gate = null;
  }

  async check() { return (await this.user()) !== null; }
  async guest() { return !(await this.check()); }

  async id() {
    const user = await this.user();
    return user ? (user.id ?? user._id ?? null) : null;
  }

  async user() { throw new Error("Method 'user' must be implemented."); }
  async validate(_credentials = {}) { throw new Error("Method 'validate' must be implemented."); }
  async setUser(_user) { throw new Error("Method 'setUser' must be implemented."); }

  setGate(gate) { this.gate = gate; return this; }

  async can(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.allows(ability, await this.user(), ...args);
  }

  async cannot(ability, ...args) { return !(await this.can(ability, ...args)); }

  async inspect(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.inspect(ability, await this.user(), ...args);
  }

  async authorize(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.authorize(ability, await this.user(), ...args);
  }
}


