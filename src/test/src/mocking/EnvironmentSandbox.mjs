'use strict';

export class EnvironmentSandbox {
  constructor(assertMutation = null) {
    this.original = new Map();
    this.cwd = null;
    this.assertMutation = typeof assertMutation === 'function' ? assertMutation : null;
  }

  _assert(feature) { this.assertMutation?.(feature); }

  set(name, value) {
    this._assert('environment variables');
    const key = String(name);
    if (!this.original.has(key)) this.original.set(key, Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined);
    if (value === undefined || value === null) delete process.env[key];
    else process.env[key] = String(value);
    return this;
  }

  delete(name) { return this.set(name, undefined); }

  chdir(directory) {
    this._assert('working directory');
    if (this.cwd === null) this.cwd = process.cwd();
    process.chdir(directory);
    return this;
  }

  restore() {
    for (const [key, value] of this.original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    this.original.clear();
    if (this.cwd !== null) {
      process.chdir(this.cwd);
      this.cwd = null;
    }
  }
}
