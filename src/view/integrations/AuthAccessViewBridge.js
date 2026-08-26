'use strict';

// src/view/integrations/AuthAccessViewBridge.js
// RawNode View ⇄ Auth/Access bridge.
// Zero dependencies. Additive only. Safe when auth/access are not registered.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const normalized = String(value).trim();
  return normalized.length ? normalized : undefined;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = false) {
  const value = envString(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function asArray(value) {
  if (value == null || value === false) return [];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return Array.from(value);
  return [value];
}

function splitList(value) {
  const out = [];
  for (const item of asArray(value)) {
    if (item == null) continue;
    const chunks = String(item)
      .split(/[|,]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
    out.push(...chunks);
  }
  return Array.from(new Set(out));
}

function normalizeRole(value) {
  return String(value ?? '')
    .trim()
    .replace(/_/g, '-')
    .replace(/\s+/g, '-')
    .toLowerCase();
}

function normalizePermission(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '.')
    .toLowerCase();
}

function deepGet(object, key, fallback = undefined) {
  if (!object || typeof key !== 'string' || key.length === 0) return fallback;
  const parts = key.split('.');
  let cursor = object;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function userValue(user, key, fallback = undefined) {
  if (!user || !key) return fallback;

  try {
    if (typeof user.get === 'function') {
      const value = user.get(key);
      if (value !== undefined) return value;
    }
  } catch {}

  try {
    if (typeof user.getAttribute === 'function') {
      const value = user.getAttribute(key);
      if (value !== undefined) return value;
    }
  } catch {}

  return deepGet(user, key, fallback);
}

function userId(user) {
  return userValue(user, 'id') ??
    userValue(user, '_id') ??
    userValue(user, 'sub') ??
    userValue(user, 'user_id') ??
    null;
}

function userIsVerified(user) {
  if (!user) return false;
  try {
    if (typeof user.hasVerifiedEmail === 'function') return !!user.hasVerifiedEmail();
    if (typeof user.isEmailVerified === 'function') return !!user.isEmailVerified();
  } catch {}
  const virtual = userValue(user, 'isEmailVerified', undefined);
  if (typeof virtual === 'boolean') return virtual;
  return userValue(user, 'email_verified_at', null) != null;
}

function directUserRoles(user) {
  const roles = new Set();

  const one = userValue(user, 'role', '');
  if (one) roles.add(normalizeRole(one));

  const many = userValue(user, 'roles', []);
  for (const item of asArray(many)) {
    if (typeof item === 'string') roles.add(normalizeRole(item));
    else roles.add(normalizeRole(item?.name ?? item?.role ?? item?.role_name));
  }

  const accessRoles = userValue(user, 'access.roles', []);
  for (const item of asArray(accessRoles)) {
    if (typeof item === 'string') roles.add(normalizeRole(item));
    else roles.add(normalizeRole(item?.name ?? item?.role ?? item?.role_name));
  }

  return Array.from(roles).filter(Boolean);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  try {
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  return fallback;
}

function resolveFirst(app, keys, fallback = null) {
  for (const key of keys) {
    const value = safeResolve(app, key, undefined);
    if (value !== undefined && value !== null) return value;
  }
  return fallback;
}

function dispatch(app, eventName, payload = {}) {
  try {
    const events = safeResolve(app, 'events', null);
    if (events && typeof events.dispatch === 'function') return events.dispatch(eventName, payload);
    if (events && typeof events.emit === 'function') return events.emit(eventName, payload);
  } catch {}
  return undefined;
}

function currentRequest(app) {
  return resolveFirst(app, ['request', 'http.request', 'rawnode.request'], null);
}

function currentResponse(app) {
  return resolveFirst(app, ['response', 'http.response', 'rawnode.response'], null);
}

function normalizeContext(app, context = null) {
  const source = context && typeof context === 'object' ? context : {};
  const req = source.req || source.request || currentRequest(app);
  const res = source.res || source.response || currentResponse(app);

  return {
    ...source,
    req,
    request: req,
    res,
    response: res,
    session: source.session || req?.session || null,
    tenantId: source.tenantId ?? source.tenant_id ?? req?.tenantId ?? req?.tenant_id ?? req?.tenant?.id ?? null,
    teamId: source.teamId ?? source.team_id ?? req?.teamId ?? req?.team_id ?? req?.team?.id ?? null,
  };
}


async function maybeCall(value, ...args) {
  if (typeof value === 'function') return await value(...args);
  return value;
}

async function resolveCurrentUser(app, context = null) {
  const ctx = normalizeContext(app, context);

  if (ctx.user !== undefined) return await maybeCall(ctx.user);
  if (ctx.actor !== undefined) return await maybeCall(ctx.actor);

  const req = ctx.req;

  const requestContext = ctx.authContext
    || req?.authContext
    || safeResolve(app, 'auth.context', null);
  if (requestContext && typeof requestContext.user === 'function') {
    try {
      const user = await requestContext.user(ctx.guard || ctx.guardName || null);
      return user || null;
    } catch {}
  }

  if (req?.user !== undefined && req.user !== null) {
    return req.user;
  }

  if (typeof req?.authUser === 'function') {
    try {
      const user = await req.authUser(ctx.guard || ctx.guardName || null);
      return user || null;
    } catch {}
  }

  if (typeof req?.auth?.user === 'function') {
    try {
      const user = await req.auth.user();
      return user || null;
    } catch {}
  }

  const direct = req?.session?.user ?? req?.session?.auth?.user ?? ctx.res?.locals?.user ?? null;
  if (direct !== null && direct !== undefined && typeof direct !== 'function') {
    const user = await maybeCall(direct);
    return user || null;
  }

  const auth = authManager(app);
  if (auth && typeof auth.user === 'function') {
    try {
      const user = await auth.user(ctx, ctx.guard || ctx.guardName || null);
      return user || null;
    } catch {}
  }

  const guard = safeResolve(app, 'auth.guard', null);
  if (guard && typeof guard.user === 'function') {
    try {
      const user = await guard.user();
      return user || null;
    } catch {}
  }

  return null;
}


function roleFallbackEnabled() {
  return envBool('VIEW_ACCESS_ROLE_FALLBACK', envBool('ACCESS_USER_ROLE_FALLBACK', true));
}

function hasDirectUserRole(access, user, required) {
  if (!roleFallbackEnabled()) return false;
  const roles = directUserRoles(user);
  if (!roles.length) return false;
  if (roles.includes('super-admin')) return true;

  const requiredRoles = splitList(required).map(normalizeRole).filter(Boolean);
  for (const role of requiredRoles) {
    if (roles.includes(role)) return true;
    try {
      if (access?.hierarchy && typeof access.hierarchy.has === 'function' && access.hierarchy.has(roles, role)) return true;
    } catch {}
  }

  return false;
}

function resolveBridgeSettings(app, options = {}) {
  const accessConfig = safeResolve(app, 'access.config', null) || safeResolve(app, 'config', null)?.get?.('access') || {};
  const superRole =
    options.superAdminRole ||
    envString('VIEW_SUPER_ADMIN_ROLE') ||
    envString('ACCESS_SUPER_ADMIN_ROLE') ||
    accessConfig?.superAdmin?.role ||
    'super-admin';

  const adminRoles = splitList(
    options.adminRoles ||
    envString('VIEW_ADMIN_ROLES') ||
    envString('ACCESS_ADMIN_ROLES') ||
    accessConfig?.admin?.roles ||
    [superRole, 'admin']
  );

  const staffRoles = splitList(
    options.staffRoles ||
    envString('VIEW_STAFF_ROLES') ||
    accessConfig?.staff?.roles ||
    ['staff', 'employee', 'manager', 'admin', superRole]
  );

  const adminPermissions = splitList(
    options.adminPermissions ||
    envString('VIEW_ADMIN_PERMISSIONS') ||
    envString('ACCESS_ADMIN_PERMISSIONS') ||
    accessConfig?.admin?.permissions ||
    accessConfig?.admin?.permission ||
    'admin.access'
  );

  const superPermission =
    options.superAdminPermission ||
    envString('VIEW_SUPER_ADMIN_PERMISSION') ||
    envString('ACCESS_SUPER_ADMIN_PERMISSION') ||
    accessConfig?.superAdmin?.permission ||
    'system.**';

  return {
    enabled: options.enabled ?? envBool('VIEW_AUTH_ACCESS', true),
    helpers: options.helpers ?? envBool('VIEW_AUTH_HELPERS', true),
    directives: options.directives ?? envBool('VIEW_AUTH_DIRECTIVES', true),
    composer: options.composer ?? envBool('VIEW_AUTH_COMPOSER', true),
    defaultGuard: options.defaultGuard || envString('VIEW_AUTH_GUARD') || envString('AUTH_GUARD') || accessConfig?.defaults?.guard || 'web',
    superAdminRole: normalizeRole(superRole),
    superAdminPermission: normalizePermission(superPermission),
    adminRoles: adminRoles.map(normalizeRole).filter(Boolean),
    adminPermissions: adminPermissions.map(normalizePermission).filter(Boolean),
    staffRoles: staffRoles.map(normalizeRole).filter(Boolean),
    staffPermissions: splitList(options.staffPermissions || envString('VIEW_STAFF_PERMISSIONS')).map(normalizePermission),
  };
}

function parseAbilityList(value) {
  if (Array.isArray(value)) return value.map(normalizePermission).filter(Boolean);
  return splitList(value).map(normalizePermission).filter(Boolean);
}

function parseRoleList(value) {
  if (Array.isArray(value)) return value.map(normalizeRole).filter(Boolean);
  return splitList(value).map(normalizeRole).filter(Boolean);
}

function accessManager(app) {
  return safeResolve(app, 'access', null) || safeResolve(app, 'access.manager', null);
}

function authManager(app) {
  return safeResolve(app, 'auth', null) || safeResolve(app, 'auth.manager', null);
}

function coerceContextWithUser(app, context, user) {
  const ctx = normalizeContext(app, context);
  if (user !== undefined && user !== null) {
    ctx.user = user;
    ctx.actor = user;
  }
  return ctx;
}

function createBridgeApi(app, settings) {
  async function user(guard = null, context = {}) {
    const ctx = normalizeContext(app, context);
    if (guard) ctx.guard = guard;
    return await resolveCurrentUser(app, ctx);
  }

  async function id(guard = null, context = {}) {
    return userId(await user(guard, context));
  }

  async function check(guard = null, context = {}) {
    if (guard && typeof guard === 'object') {
      context = guard;
      guard = null;
    }
    return !!(await user(guard, context));
  }

  async function guest(guard = null, context = {}) {
    return !(await check(guard, context));
  }

  async function remembered(guard = null, context = {}) {
    if (guard && typeof guard === 'object') {
      context = guard;
      guard = null;
    }
    const ctx = normalizeContext(app, context);
    if (guard) ctx.guard = guard;
    const requestContext = ctx.authContext || ctx.req?.authContext || safeResolve(app, 'auth.context', null);
    if (requestContext && typeof requestContext.user === 'function') {
      try {
        await requestContext.user(guard || null);
        return !!requestContext.viaRemember?.(guard || null);
      } catch {}
    }
    const auth = authManager(app);
    if (auth && typeof auth.viaRemember === 'function') {
      try { return !!(await auth.viaRemember(ctx, guard || null)); } catch {}
    }
    return false;
  }

  async function verified(guard = null, context = {}) {
    if (guard && typeof guard === 'object') {
      context = guard;
      guard = null;
    }
    return userIsVerified(await user(guard, context));
  }

  async function unverified(guard = null, context = {}) {
    const current = await user(guard && typeof guard === 'object' ? null : guard, guard && typeof guard === 'object' ? guard : context);
    return !!current && !userIsVerified(current);
  }

  async function can(ability, subject = null, context = {}) {
    if (!ability) return false;
    const ctx = normalizeContext(app, context);
    const actor = await resolveCurrentUser(app, ctx);
    if (!actor) return false;

    const abilityName = normalizePermission(ability);
    const access = accessManager(app);
    if (access && typeof access.can === 'function') {
      try { return !!(await access.can(actor, abilityName, subject, coerceContextWithUser(app, ctx, actor))); } catch {}
    }

    const auth = authManager(app);
    if (auth && typeof auth.can === 'function') {
      try { return !!(await auth.can(coerceContextWithUser(app, ctx, actor), abilityName, subject)); } catch {}
    }

    try {
      const guard = auth?.guard?.(ctx.guard || settings.defaultGuard, ctx);
      if (guard && typeof guard.can === 'function') return !!(await guard.can(abilityName, subject));
    } catch {}

    return false;
  }

  async function cannot(ability, subject = null, context = {}) {
    return !(await can(ability, subject, context));
  }

  async function canAny(abilities, subject = null, context = {}) {
    for (const ability of parseAbilityList(abilities)) {
      if (await can(ability, subject, context)) return true;
    }
    return false;
  }

  async function canAll(abilities, subject = null, context = {}) {
    const list = parseAbilityList(abilities);
    if (!list.length) return false;
    for (const ability of list) {
      if (!(await can(ability, subject, context))) return false;
    }
    return true;
  }

  async function hasRole(role, context = {}) {
    const actor = await resolveCurrentUser(app, context);
    if (!actor) return false;
    const roles = parseRoleList(role);
    if (!roles.length) return false;

    const access = accessManager(app);
    if (access && typeof access.hasAnyRole === 'function') {
      try {
        if (await access.hasAnyRole(actor, roles, coerceContextWithUser(app, context, actor))) return true;
      } catch {}
    }

    if (access && typeof access.hasRole === 'function') {
      for (const entry of roles) {
        try { if (await access.hasRole(actor, entry, coerceContextWithUser(app, context, actor))) return true; } catch {}
      }
    }

    return hasDirectUserRole(access, actor, roles);
  }

  async function hasAnyRole(roles, context = {}) {
    return await hasRole(roles, context);
  }

  async function hasAllRoles(roles, context = {}) {
    const actor = await resolveCurrentUser(app, context);
    if (!actor) return false;
    const list = parseRoleList(roles);
    if (!list.length) return false;

    const access = accessManager(app);
    if (access && typeof access.hasAllRoles === 'function') {
      try {
        if (await access.hasAllRoles(actor, list, coerceContextWithUser(app, context, actor))) return true;
      } catch {}
    }

    for (const role of list) {
      if (!(await hasRole(role, context))) return false;
    }
    return true;
  }

  async function hasPermission(permission, subject = null, context = {}) {
    return await can(permission, subject, context);
  }

  async function superAdmin(guard = null, context = {}) {
    const ctx = normalizeContext(app, typeof guard === 'object' ? guard : context);
    if (typeof guard === 'string' && guard) ctx.guard = guard;
    if (await hasRole(settings.superAdminRole, ctx)) return true;
    return await can(settings.superAdminPermission, null, ctx);
  }

  async function admin(guard = null, context = {}) {
    const ctx = normalizeContext(app, typeof guard === 'object' ? guard : context);
    if (typeof guard === 'string' && guard) ctx.guard = guard;
    if (await superAdmin(ctx)) return true;
    if (await hasAnyRole(settings.adminRoles, ctx)) return true;
    return await canAny(settings.adminPermissions, null, ctx);
  }

  async function staff(guard = null, context = {}) {
    const ctx = normalizeContext(app, typeof guard === 'object' ? guard : context);
    if (typeof guard === 'string' && guard) ctx.guard = guard;
    if (await admin(ctx)) return true;
    if (await hasAnyRole(settings.staffRoles, ctx)) return true;
    return settings.staffPermissions.length ? await canAny(settings.staffPermissions, null, ctx) : false;
  }

  async function activeWhenCan(ability, className = 'active', fallback = '', subject = null, context = {}) {
    return (await can(ability, subject, context)) ? className : fallback;
  }

  async function activeWhenRole(role, className = 'active', fallback = '', context = {}) {
    return (await hasRole(role, context)) ? className : fallback;
  }

  function auth(guard = null, context = {}) {
    const ctx = normalizeContext(app, typeof guard === 'object' ? guard : context);
    if (typeof guard === 'string' && guard) ctx.guard = guard;
    return {
      guard: ctx.guard || settings.defaultGuard,
      user: () => user(null, ctx),
      id: () => id(null, ctx),
      check: () => check(null, ctx),
      guest: () => guest(null, ctx),
      remembered: () => remembered(null, ctx),
      viaRemember: () => remembered(null, ctx),
      verified: () => verified(null, ctx),
      unverified: () => unverified(null, ctx),
      can: (ability, subject = null, extra = {}) => can(ability, subject, { ...ctx, ...(extra || {}) }),
      cannot: (ability, subject = null, extra = {}) => cannot(ability, subject, { ...ctx, ...(extra || {}) }),
      role: (role, extra = {}) => hasRole(role, { ...ctx, ...(extra || {}) }),
      hasRole: (role, extra = {}) => hasRole(role, { ...ctx, ...(extra || {}) }),
      admin: (extra = {}) => admin({ ...ctx, ...(extra || {}) }),
      staff: (extra = {}) => staff({ ...ctx, ...(extra || {}) }),
      superAdmin: (extra = {}) => superAdmin({ ...ctx, ...(extra || {}) }),
    };
  }

  return {
    auth,
    user,
    id,
    check,
    guest,
    remembered,
    viaRemember: remembered,
    verified,
    unverified,
    can,
    cannot,
    canAny,
    canAll,
    hasRole,
    hasAnyRole,
    hasAllRoles,
    hasPermission,
    hasPermissionTo: hasPermission,
    permission: hasPermission,
    admin,
    staff,
    superAdmin,
    activeWhenCan,
    activeWhenRole,
  };
}

function directiveCall(name, args) {
  const value = String(args || '').trim();
  return value ? `data.${name}(${value})` : `data.${name}()`;
}

function conditionDirective(name) {
  return (args) => `if (await ${directiveCall(name, args)}) {`;
}

function elseConditionDirective(name) {
  return (args) => `} else if (await ${directiveCall(name, args)}) {`;
}

function notConditionDirective(name) {
  return (args) => `if (!(await ${directiveCall(name, args)})) {`;
}

function elseNotConditionDirective(name) {
  return (args) => `} else if (!(await ${directiveCall(name, args)})) {`;
}

function registerHelpers(view, api) {
  view.helper({
    // Public helpers
    auth: api.auth,
    auth_user: api.user,
    authUser: api.user,
    auth_id: api.id,
    authId: api.id,
    auth_check: api.check,
    authCheck: api.check,
    authenticated: api.check,
    auth_guest: api.guest,
    authGuest: api.guest,
    guest: api.guest,
    remembered: api.remembered,
    via_remember: api.remembered,
    viaRemember: api.remembered,
    verified: api.verified,
    unverified: api.unverified,

    can: api.can,
    cannot: api.cannot,
    can_any: api.canAny,
    canAny: api.canAny,
    can_all: api.canAll,
    canAll: api.canAll,
    permission: api.permission,
    has_permission: api.hasPermission,
    hasPermission: api.hasPermission,
    hasPermissionTo: api.hasPermissionTo,

    role: api.hasRole,
    has_role: api.hasRole,
    hasRole: api.hasRole,
    has_any_role: api.hasAnyRole,
    hasAnyRole: api.hasAnyRole,
    has_all_roles: api.hasAllRoles,
    hasAllRoles: api.hasAllRoles,

    staff: api.staff,
    admin: api.admin,
    super_admin: api.superAdmin,
    superAdmin: api.superAdmin,

    active_when_can: api.activeWhenCan,
    activeWhenCan: api.activeWhenCan,
    active_when_role: api.activeWhenRole,
    activeWhenRole: api.activeWhenRole,

    // Internal helpers used by directives. Prefix avoids normal app data collisions.
    __rnAuthCheck: api.check,
    __rnAuthGuest: api.guest,
    __rnRemembered: api.remembered,
    __rnVerified: api.verified,
    __rnUnverified: api.unverified,
    __rnCan: api.can,
    __rnCannot: api.cannot,
    __rnCanAny: api.canAny,
    __rnCanAll: api.canAll,
    __rnRole: api.hasRole,
    __rnAnyRole: api.hasAnyRole,
    __rnAllRoles: api.hasAllRoles,
    __rnPermission: api.hasPermission,
    __rnStaff: api.staff,
    __rnAdmin: api.admin,
    __rnSuperAdmin: api.superAdmin,
  });
}

function registerDirectives(view) {
  view.directives({
    auth: conditionDirective('__rnAuthCheck'),
    elseauth: elseConditionDirective('__rnAuthCheck'),
    endauth: () => `}`,

    guest: conditionDirective('__rnAuthGuest'),
    elseguest: elseConditionDirective('__rnAuthGuest'),
    endguest: () => `}`,

    remembered: conditionDirective('__rnRemembered'),
    viaremember: conditionDirective('__rnRemembered'),
    viaRemember: conditionDirective('__rnRemembered'),
    elseremembered: elseConditionDirective('__rnRemembered'),
    elseRemembered: elseConditionDirective('__rnRemembered'),
    endremembered: () => `}`,
    endRemembered: () => `}`,
    endviaremember: () => `}`,
    endViaRemember: () => `}`,

    verified: conditionDirective('__rnVerified'),
    elseverified: elseConditionDirective('__rnVerified'),
    elseVerified: elseConditionDirective('__rnVerified'),
    endverified: () => `}`,
    endVerified: () => `}`,

    unverified: conditionDirective('__rnUnverified'),
    elseunverified: elseConditionDirective('__rnUnverified'),
    elseUnverified: elseConditionDirective('__rnUnverified'),
    endunverified: () => `}`,
    endUnverified: () => `}`,

    can: conditionDirective('__rnCan'),
    elsecan: elseConditionDirective('__rnCan'),
    endcan: () => `}`,

    cannot: conditionDirective('__rnCannot'),
    elsecannot: elseConditionDirective('__rnCannot'),
    endcannot: () => `}`,

    canany: conditionDirective('__rnCanAny'),
    canAny: conditionDirective('__rnCanAny'),
    elsecanany: elseConditionDirective('__rnCanAny'),
    elseCanAny: elseConditionDirective('__rnCanAny'),
    endcanany: () => `}`,
    endCanAny: () => `}`,

    canall: conditionDirective('__rnCanAll'),
    canAll: conditionDirective('__rnCanAll'),
    elsecanall: elseConditionDirective('__rnCanAll'),
    elseCanAll: elseConditionDirective('__rnCanAll'),
    endcanall: () => `}`,
    endCanAll: () => `}`,

    role: conditionDirective('__rnRole'),
    hasrole: conditionDirective('__rnRole'),
    hasRole: conditionDirective('__rnRole'),
    elserole: elseConditionDirective('__rnRole'),
    elseRole: elseConditionDirective('__rnRole'),
    endrole: () => `}`,
    endhasrole: () => `}`,
    endHasRole: () => `}`,

    hasanyrole: conditionDirective('__rnAnyRole'),
    hasAnyRole: conditionDirective('__rnAnyRole'),
    elsehasanyrole: elseConditionDirective('__rnAnyRole'),
    elseHasAnyRole: elseConditionDirective('__rnAnyRole'),
    endhasanyrole: () => `}`,
    endHasAnyRole: () => `}`,

    hasallroles: conditionDirective('__rnAllRoles'),
    hasAllRoles: conditionDirective('__rnAllRoles'),
    elsehasallroles: elseConditionDirective('__rnAllRoles'),
    elseHasAllRoles: elseConditionDirective('__rnAllRoles'),
    endhasallroles: () => `}`,
    endHasAllRoles: () => `}`,

    permission: conditionDirective('__rnPermission'),
    haspermission: conditionDirective('__rnPermission'),
    hasPermission: conditionDirective('__rnPermission'),
    elsepermission: elseConditionDirective('__rnPermission'),
    elsePermission: elseConditionDirective('__rnPermission'),
    endpermission: () => `}`,
    endhaspermission: () => `}`,
    endHasPermission: () => `}`,

    staff: conditionDirective('__rnStaff'),
    elsestaff: elseConditionDirective('__rnStaff'),
    elseStaff: elseConditionDirective('__rnStaff'),
    endstaff: () => `}`,
    endStaff: () => `}`,

    admin: conditionDirective('__rnAdmin'),
    elseadmin: elseConditionDirective('__rnAdmin'),
    elseAdmin: elseConditionDirective('__rnAdmin'),
    endadmin: () => `}`,
    endAdmin: () => `}`,

    superadmin: conditionDirective('__rnSuperAdmin'),
    superAdmin: conditionDirective('__rnSuperAdmin'),
    elsesuperadmin: elseConditionDirective('__rnSuperAdmin'),
    elseSuperAdmin: elseConditionDirective('__rnSuperAdmin'),
    endsuperadmin: () => `}`,
    endSuperAdmin: () => `}`,

    // Convenience inverse forms.
    unlesscan: notConditionDirective('__rnCan'),
    elseunlesscan: elseNotConditionDirective('__rnCan'),
    endunlesscan: () => `}`,
  });
}

function registerComposer(view, app, api, settings) {
  view.composer('*', async ({ data = {} } = {}) => {
    const ctx = normalizeContext(app, { guard: settings.defaultGuard });
    const requestContext = ctx.req?.authContext || safeResolve(app, 'auth.context', null);
    let snapshot = null;
    if (requestContext && typeof requestContext.snapshot === 'function') {
      try { snapshot = await requestContext.snapshot({ guard: settings.defaultGuard, safe: true }); } catch {}
    }

    const explicitUser = data?.user
      ?? data?.auth?.user
      ?? data?.__auth?.user
      ?? data?.$user
      ?? undefined;
    const actor = explicitUser !== undefined
      ? await maybeCall(explicitUser)
      : await resolveCurrentUser(app, ctx);
    const selectedGuard = snapshot?.guard || data?.auth?.guard || ctx.req?.guard || settings.defaultGuard;
    const authState = api.auth(selectedGuard, { ...ctx, user: actor, authContext: requestContext });
    const authenticated = typeof data?.auth?.check === 'boolean'
      ? data.auth.check
      : (snapshot?.check ?? !!actor);

    const authView = {
      ...(data?.auth && typeof data.auth === 'object' ? data.auth : {}),
      user: actor,
      id: snapshot?.id ?? userId(actor),
      check: authenticated,
      guest: !authenticated,
      guard: selectedGuard,
      viaRemember: snapshot?.viaRemember ?? data?.auth?.viaRemember ?? false,
      remembered: snapshot?.viaRemember ?? data?.auth?.viaRemember ?? false,
      verified: userIsVerified(actor),
      unverified: !!actor && !userIsVerified(actor),
      resolved: snapshot?.resolved ?? data?.auth?.resolved ?? !!requestContext,
      contextId: snapshot?.contextId || requestContext?.contextId || null,
      tenantId: snapshot?.tenantId ?? data?.auth?.tenantId ?? ctx.tenantId ?? null,
      teamId: snapshot?.teamId ?? data?.auth?.teamId ?? ctx.teamId ?? null,
      context: requestContext || null,
      userFor: (guard = null) => api.user(guard, { ...ctx, authContext: requestContext }),
      idFor: (guard = null) => api.id(guard, { ...ctx, authContext: requestContext }),
      checkFor: (guard = null) => api.check(guard, { ...ctx, authContext: requestContext }),
      guestFor: (guard = null) => api.guest(guard, { ...ctx, authContext: requestContext }),
      rememberedFor: (guard = null) => api.remembered(guard, { ...ctx, authContext: requestContext }),
      verifiedFor: (guard = null) => api.verified(guard, { ...ctx, authContext: requestContext }),
      can: authState.can,
      cannot: authState.cannot,
      role: authState.role,
      hasRole: authState.hasRole,
      admin: authState.admin,
      staff: authState.staff,
      superAdmin: authState.superAdmin,
    };

    const accessView = {
      enabled: !!accessManager(app),
      manager: accessManager(app),
      can: (ability, subject = null, extra = {}) => api.can(ability, subject, { ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      cannot: (ability, subject = null, extra = {}) => api.cannot(ability, subject, { ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      role: (role, extra = {}) => api.hasRole(role, { ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      hasRole: (role, extra = {}) => api.hasRole(role, { ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      permission: (permission, subject = null, extra = {}) => api.hasPermission(permission, subject, { ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      admin: (extra = {}) => api.admin({ ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      staff: (extra = {}) => api.staff({ ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
      superAdmin: (extra = {}) => api.superAdmin({ ...ctx, ...(extra || {}), user: actor, authContext: requestContext }),
    };

    // `$foo` template syntax is normalized by the compiler to `data.foo`.
    // Publish both spellings so legacy runtime consumers and compiled RNV
    // expressions resolve to the same canonical request-scoped values.
    return {
      user: data?.user ?? actor,
      auth: authView,
      __auth: authView,
      access: accessView,
      $user: data?.$user ?? actor,
      $auth: authView,
      $access: accessView,
    };
  }, { priority: -900 });
}

/**
 * Register Auth/Access helpers, directives, and request-scope composer values.
 *
 * @param {any} view RawView instance.
 * @param {any} app RawNode application/container.
 * @param {object} options Optional bridge settings.
 * @returns {{enabled:boolean, helpers:boolean, directives:boolean, composer:boolean, settings:object}}
 */
export function registerAuthAccessViewFeatures(view, app, options = {}) {
  const settings = resolveBridgeSettings(app, options);
  if (!settings.enabled || !view) return { enabled: false, helpers: false, directives: false, composer: false, settings };

  const api = createBridgeApi(app, settings);

  if (settings.helpers && typeof view.helper === 'function') registerHelpers(view, api);
  if (settings.directives && typeof view.directives === 'function') registerDirectives(view);
  if (settings.composer && typeof view.composer === 'function') registerComposer(view, app, api, settings);

  dispatch(app, 'view:auth-access:registered', {
    helpers: !!settings.helpers,
    directives: !!settings.directives,
    composer: !!settings.composer,
    adminRoles: settings.adminRoles,
    staffRoles: settings.staffRoles,
    superAdminRole: settings.superAdminRole,
  });

  return { enabled: true, helpers: !!settings.helpers, directives: !!settings.directives, composer: !!settings.composer, settings };
}

export default registerAuthAccessViewFeatures;
