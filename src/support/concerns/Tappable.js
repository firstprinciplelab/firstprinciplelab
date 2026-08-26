'use strict';
export class Tappable {
  tap(callback) { if (typeof callback === 'function') callback(this); return this; }
  pipe(callback) { if (typeof callback !== 'function') throw new TypeError('pipe(callback) requires a function.'); return callback(this); }
  pipeThrough(callbacks = []) { return (Array.isArray(callbacks) ? callbacks : [callbacks]).reduce((value, callback) => callback(value), this); }
  transform(callback) { return this.pipe(callback); }
}
export default Tappable;
