"use strict";
export async function EnforceAuthenticatedAccess(ctx) {
    const definition = ctx.component.constructor.actions?.[ctx.action];
    const user = ctx.connection?.meta?.authenticatedUser || ctx.connection?.socket?.request?.user || null;
    if (definition?.requiresAuth && !user)
        throw Object.assign(new Error("Authentication required."), { code: "LIVE_AUTH_REQUIRED", status: 401 });
    if (definition?.ability) {
        const access = ctx.app?.resolve?.("access");
        if (
            !access ||
            !(await access.can(user, definition.ability, ctx.component, {
                tenantId: ctx.identity?.tenantId,
                operationId: ctx.operationId,
            }))
        )
            throw Object.assign(new Error("This action is unauthorized."), { code: "LIVE_ACTION_DENIED", status: 403 });
    }
    return true;
}
export default EnforceAuthenticatedAccess;
