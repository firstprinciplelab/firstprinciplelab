'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class TenantDashboard extends TenantLiveComponent {
  static key = 'tenant-dashboard'; static view = 'live.enterprise.dashboard'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.view').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.dashboard`; await super.mount({ tenantId, summary: {}, refreshedAt: null }); }
  async refresh() {
    const cache = this.service('cache', false);
    const summary = await cache?.get?.(`tenant:${this.state.tenantId}:operations-summary`);
    this.state.summary = summary || { incidents: 0, responders: 0, services: 0 };
    this.state.refreshedAt = new Date().toISOString();
  }
}
