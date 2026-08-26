// app/Http/Controllers/Admin/AccessPermissionController.js

import { ObjectId } from '#rawmongo';

const DEFAULT_GUARD = process.env.ACCESS_GUARD || process.env.AUTH_GUARD || 'web';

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

function normalizePermissionName(value) {
  return lower(value)
    .replace(/[\s:]+/g, '.')
    .replace(/[^a-z0-9_.*{}.-]+/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

function normalizeRoleName(value) {
  return lower(value)
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9.*{}-]+/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === 1 || value === 0) return Boolean(value);
  const text = lower(value);
  if (!text) return fallback;
  return ['1', 'true', 'yes', 'on', 'checked', 'enabled'].includes(text);
}

function arrayOf(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === '') return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through
    }
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [value];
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
  return fallback;
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function objectIdString(value) {
  return primitiveString(value, '');
}

function permissionObjectId(row) {
  return objectIdString(row?._id ?? row?.id ?? '');
}

function permissionRouteId(row) {
  // Use the permission name as the route id. It is unique per guard, stable,
  // readable, and avoids BSON/ObjectId JSON serialization differences between
  // RawMongo/BSON/browser DataTables.
  return normalizePermissionName(row?.name || row?.permission || row?.slug || permissionObjectId(row));
}

function permissionLookupFilter(id, guard = DEFAULT_GUARD) {
  const value = clean(id);
  if (!value) return null;

  if (ObjectId?.isValid?.(value)) {
    return { _id: new ObjectId(value) };
  }

  const name = normalizePermissionName(value);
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

function publicPermission(row, assignedRoles = []) {
  const name = row?.name || row?.permission || '';
  const group = row?.group || name.split('.')[0] || 'general';

  return {
    id: permissionRouteId(row),
    _id: permissionObjectId(row),
    object_id: permissionObjectId(row),
    name,
    slug: row?.slug || name,
    guard: row?.guard || DEFAULT_GUARD,
    group,
    description: row?.description || '',
    tags: Array.isArray(row?.tags) ? row.tags : [],
    system: row?.system === true,
    core: row?.system === true,
    assigned_to: (assignedRoles || []).map((role) => normalizeRoleName(role)).filter(Boolean),
    assignedTo: (assignedRoles || []).map((role) => normalizeRoleName(role)).filter(Boolean),
    created_date: dateLabel(row?.created_at || row?.createdAt || row?.created_at_text),
    created_at: row?.created_at || row?.createdAt || null,
    updated_at: row?.updated_at || row?.updatedAt || null,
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
  if (!repo || typeof repo.updateOne !== 'function') {
    throw new Error('Access permission repository does not support updateOne().');
  }
  return repo.updateOne(filter, patch, options);
}

async function repositoryArchive(repo, filter) {
  if (!repo || typeof repo.archive !== 'function') {
    throw new Error('Access permission repository does not support archive().');
  }
  return repo.archive(filter);
}

export default class AccessPermissionController {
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
      permissions: access.permissions,
      roles: access.roles,
      assignments: access.assignments,
      rolePermissions: access.assignments?.rolePermissions || null,
    };
  }

  async index(req, res) {
    return res.render('app-access-permission');
  }

  async datatable(req, res) {
    try {
      const { permissions, roles, rolePermissions } = this.repos(req);
      const search = lower(queryValue(req, 'search', ''));
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const group = lower(queryValue(req, 'group', ''));

      let rows = await repositoryFind(permissions, { guard, deleted_at: null });
      const allRolePerms = await repositoryFind(rolePermissions, { guard, deleted_at: null });
      const allRoles = await repositoryFind(roles, { guard, deleted_at: null });
      const roleNameSet = new Set(allRoles.map((role) => normalizeRoleName(role.name)).filter(Boolean));

      const assignedMap = new Map();
      for (const assignment of allRolePerms) {
        const permissionName = normalizePermissionName(assignment.permission_name || assignment.permission || assignment.name);
        const roleName = normalizeRoleName(assignment.role_name || assignment.role || '');
        if (!permissionName || !roleName) continue;
        if (!roleNameSet.has(roleName)) roleNameSet.add(roleName);
        if (!assignedMap.has(permissionName)) assignedMap.set(permissionName, new Set());
        assignedMap.get(permissionName).add(roleName);
      }

      if (group) rows = rows.filter((row) => lower(row.group || row.name?.split('.')[0] || '') === group);
      if (search) {
        rows = rows.filter((row) => [row.name, row.group, row.description]
          .some((value) => lower(value).includes(search)));
      }

      const data = rows.map((row) => {
        const permissionName = normalizePermissionName(row.name);
        const assigned = Array.from(assignedMap.get(permissionName) || []).sort();
        return publicPermission(row, assigned);
      });

      const groups = Array.from(new Set(data.map((row) => row.group).filter(Boolean))).sort();
      const summary = {
        total: data.length,
        system: data.filter((row) => row.system).length,
        custom: data.filter((row) => !row.system).length,
        assigned: data.filter((row) => row.assigned_to.length > 0).length,
        groups: groups.length,
        roles: Array.from(roleNameSet).sort(),
      };

      return res.json({
        ok: true,
        data,
        permissions: data,
        recordsTotal: data.length,
        recordsFiltered: data.length,
        summary,
        groups,
        roles: summary.roles,
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Could not load permissions.',
      });
    }
  }

  async roles(req, res) {
    try {
      const { roles } = this.repos(req);
      const rows = await repositoryFind(roles, { guard: DEFAULT_GUARD, deleted_at: null });
      return res.json({
        ok: true,
        roles: rows.map((row) => ({
          id: String(row._id || row.id || row.name),
          name: row.name,
          label: row.name,
          guard: row.guard || DEFAULT_GUARD,
          system: row.system === true,
        })),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load roles.' });
    }
  }

  async show(req, res) {
    try {
      const { permissions, rolePermissions } = this.repos(req);
      const id = paramValue(req, 'id');
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const filter = permissionLookupFilter(id, guard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Permission id is required.' });

      const permission = await repositoryFirst(permissions, { ...filter, deleted_at: null });
      if (!permission) return res.status(404).json({ ok: false, message: 'Permission not found.' });

      const assigned = await repositoryFind(rolePermissions, {
        permission_name: normalizePermissionName(permission.name),
        guard: permission.guard || DEFAULT_GUARD,
        deleted_at: null,
      });

      const row = publicPermission(permission, assigned.map((item) => normalizeRoleName(item.role_name)).filter(Boolean));
      return res.json({ ok: true, permission: row, data: row });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load permission.' });
    }
  }

  async store(req, res) {
    try {
      const { access, permissions } = this.repos(req);
      const body = req.body || Object.create(null);
      const name = normalizePermissionName(bodyValue(body, 'name', 'permission', 'modalPermissionName'));
      const guard = clean(bodyValue(body, 'guard')) || DEFAULT_GUARD;
      const assignedTo = arrayOf(bodyValue(body, 'assigned_to', 'assignedTo', 'roles')).map(normalizeRoleName).filter(Boolean);

      if (!name) {
        return res.status(422).json({ ok: false, message: 'Permission name is required.', errors: { name: 'Permission name is required.' } });
      }

      const permission = await permissions.create({
        name,
        guard,
        description: clean(bodyValue(body, 'description')),
        group: clean(bodyValue(body, 'group')) || name.split('.')[0] || null,
        system: bool(bodyValue(body, 'system', 'core', 'corePermission'), false),
        tags: arrayOf(bodyValue(body, 'tags')),
        metadata: { source: 'admin-ui' },
      });

      await this.syncRoleAssignments(access, name, assignedTo, { guard });
      await this.invalidate(access, name, assignedTo);

      const saved = await repositoryFirst(permissions, { name, guard, deleted_at: null }) || permission;

      return res.status(201).json({
        ok: true,
        message: 'Permission created successfully.',
        permission: publicPermission(saved, assignedTo),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not create permission.' });
    }
  }

  async update(req, res) {
    try {
      const { access, permissions } = this.repos(req);
      const id = paramValue(req, 'id');
      const requestGuard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const filter = permissionLookupFilter(id, requestGuard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Permission id is required.' });

      const existing = await repositoryFirst(permissions, { ...filter, deleted_at: null });
      if (!existing) return res.status(404).json({ ok: false, message: 'Permission not found.' });

      const body = req.body || Object.create(null);
      const oldName = normalizePermissionName(existing.name);
      const nextName = normalizePermissionName(bodyValue(body, 'name', 'permission', 'editPermissionName') || oldName);
      const guard = clean(bodyValue(body, 'guard')) || existing.guard || DEFAULT_GUARD;
      const assignedTo = arrayOf(bodyValue(body, 'assigned_to', 'assignedTo', 'roles')).map(normalizeRoleName).filter(Boolean);

      if (!nextName) return res.status(422).json({ ok: false, message: 'Permission name is required.' });

      await repositoryUpdateOne(permissions, filter, {
        $set: {
          name: nextName,
          slug: nextName,
          guard,
          description: clean(bodyValue(body, 'description')),
          group: clean(bodyValue(body, 'group')) || nextName.split('.')[0] || null,
          system: bool(bodyValue(body, 'system', 'core', 'corePermission', 'editCorePermission'), existing.system === true),
          tags: arrayOf(bodyValue(body, 'tags')),
        },
      });

      if (oldName !== nextName && access.assignments?.rolePermissions?.updateOne) {
        await access.assignments.rolePermissions.updateOne(
          { permission_name: oldName, guard, deleted_at: null },
          { $set: { permission_name: nextName } },
          { multi: true }
        ).catch(() => {});
      }

      await this.syncRoleAssignments(access, nextName, assignedTo, { guard });
      await this.invalidate(access, nextName, assignedTo);

      const updated = await repositoryFirst(permissions, { ...filter, deleted_at: null });
      return res.json({
        ok: true,
        message: 'Permission updated successfully.',
        permission: publicPermission(updated, assignedTo),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update permission.' });
    }
  }

  async destroy(req, res) {
    try {
      const { access, permissions, rolePermissions } = this.repos(req);
      const id = paramValue(req, 'id');
      const guard = clean(queryValue(req, 'guard', DEFAULT_GUARD)) || DEFAULT_GUARD;
      const filter = permissionLookupFilter(id, guard);
      if (!filter) return res.status(422).json({ ok: false, message: 'Permission id is required.' });

      const permission = await repositoryFirst(permissions, { ...filter, deleted_at: null });
      if (!permission) return res.status(404).json({ ok: false, message: 'Permission not found.' });
      if (permission.system === true && !bool(queryValue(req, 'force', false), false)) {
        return res.status(409).json({ ok: false, message: 'System permissions require force=1 before deletion.' });
      }

      const name = normalizePermissionName(permission.name);
      await repositoryArchive(permissions, filter);
      if (rolePermissions?.archive) {
        await rolePermissions.archive({ permission_name: name, guard: permission.guard || DEFAULT_GUARD, deleted_at: null }).catch(() => {});
      }
      await this.invalidate(access, name, []);

      return res.json({ ok: true, message: 'Permission deleted successfully.', deleted: true, id });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not delete permission.' });
    }
  }

  async syncRoleAssignments(access, permissionName, desiredRoles, options = {}) {
    if (!access?.assignments) return;

    const guard = options.guard || DEFAULT_GUARD;
    const desired = new Set(desiredRoles.map(normalizeRoleName).filter(Boolean));
    const current = await repositoryFind(access.assignments.rolePermissions, {
      permission_name: normalizePermissionName(permissionName),
      guard,
      deleted_at: null,
    });

    for (const row of current) {
      const role = normalizeRoleName(row.role_name);
      if (!desired.has(role)) {
        await access.assignments.revokePermissionFromRole(role, permissionName, { guard }).catch(() => {});
      }
    }

    for (const role of desired) {
      await access.roles?.create?.({ name: role, guard }).catch(() => null);
      await access.assignments.givePermissionToRole(role, permissionName, { guard });
    }
  }

  async invalidate(access, permissionName, roles = []) {
    try {
      await access?.invalidatePermission?.(permissionName);
    } catch {
      // ignore
    }

    for (const role of roles || []) {
      try {
        await access?.invalidateRole?.(role);
      } catch {
        // ignore
      }
    }
  }
}

export { AccessPermissionController };