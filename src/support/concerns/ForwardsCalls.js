'use strict';
export class ForwardsCalls {
  forwardCallTo(target, method, parameters = []) {
    if (!target || typeof target[method] !== 'function') throw new TypeError(`Method '${String(method)}' does not exist on forwarded target.`);
    return target[method](...parameters);
  }
  forwardDecoratedCallTo(target, method, parameters = []) {
    const result = this.forwardCallTo(target, method, parameters);
    return result === target ? this : result;
  }
  async forwardCallToAsync(target, method, parameters = []) { return await this.forwardCallTo(target, method, parameters); }
}
export default ForwardsCalls;
