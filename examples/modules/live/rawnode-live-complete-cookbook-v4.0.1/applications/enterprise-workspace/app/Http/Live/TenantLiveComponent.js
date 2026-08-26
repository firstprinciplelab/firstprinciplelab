'use strict';
import { LiveComponent } from '#live';
export default class TenantLiveComponent extends LiveComponent {
  tenantId(props = {}) {
    const value = this.ctx?.tenantId || props.tenantId;
    const tenantId = value == null ? '' : String(value).trim();
    if (!tenantId) throw Object.assign(new Error('Tenant context required.'), { code: 'LIVE_TENANT_REQUIRED', status: 403 });
    return tenantId;
  }
  tenantRoom(suffix) { return `tenant.${this.state.tenantId}.${String(suffix).replace(/[^A-Za-z0-9._-]/g, '_')}`; }
  service(key, required = true) {
    const value = this.app?.resolve?.(key) ?? null;
    if (!value && required) throw Object.assign(new Error(`Required service is unavailable: ${key}`), { code: 'LIVE_SERVICE_UNAVAILABLE', status: 503 });
    return value;
  }
}
