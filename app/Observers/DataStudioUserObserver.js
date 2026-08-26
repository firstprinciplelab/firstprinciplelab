'use strict';
export default class DataStudioUserObserver {
  async created(user, context = {}) { await context.events?.dispatch?.('data-studio-user:created', { id: user.id, tenantId: user.tenant_id }); }
  async updated(user, context = {}) { await context.events?.dispatch?.('data-studio-user:updated', { id: user.id, changes: user.getChanges?.() || {} }); }
}
