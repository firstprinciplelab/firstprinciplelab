"use strict";
class PhoneDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'phone:doctor'; this.description = 'Inspect phone providers, reliability controls, queueing, and webhook safety.'; }
  async handle() { return this.app.resolve('phone').doctor(); }
}
module.exports = { PhoneDoctorCommand };
