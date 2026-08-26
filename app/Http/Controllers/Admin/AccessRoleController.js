// app/Http/Controllers/Admin/AccessRoleController.js

import { ObjectId } from '#rawmongo';
import { User } from '#models/User.js';

const DEFAULT_GUARD = process.env.ACCESS_GUARD || process.env.AUTH_GUARD || 'web';
const DEFAULT_ROLE_ICONS = Object.freeze({
  'super-admin': 'tabler-shield-lock',
  admin: 'tabler-crown',
  manager: 'tabler-briefcase',
  staff: 'tabler-cash-register',
  employee: 'tabler-cash-register',
  customer: 'tabler-user',
});

function primitiveString(value, fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return String(value);

  try {
    if (typeof value.toHexString === 'function') return value.toHexString();
  } catch {}

  try {
    if (typeof value.$oid === 'string') return value.$oid;
  } catch {}

  try {
    if (typeof value.oid === 'string') return value.oid;
  } catch {}

  try {
    const bytes = value.id || value.bytes || value.buffer;
    if (bytes && typeof bytes !== 'string') {
      const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      if (buf.length) return buf.toString('hex');
    }
  } catch {}

  try {
    const text = value.toString?.();
    if (text && text !== '[object Object]') return text;
  } catch {}

  try {
    return JSON.stringify(value) || fallback;
  } catch {}

  return fallback;
}

