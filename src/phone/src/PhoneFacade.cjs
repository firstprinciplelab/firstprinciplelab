"use strict";

class PhoneFacade {
  static app = null;
  static setApplication(app) { this.app = app; return this; }
  static getAccessor() { return 'phone'; }
  static resolve() {
    if (!this.app) throw new Error('PhoneFacade application instance has not been set.');
    return this.app.resolve?.(this.getAccessor()) || this.app.make?.(this.getAccessor());
  }
  static sendSMS(params) { return this.resolve().sendSMS(params); }
  static sendDetailed(params) { return this.resolve().sendDetailed(params); }
  static to(value) { return this.resolve().to(value); }
  static queue(params, options) { return this.resolve().queue(params, options); }
  static metrics() { return this.resolve().metrics(); }
  static health(options) { return this.resolve().health(options); }
}

module.exports = { PhoneFacade };
