'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class IncidentBoard extends TenantLiveComponent {
  static key = 'incident-board'; static view = 'live.enterprise.incident-board'; static explicitActions = true;
  static actions = { open: action().auth().can('incidents.create').middleware(EnforceWorkspacePolicy).validate(([title]) => typeof title === 'string' && title.trim().length > 0), acknowledge: action().auth().can('incidents.update').middleware(EnforceWorkspacePolicy), resolve: action().auth().can('incidents.resolve').middleware(EnforceWorkspacePolicy) };
  static shouldPersist = true; static persistScope = 'room'; static persistKey = 'rawnode:live:enterprise:incidents'; static persistFields = ['incidents'];
  static shouldBroadcast = true; static broadcastFields = ['incidents'];
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.incidents`; await super.mount({ tenantId, incidents: [] }); }
  async open(title) { const incident = { id: `inc-${Date.now()}`, title: String(title).trim().slice(0, 160), status: 'open', createdAt: new Date().toISOString() }; this.state.incidents.unshift(incident); await this.service('events', false)?.dispatch?.('incident.opened', { tenantId: this.state.tenantId, incident }); }
  acknowledge(id) { const item = this.state.incidents.find((entry) => entry.id === String(id)); if (item) item.status = 'acknowledged'; }
  resolve(id) { const item = this.state.incidents.find((entry) => entry.id === String(id)); if (item) item.status = 'resolved'; }
}
