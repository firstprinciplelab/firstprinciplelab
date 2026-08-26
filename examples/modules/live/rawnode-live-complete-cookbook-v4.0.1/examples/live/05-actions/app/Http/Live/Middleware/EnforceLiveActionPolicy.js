'use strict';
export async function EnforceLiveActionPolicy(ctx) {
  const definition = ctx.component.constructor.actions?.[ctx.action];
  if (!definition) return true;
  if (definition.requiresAuth && !ctx.identity?.userHash) throw Object.assign(new Error('Authentication required.'), { code: 'LIVE_AUTH_REQUIRED', status: 401 });
  if (definition.ability) {
    const access = ctx.app?.resolve?.('access');
    const user = ctx.connection?.meta?.authenticatedUser || null;
    if (!access || !(await access.can(user, definition.ability, ctx.component, { tenantId: ctx.identity?.tenantId, operationId: ctx.operationId }))) {
      throw Object.assign(new Error('This Live action is unauthorized.'), { code: 'LIVE_ACTION_DENIED', status: 403 });
    }
  }
  if (definition.rate) {
    const limiter = ctx.app?.resolve?.('live.rateLimiter');
    if (limiter && !(await limiter.attempt(`${ctx.identity?.userHash || 'guest'}:${ctx.name}:${ctx.action}`, definition.rate))) {
      throw Object.assign(new Error('Live action rate limit exceeded.'), { code: 'LIVE_ACTION_RATE_LIMITED', status: 429, retryable: true });
    }
  }
  return true;
}
export default EnforceLiveActionPolicy;
