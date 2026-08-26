'use strict';

export class ProtocolController {
  static dependencies = ['app'];

  constructor(app = null) { this.app = app; }
  resolve(key, fallback = null) { try { return this.app?.resolve?.(key) ?? this.app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; } }
  get container() { return this.app?.container || this.app || null; }
  get logger() { return this.resolve('logger'); }
  get events() { return this.resolve('events'); }
  get auth() { return this.resolve('auth'); }
  get gate() { return this.resolve('gate') || this.auth?.gate?.(); }
  get validator() { return this.resolve('validator') || this.resolve('validator.manager'); }

  async validate(data, rules, options = {}) {
    const validator = this.validator;
    if (!validator) return data;
    if (typeof validator.validate === 'function') return await validator.validate(data, rules, options);
    if (typeof validator.make === 'function') return await validator.make(data, rules, options).validate();
    return data;
  }
  async dispatch(event, payload, options = {}) {
    if (typeof this.events?.dispatch === 'function') return await this.events.dispatch(event, payload, options);
    if (typeof this.events?.emit === 'function') return this.events.emit(event, payload);
    return false;
  }
  abort(reason = 'Controller aborted') { throw Object.assign(new Error(String(reason)), { code: 'CONTROLLER_ABORTED' }); }
  async before() {}
  async after() {}
  async onError(error) { throw error; }
  async onFinally() {}
}

export default ProtocolController;


