'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class AdminDiagnostics extends TenantLiveComponent {
  static key = 'admin-diagnostics'; static view = 'live.enterprise.diagnostics'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.diagnostics').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); await super.mount({ tenantId, diagnostics: null }); }
  refresh() {
    const live = this.service('live');
    this.state.diagnostics = { runtime: live.snapshot?.() || null, metrics: this.service('live.metrics', false)?.snapshot?.() || null, rooms: this.service('live.rooms', false)?.snapshot?.() || null };
  }
}
