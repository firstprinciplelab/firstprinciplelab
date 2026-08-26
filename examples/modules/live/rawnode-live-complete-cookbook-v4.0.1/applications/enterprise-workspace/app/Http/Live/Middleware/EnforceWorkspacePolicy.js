'use strict';
export class EnforceWorkspacePolicy {
  async handle(context, next) {
    const user = context.identity?.user || context.connection?.meta?.user || null;
    const tenantId = String(context.identity?.tenantId || context.component?.ctx?.tenantId || '');
    if (!user) throw Object.assign(new Error('Authentication required.'), { code: 'LIVE_AUTH_REQUIRED', status: 401 });
    if (!tenantId) throw Object.assign(new Error('Tenant context required.'), { code: 'LIVE_TENANT_REQUIRED', status: 403 });
    const definition = context.component?.constructor?.actions?.[context.action] || null;
    if (definition?.ability) {
      const access = context.app?.resolve?.('access');
      const allowed = await access?.can?.(user, definition.ability, context.component, { tenantId, action: context.action });
      if (allowed !== true) throw Object.assign(new Error('Ability denied.'), { code: 'LIVE_ABILITY_DENIED', status: 403 });
    }
    return await next();
  }
}
export default EnforceWorkspacePolicy;
