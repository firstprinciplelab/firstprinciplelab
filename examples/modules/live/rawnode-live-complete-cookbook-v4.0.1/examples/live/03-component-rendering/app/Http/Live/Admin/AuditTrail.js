'use strict';
import { LiveComponent } from '#live';
export default class AuditTrail extends LiveComponent {
  static key = 'admin-audit-trail';
  static view = 'live.admin.audit-trail';
  static explicitActions = true;
  static actions = [];
  async mount(props = {}) { await super.mount({ entries: Array.isArray(props.entries) ? props.entries : [] }); }
}
