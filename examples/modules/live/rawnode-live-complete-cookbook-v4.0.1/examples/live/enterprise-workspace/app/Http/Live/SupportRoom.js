'use strict';
import { action } from '#live';
import TenantLiveComponent from './TenantLiveComponent.js';
import EnforceWorkspacePolicy from './Middleware/EnforceWorkspacePolicy.js';
export default class SupportRoom extends TenantLiveComponent {
  static key = 'support-room'; static view = 'live.enterprise.support-room'; static explicitActions = true;
  static actions = { send: action().auth().can('support.message').middleware(EnforceWorkspacePolicy).validate(([message]) => typeof message === 'string' && message.trim().length > 0) };
  static shouldPersist = true; static persistScope = 'room'; static persistKey = 'rawnode:live:enterprise:support'; static persistFields = ['messages'];
  static shouldBroadcast = true; static broadcastFields = ['messages'];
  async mount(props = {}) { const tenantId = this.tenantId(props); this.room = `tenant.${tenantId}.support`; await super.mount({ tenantId, messages: [] }); }
  send(message) { const userId = this.ctx?.userHash || 'authenticated-user'; this.state.messages.push({ id: `msg-${Date.now()}`, userId, message: String(message).trim().slice(0, 1000), at: new Date().toISOString() }); this.state.messages = this.state.messages.slice(-100); }
}
