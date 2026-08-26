'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class ActivityTimeline extends TenantLiveComponent {
  static key = 'activity-timeline'; static view = 'live.enterprise.activity-timeline'; static explicitActions = true;
  static actions = { refresh: action().auth().can('operations.view').middleware(EnforceWorkspacePolicy) };
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.activity`; await super.mount({ tenantId, events: [] }); }
  async refresh() { const store = this.service('events.store', false); this.state.events = store?.read ? await store.read({ tenantId: this.state.tenantId, limit: 100 }) : []; }
}