function clean(value) {
  return primitiveString(value, '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

function normalizeRoleName(value) {
  return lower(value)
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9.*{}-]+/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizePermissionName(value) {
  return lower(value)
    .replace(/[\s:]+/g, '.')
    .replace(/[^a-z0-9_.*{}.-]+/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === 1 || value === 0) return Boolean(value);
  const text = lower(value);
  if (!text) return fallback;
  if (['1', 'true', 'yes', 'on', 'checked', 'enabled'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', 'unchecked', 'disabled'].includes(text)) return false;
  return fallback;
}

function arrayOf(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === '') return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // comma fallback below
    }
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [value];
}

function uniqueNormalized(items, normalizer) {
  return Array.from(new Set(arrayOf(items).map(normalizer).filter(Boolean))).sort();
}

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
}

function queryValue(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const value = req.input(key, undefined);
    if (value !== undefined) return value;
  }
  try {
    const rawUrl = req?.url || req?.originalUrl || '';
    if (rawUrl && rawUrl.includes('?')) {
      const parsed = new URL(rawUrl, 'http://rawnode.local');
      if (parsed.searchParams.has(key)) return parsed.searchParams.get(key);
    }
  } catch {}
  return fallback;
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function objectIdString(value) {
  return primitiveString(value, '');
}

function roleObjectId(row) {
  return objectIdString(row?._id ?? row?.id ?? '');
}

function roleRouteId(row) {
  return normalizeRoleName(row?.name || row?.role || row?.slug || roleObjectId(row));
}

function roleLookupFilter(id, guard = DEFAULT_GUARD) {
  const value = clean(id);
  if (!value) return null;

  if (ObjectId?.isValid?.(value)) return { _id: new ObjectId(value) };

  const name = normalizeRoleName(value);
  if (!name) return null;

  return { name, guard: clean(guard) || DEFAULT_GUARD };
}

function dateLabel(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function roleDisplayName(name) {
  const role = normalizeRoleName(name);
  if (role === 'super-admin') return 'Super Admin';
  return role
    .split('-')
    .map((part) => part ? part[0].toUpperCase() + part.slice(1) : '')
    .join(' ');
}

function permissionGroup(name, fallback = 'general') {
  const cleanName = normalizePermissionName(name);
  return cleanName.split('.')[0] || fallback;
}

function publicPermission(row) {
  const name = normalizePermissionName(row?.name || row?.permission || '');
  const group = row?.group || permissionGroup(name);
  return {
    id: name,
    name,
    slug: row?.slug || name,
    guard: row?.guard || DEFAULT_GUARD,
    group,
    description: row?.description || '',
    system: row?.system === true,
  };
}

function publicRole(row, assignedPermissions = [], userCount = 0, sampleUsers = []) {
  const name = normalizeRoleName(row?.name || row?.role || '');
  const permissions = uniqueNormalized(assignedPermissions, normalizePermissionName);
  const groupMap = new Map();

  for (const permission of permissions) {
    const group = permissionGroup(permission);
    if (!groupMap.has(group)) groupMap.set(group, []);
    groupMap.get(group).push(permission);
  }

  const permissionGroups = Array.from(groupMap.entries()).map(([group, items]) => ({
    group,
    label: roleDisplayName(group),
    permissions: items.sort(),
    count: items.length,
  })).sort((a, b) => a.group.localeCompare(b.group));

  return {
    id: roleRouteId(row),
    _id: roleObjectId(row),
    object_id: roleObjectId(row),
    name,
    title: roleDisplayName(name),
    slug: row?.slug || name,
    guard: row?.guard || DEFAULT_GUARD,
    description: row?.description || '',
    parents: Array.isArray(row?.parents) ? row.parents.map(normalizeRoleName).filter(Boolean) : [],
    permissions,
    permission_count: permissions.length,
    permission_groups: permissionGroups,
    users_count: Number(userCount || 0),
    users_label: `${Number(userCount || 0).toLocaleString()} ${Number(userCount || 0) === 1 ? 'user' : 'users'}`,
    sample_users: sampleUsers,
    icon: row?.metadata?.icon || DEFAULT_ROLE_ICONS[name] || 'tabler-user-cog',
    system: row?.system === true,
    core: row?.system === true,
    created_date: dateLabel(row?.created_at || row?.createdAt),
    created_at: row?.created_at || row?.createdAt || null,
    updated_at: row?.updated_at || row?.updatedAt || null,
  };
}

function publicUserRoleRow(user, assignedRoles = []) {
  const json = user?.toJSON?.() || user || {};
  const id = primitiveString(json._id ?? json.id ?? user?.get?.('_id') ?? user?.get?.('id'), '');
  const firstName = clean(json.first_name ?? user?.get?.('first_name'));
  const lastName = clean(json.last_name ?? user?.get?.('last_name'));
  const fullName = clean(json.fullName ?? json.name ?? `${firstName} ${lastName}`) || clean(json.username) || clean(json.email) || 'Unknown User';
  const role = normalizeRoleName(json.role ?? user?.get?.('role') ?? assignedRoles[0] ?? 'customer');
  const roles = uniqueNormalized([...assignedRoles, role], normalizeRoleName);

  return {
    id,
    full_name: fullName,
    name: fullName,
    username: clean(json.username),
    email: clean(json.email),
    phone: clean(json.phone),
    role,
    roles,
    status: clean(json.status || 'active'),
    verified: !!(json.email_verified_at || json.isEmailVerified),
  };
}

async function repositoryFind(repo, filter = {}, options = {}) {
  if (!repo) return [];
  if (typeof repo.find === 'function') return repo.find(filter, options);
  return [];
}

async function repositoryFirst(repo, filter = {}, options = {}) {
  if (!repo) return null;
  if (typeof repo.first === 'function') return repo.first(filter, options);
  const rows = await repositoryFind(repo, filter, options);
  return rows[0] || null;
}

async function repositoryUpdateOne(repo, filter, patch, options = {}) {
  if (!repo || typeof repo.updateOne !== 'function') throw new Error('Access role repository does not support updateOne().');
  return repo.updateOne(filter, patch, options);
}

async function repositoryArchive(repo, filter) {
  if (!repo || typeof repo.archive !== 'function') throw new Error('Access role repository does not support archive().');
  return repo.archive(filter);
}

export default class AccessRoleController {
  static properties = ['access'];

  constructor(access = null) {
    this.access = access || globalThis.RawNodeAccess || null;
  }

  accessManager(req = null) {
    if (this.access) return this.access;
    try {
      return req?.app?.resolve?.('access') || req?.raw?.app?.resolve?.('access') || globalThis.RawNodeAccess || null;
    } catch {
      return globalThis.RawNodeAccess || null;
    }
  }

  repos(req = null) {
    const access = this.accessManager(req);
    if (!access) throw Object.assign(new Error('RawNode Access manager is not available.'), { statusCode: 500 });

    return {
      access,
      roles: access.roles,
      permissions: access.permissions,
      assignments: access.assignments,
      rolePermissions: access.assignments?.rolePermissions || null,
      modelRoles: access.assignments?.modelRoles || null,
    };
  }

  async index(req, res) {
    return res.render('app-access-roles');
  }

  async datatable(req, res) {
    try {
      const { roles, permissions, rolePermissions, modelRoles } = this.repos(req);
      const search = lower(queryValue(req, 'search', ''));
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;

      let roleRows = await repositoryFind(roles, { guard, deleted_at: null });
      const permissionRows = await repositoryFind(permissions, { guard, deleted_at: null });
      const rolePermRows = await repositoryFind(rolePermissions, { guard, deleted_at: null });
      const modelRoleRows = await repositoryFind(modelRoles, { guard, deleted_at: null });

      if (search) {
        roleRows = roleRows.filter((row) => [row.name, row.description]
          .some((value) => lower(value).includes(search)));
      }

      const permissionsByRole = new Map();
      for (const row of rolePermRows) {
        const role = normalizeRoleName(row.role_name || row.role || '');
        const permission = normalizePermissionName(row.permission_name || row.permission || row.name || '');
        if (!role || !permission) continue;
        if (!permissionsByRole.has(role)) permissionsByRole.set(role, new Set());
        permissionsByRole.get(role).add(permission);
      }

      const usersByRole = new Map();
      for (const row of modelRoleRows) {
        const role = normalizeRoleName(row.role_name || row.role || '');
        if (!role) continue;
        if (!usersByRole.has(role)) usersByRole.set(role, new Set());
        usersByRole.get(role).add(primitiveString(row.model_id, ''));
      }

      let users = [];
      try {
        users = await User.query().get();
      } catch {
        users = [];
      }

      const sampleUsersByRole = new Map();
      for (const user of users) {
        const userJson = user?.toJSON?.() || user || {};
        const id = primitiveString(userJson._id ?? userJson.id ?? user?.get?.('_id') ?? '', '');
        const directRole = normalizeRoleName(userJson.role ?? user?.get?.('role') ?? '');
        const assignedRows = modelRoleRows.filter((row) => primitiveString(row.model_id, '') === id);
        const roleNames = uniqueNormalized([...assignedRows.map((row) => row.role_name), directRole], normalizeRoleName);
        for (const role of roleNames) {
          if (!role) continue;
          if (!usersByRole.has(role)) usersByRole.set(role, new Set());
          usersByRole.get(role).add(id || clean(userJson.email));
          if (!sampleUsersByRole.has(role)) sampleUsersByRole.set(role, []);
          if (sampleUsersByRole.get(role).length < 5) sampleUsersByRole.get(role).push(publicUserRoleRow(user, roleNames));
        }
      }

      const data = roleRows.map((row) => {
        const name = normalizeRoleName(row.name);
        return publicRole(
          row,
          Array.from(permissionsByRole.get(name) || []),
          usersByRole.get(name)?.size || 0,
          sampleUsersByRole.get(name) || []
        );
      }).sort((a, b) => {
        const order = ['super-admin', 'admin', 'manager', 'staff', 'customer'];
        const ai = order.indexOf(a.name);
        const bi = order.indexOf(b.name);
        if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        return a.name.localeCompare(b.name);
      });

      const permissionsList = permissionRows.map(publicPermission).sort((a, b) => a.name.localeCompare(b.name));
      const usersTotal = Array.from(new Set(modelRoleRows.map((row) => primitiveString(row.model_id, '')).filter(Boolean))).length;

      return res.json({
        ok: true,
        data,
        roles: data,
        permissions: permissionsList,
        recordsTotal: data.length,
        recordsFiltered: data.length,
        summary: {
          total: data.length,
          system: data.filter((role) => role.system).length,
          custom: data.filter((role) => !role.system).length,
          assignedUsers: usersTotal,
          permissions: permissionsList.length,
        },
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Could not load roles.',
      });
    }
  }

  async permissions(req, res) {
    try {
      const { permissions } = this.repos(req);
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const rows = await repositoryFind(permissions, { guard, deleted_at: null });
      const data = rows.map(publicPermission).sort((a, b) => a.name.localeCompare(b.name));

      const groups = new Map();
      for (const permission of data) {
        const group = permission.group || permissionGroup(permission.name);
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(permission);
      }

      return res.json({
        ok: true,
        data,
        permissions: data,
        groups: Array.from(groups.entries()).map(([group, items]) => ({ group, label: roleDisplayName(group), permissions: items })),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load permissions.' });
    }
  }

  async users(req, res) {
    try {
      const { modelRoles } = this.repos(req);
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const roleFilter = normalizeRoleName(queryValue(req, 'role', ''));
      const modelRoleRows = await repositoryFind(modelRoles, { guard, deleted_at: null });

      const assigned = new Map();
      for (const row of modelRoleRows) {
        const modelId = primitiveString(row.model_id, '');
        const role = normalizeRoleName(row.role_name || '');
        if (!modelId || !role) continue;
        if (!assigned.has(modelId)) assigned.set(modelId, new Set());
        assigned.get(modelId).add(role);
      }

      let users = [];
      try {
        users = await User.query().get();
      } catch {
        users = [];
      }

      let data = users.map((user) => {
        const json = user?.toJSON?.() || user || {};
        const id = primitiveString(json._id ?? json.id ?? user?.get?.('_id') ?? '', '');
        return publicUserRoleRow(user, Array.from(assigned.get(id) || []));
      });

      if (roleFilter) data = data.filter((user) => user.roles.includes(roleFilter) || user.role === roleFilter);

      return res.json({ ok: true, data, users: data, recordsTotal: data.length, recordsFiltered: data.length });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load role users.' });
    }
  }

  async show(req, res) {
    try {
      const { roles, rolePermissions, modelRoles } = this.repos(req);
      const id = paramValue(req, 'id');
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const filter = roleLookupFilter(id, guard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Role id is required.' });

      const role = await repositoryFirst(roles, { ...filter, deleted_at: null });
      if (!role) return res.status(404).json({ ok: false, message: 'Role not found.' });

      const roleName = normalizeRoleName(role.name);
      const rolePermRows = await repositoryFind(rolePermissions, { guard, role_name: roleName, deleted_at: null });
      const modelRows = await repositoryFind(modelRoles, { guard, role_name: roleName, deleted_at: null });
      const permissionNames = rolePermRows.map((row) => row.permission_name).filter(Boolean);
      const sampleUsers = [];

      try {
        const users = await User.query().get();
        const ids = new Set(modelRows.map((row) => primitiveString(row.model_id, '')).filter(Boolean));
        for (const user of users) {
          const json = user?.toJSON?.() || user || {};
          const userId = primitiveString(json._id ?? json.id ?? user?.get?.('_id') ?? '', '');
          const directRole = normalizeRoleName(json.role ?? user?.get?.('role') ?? '');
          if (ids.has(userId) || directRole === roleName) {
            sampleUsers.push(publicUserRoleRow(user, [roleName]));
            if (sampleUsers.length >= 5) break;
          }
        }
      } catch {
        // ignore sample users
      }

      return res.json({
        ok: true,
        role: publicRole(role, permissionNames, modelRows.length, sampleUsers),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load role.' });
    }
  }

  async store(req, res) {
    try {
      const { access, roles } = this.repos(req);
      const body = req.body || Object.create(null);
      const guard = clean(bodyValue(body, 'guard')) || DEFAULT_GUARD;
      const name = normalizeRoleName(bodyValue(body, 'name', 'role', 'modalRoleName'));
      const description = clean(bodyValue(body, 'description'));
      const parents = uniqueNormalized(bodyValue(body, 'parents'), normalizeRoleName);
      const permissions = uniqueNormalized(bodyValue(body, 'permissions', 'assigned_permissions'), normalizePermissionName);
      const system = bool(bodyValue(body, 'system'), false);

      if (!name) return res.status(422).json({ ok: false, message: 'Role name is required.', errors: { name: 'Role name is required.' } });

      const role = await roles.create({ name, guard, description, parents, system });
      await this.syncRolePermissions(access, name, permissions, { guard });

      const saved = await roles.findByName?.(name, guard) || role;

      return res.status(201).json({
        ok: true,
        message: 'Role created successfully.',
        role: publicRole(saved, permissions),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not create role.' });
    }
  }

  async update(req, res) {
    try {
      const { access, roles } = this.repos(req);
      const id = paramValue(req, 'id');
      const body = req.body || Object.create(null);
      const requestGuard = clean(queryValue(req, 'guard', bodyValue(body, 'guard', DEFAULT_GUARD))) || DEFAULT_GUARD;
      const filter = roleLookupFilter(id, requestGuard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Role id is required.' });

      const existing = await repositoryFirst(roles, { ...filter, deleted_at: null });
      if (!existing) return res.status(404).json({ ok: false, message: 'Role not found.' });

      const existingName = normalizeRoleName(existing.name);
      const desiredName = normalizeRoleName(bodyValue(body, 'name', 'role', 'modalRoleName', existingName));
      if (desiredName && desiredName !== existingName) {
        return res.status(422).json({
          ok: false,
          message: 'Role names are immutable after creation. Create a new role if you need a different name.',
          errors: { name: 'Role names cannot be changed.' },
        });
      }

      const description = clean(bodyValue(body, 'description', existing.description || ''));
      const parents = uniqueNormalized(bodyValue(body, 'parents', existing.parents || []), normalizeRoleName);
      const permissions = uniqueNormalized(bodyValue(body, 'permissions', 'assigned_permissions'), normalizePermissionName);
      const system = existing.system === true ? true : bool(bodyValue(body, 'system', existing.system), false);

      await repositoryUpdateOne(roles, { name: existingName, guard: existing.guard || requestGuard, deleted_at: null }, {
        $set: {
          description,
          parents,
          system,
          metadata: {
            ...(existing.metadata || {}),
            updated_from: 'app-access-roles',
          },
        },
      });

      await this.syncRolePermissions(access, existingName, permissions, { guard: existing.guard || requestGuard });
      const saved = await repositoryFirst(roles, { name: existingName, guard: existing.guard || requestGuard, deleted_at: null }) || existing;

      return res.json({ ok: true, message: 'Role updated successfully.', role: publicRole(saved, permissions) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update role.' });
    }
  }

  async destroy(req, res) {
    try {
      const { access, roles, rolePermissions, modelRoles } = this.repos(req);
      const id = paramValue(req, 'id');
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const force = bool(queryValue(req, 'force', false), false);
      const filter = roleLookupFilter(id, guard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Role id is required.' });

      const role = await repositoryFirst(roles, { ...filter, deleted_at: null });
      if (!role) return res.status(404).json({ ok: false, message: 'Role not found.' });
      if (role.system === true && !force) return res.status(409).json({ ok: false, message: 'System roles require force=1 before deletion.' });

      const roleName = normalizeRoleName(role.name);
      await repositoryArchive(roles, { name: roleName, guard: role.guard || guard, deleted_at: null });
      await repositoryArchive(rolePermissions, { role_name: roleName, guard: role.guard || guard, deleted_at: null });
      await repositoryArchive(modelRoles, { role_name: roleName, guard: role.guard || guard, deleted_at: null });
      await access.invalidateRole?.(roleName);

      return res.json({ ok: true, deleted: true, message: 'Role deleted successfully.', role: publicRole(role) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not delete role.' });
    }
  }

  async syncRolePermissions(access, roleName, permissions = [], options = {}) {
    const normalizedRole = normalizeRoleName(roleName);
    const guard = clean(options.guard || DEFAULT_GUARD) || DEFAULT_GUARD;
    const assignments = access.assignments;
    const currentRows = await repositoryFind(assignments.rolePermissions, { role_name: normalizedRole, guard, deleted_at: null });
    const desired = new Set(uniqueNormalized(permissions, normalizePermissionName));
    const current = new Set(currentRows.map((row) => normalizePermissionName(row.permission_name)).filter(Boolean));

    for (const permission of current) {
      if (!desired.has(permission)) {
        await assignments.revokePermissionFromRole(normalizedRole, permission, { guard });
      }
    }

    for (const permission of desired) {
      await access.permissions.create({ name: permission, guard, group: permissionGroup(permission) });
      await assignments.givePermissionToRole(normalizedRole, permission, { guard, effect: 'allow' });
    }

    await access.invalidateRole?.(normalizedRole);
  }
}

export { AccessRoleController };