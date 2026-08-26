/**
 * Mama Africa VIP - RawNode Access Roles
 */
'use strict';

(function () {
  const page = document.getElementById('access-roles-page');
  if (!page) return;

  const rolesUrl = page.dataset.rolesUrl || '/admin/access/roles/datatable';
  const usersUrl = page.dataset.usersUrl || '/admin/access/roles/users';
  const permissionsUrl = page.dataset.permissionsUrl || '/admin/access/roles/permissions';
  const storeUrl = page.dataset.storeUrl || '/admin/access/roles';
  const showUrlTemplate = page.dataset.showUrl || '/admin/access/roles/:id';
  const updateUrlTemplate = page.dataset.updateUrl || '/admin/access/roles/:id';
  const deleteUrlTemplate = page.dataset.deleteUrl || '/admin/access/roles/:id';

  const roleCardsEl = document.getElementById('access-role-cards');
  const roleTableEl = document.querySelector('.datatables-users');
  const alertEl = document.getElementById('access-role-alert');
  const formAlertEl = document.getElementById('access-role-form-alert');
  const form = document.getElementById('accessRoleForm') || document.getElementById('addRoleForm');
  const modalEl = document.getElementById('accessRoleModal') || document.getElementById('addRoleModal');
  const modalTitleEl = document.getElementById('accessRoleModalTitle') || modalEl?.querySelector('.role-title');
  const permissionListEl = document.getElementById('access-role-permission-list') || document.getElementById('role-permission-list');
  const selectAllEl = document.getElementById('access-role-select-all') || document.getElementById('selectAll');

  let dtUsers = null;
  let rolesCache = [];
  let permissionsCache = [];
  let editingRoleId = '';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    })[char]);
  }

  function route(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function withCacheBust(url) {
    try {
      const u = new URL(url, window.location.origin);
      u.searchParams.set('_', Date.now().toString(36));
      return u.pathname + u.search;
    } catch {
      return url + (url.includes('?') ? '&' : '?') + '_=' + Date.now().toString(36);
    }
  }

  function showAlert(type, message, target = alertEl) {
    if (!target) return;
    target.innerHTML = `<div class="alert alert-${escapeHtml(type)} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlerts() {
    if (alertEl) alertEl.innerHTML = '';
    if (formAlertEl) formAlertEl.innerHTML = '';
  }

  async function requestJson(url, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    let body = options.body;
    if (body && typeof body !== 'string' && !(body instanceof FormData)) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = JSON.stringify(body);
    }

    const response = await fetch(method === 'GET' ? withCacheBust(url) : url, {
      method,
      headers,
      credentials: 'same-origin',
      cache: method === 'GET' ? 'no-store' : 'default',
      body,
    });

    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 240) };

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Request failed with ${response.status}`), {
        response,
        result,
      });
    }

    return result;
  }

  function roleTitle(roleName) {
    const role = String(roleName || '').trim();
    if (!role) return '';
    if (role === 'super-admin') return 'Super Admin';
    return role.split('-').map((part) => part ? part[0].toUpperCase() + part.slice(1) : '').join(' ');
  }

  function roleTone(roleName) {
    const role = String(roleName || '').toLowerCase();
    if (role === 'super-admin') return 'primary';
    if (role === 'admin') return 'danger';
    if (role === 'manager') return 'warning';
    if (role === 'staff' || role === 'employee') return 'success';
    if (role === 'customer') return 'info';
    return 'secondary';
  }

  function permissionGroup(permission) {
    return String(permission || '').split('.')[0] || 'general';
  }

  function iconForRole(role) {
    return role.icon || {
      'super-admin': 'tabler-shield-lock',
      admin: 'tabler-crown',
      manager: 'tabler-briefcase',
      staff: 'tabler-cash-register',
      employee: 'tabler-cash-register',
      customer: 'tabler-user',
    }[role.name] || 'tabler-user-cog';
  }

  function renderAvatarGroup(users = []) {
    if (!users.length) {
      return `<li class="avatar"><span class="avatar-initial rounded-circle bg-label-secondary">0</span></li>`;
    }

    const visible = users.slice(0, 4).map((user) => {
      const name = user.full_name || user.name || user.email || 'User';
      const initials = String(name).match(/\b\w/g)?.slice(0, 2).join('').toUpperCase() || 'U';
      return `<li class="avatar pull-up" title="${escapeHtml(name)}">
        <span class="avatar-initial rounded-circle bg-label-${roleTone(user.role)}">${escapeHtml(initials)}</span>
      </li>`;
    }).join('');

    const more = users.length > 4
      ? `<li class="avatar"><span class="avatar-initial rounded-circle bg-label-secondary">+${users.length - 4}</span></li>`
      : '';

    return visible + more;
  }

  function renderRoleCards(roles = []) {
    if (!roleCardsEl) return;

    const cards = roles.map((role) => {
      const tone = roleTone(role.name);
      const systemBadge = role.system ? `<span class="badge bg-label-primary ms-2">System</span>` : '';
      const permissionCount = Number(role.permission_count || role.permissions?.length || 0);

      return `<div class="col-xl-4 col-lg-6 col-md-6">
        <div class="card h-100">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-start mb-4 gap-3">
              <div>
                <h6 class="fw-normal mb-2 text-body">${escapeHtml(role.users_label || `${role.users_count || 0} users`)}</h6>
                <ul class="list-unstyled d-flex align-items-center avatar-group mb-0">
                  ${renderAvatarGroup(role.sample_users || [])}
                </ul>
              </div>
              <span class="avatar avatar-lg">
                <span class="avatar-initial rounded bg-label-${tone}">
                  <i class="icon-base ti ${escapeHtml(iconForRole(role))} icon-28px"></i>
                </span>
              </span>
            </div>
            <div class="d-flex justify-content-between align-items-end">
              <div class="role-heading min-w-0">
                <h5 class="mb-1 text-truncate">${escapeHtml(role.title || roleTitle(role.name))}${systemBadge}</h5>
                <small class="text-body-secondary d-block mb-2">${permissionCount.toLocaleString()} permissions</small>
                <a href="javascript:;" class="role-edit-modal btn-edit-role" data-id="${escapeHtml(role.id || role.name)}"><span>Edit Role</span></a>
              </div>
              <div class="dropdown">
                <button type="button" class="btn btn-icon btn-text-secondary rounded-pill dropdown-toggle hide-arrow" data-bs-toggle="dropdown">
                  <i class="icon-base ti tabler-dots-vertical icon-md"></i>
                </button>
                <div class="dropdown-menu dropdown-menu-end">
                  <button type="button" class="dropdown-item btn-edit-role" data-id="${escapeHtml(role.id || role.name)}">Edit</button>
                  <button type="button" class="dropdown-item text-danger btn-delete-role" data-id="${escapeHtml(role.id || role.name)}" data-system="${role.system ? '1' : '0'}">Delete</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    }).join('');

    const addCard = `<div class="col-xl-4 col-lg-6 col-md-6">
      <div class="card h-100">
        <div class="card-body d-flex flex-column justify-content-center align-items-center text-center">
          <span class="avatar avatar-xl mb-4">
            <span class="avatar-initial rounded bg-label-primary"><i class="icon-base ti tabler-plus icon-32px"></i></span>
          </span>
          <h5 class="mb-2">Add New Role</h5>
          <p class="text-body-secondary mb-4">Create a role and assign permissions.</p>
          <button type="button" class="btn btn-primary add-new-role" data-role-add>Add Role</button>
        </div>
      </div>
    </div>`;

    roleCardsEl.innerHTML = cards + addCard;
  }

  function renderRoleBadge(role) {
    return `<span class="badge bg-label-${roleTone(role)} me-1">${escapeHtml(roleTitle(role))}</span>`;
  }

  function initUsersTable(users = []) {
    if (!roleTableEl) return;

    if (dtUsers?.destroy) dtUsers.destroy();
    else if (window.$ && $.fn?.DataTable && $.fn.DataTable.isDataTable?.(roleTableEl)) $(roleTableEl).DataTable().destroy();

    const rows = users.map((user) => ({
      id: user.id,
      full_name: user.full_name || user.name || 'Unknown User',
      email: user.email || '',
      phone: user.phone || '',
      role: user.role || 'customer',
      roles: user.roles || [],
      status: user.status || 'active',
      verified: !!user.verified,
    }));

    if (typeof window.DataTable === 'function') {
      dtUsers = new DataTable(roleTableEl, {
        data: rows,
        columns: [
          { data: 'full_name' },
          { data: 'role' },
          { data: 'phone' },
          { data: 'status' },
        ],
        columnDefs: [
          {
            targets: 0,
            render: function (_data, _type, full) {
              const initials = String(full.full_name || 'U').match(/\b\w/g)?.slice(0, 2).join('').toUpperCase() || 'U';
              return `<div class="d-flex align-items-center">
                <span class="avatar avatar-sm me-3"><span class="avatar-initial rounded-circle bg-label-${roleTone(full.role)}">${escapeHtml(initials)}</span></span>
                <div class="d-flex flex-column">
                  <span class="fw-medium text-heading">${escapeHtml(full.full_name)}</span>
                  <small class="text-body-secondary">${escapeHtml(full.email)}</small>
                </div>
              </div>`;
            },
          },
          {
            targets: 1,
            render: function (_data, _type, full) {
              return (full.roles && full.roles.length ? full.roles : [full.role]).map(renderRoleBadge).join('');
            },
          },
          {
            targets: 3,
            render: function (_data, _type, full) {
              const active = full.status === 'active';
              return `<span class="badge bg-label-${active ? 'success' : 'secondary'}">${escapeHtml(full.status)}</span>`;
            },
          },
        ],
        order: [[0, 'asc']],
        responsive: true,
      });
      return;
    }

    renderUsersFallback(rows);
  }

  function renderUsersFallback(rows) {
    if (!roleTableEl) return;
    roleTableEl.innerHTML = `<thead><tr><th>User</th><th>Role</th><th>Phone</th><th>Status</th></tr></thead><tbody>${rows.map((user) => `
      <tr>
        <td><div class="fw-medium">${escapeHtml(user.full_name)}</div><small>${escapeHtml(user.email)}</small></td>
        <td>${(user.roles && user.roles.length ? user.roles : [user.role]).map(renderRoleBadge).join('')}</td>
        <td>${escapeHtml(user.phone || '')}</td>
        <td><span class="badge bg-label-${user.status === 'active' ? 'success' : 'secondary'}">${escapeHtml(user.status)}</span></td>
      </tr>`).join('')}</tbody>`;
  }

  function fillPermissionList(permissions = [], selected = []) {
    if (!permissionListEl) return;
    permissionsCache = permissions;
    const selectedSet = new Set((selected || []).map(String));
    const groups = new Map();

    for (const permission of permissions) {
      const group = permission.group || permissionGroup(permission.name);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(permission);
    }

    permissionListEl.innerHTML = Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([group, items]) => `
      <div class="mb-4">
        <div class="d-flex align-items-center justify-content-between mb-2">
          <h6 class="mb-0 text-capitalize">${escapeHtml(roleTitle(group))}</h6>
          <small class="text-body-secondary">${items.length} permissions</small>
        </div>
        <div class="row g-2">
          ${items.sort((a, b) => a.name.localeCompare(b.name)).map((permission) => {
            const checked = selectedSet.has(permission.name) ? 'checked' : '';
            return `<div class="col-md-6">
              <label class="form-check border rounded px-3 py-2 w-100 m-0">
                <input class="form-check-input access-role-permission-checkbox me-2" type="checkbox" value="${escapeHtml(permission.name)}" ${checked}>
                <span class="form-check-label">
                  <span class="fw-medium d-block">${escapeHtml(permission.name)}</span>
                  <small class="text-body-secondary">${escapeHtml(permission.description || permission.group || '')}</small>
                </span>
              </label>
            </div>`;
          }).join('')}
        </div>
      </div>
    `).join('') || '<div class="alert alert-warning">No permissions exist yet. Create permissions from Access → Permissions first.</div>';
  }

  async function loadPermissions(selected = []) {
    const result = await requestJson(permissionsUrl, { method: 'GET' });
    fillPermissionList(result.permissions || result.data || [], selected);
  }

  function modalInstance() {
    if (!modalEl) return null;
    const Modal = window.bootstrap?.Modal;
    if (!Modal) return null;
    if (typeof Modal.getOrCreateInstance === 'function') return Modal.getOrCreateInstance(modalEl);
    return new Modal(modalEl);
  }

  function showModal() {
    const instance = modalInstance();
    if (instance?.show) return instance.show();
    if (!modalEl) return;
    modalEl.classList.add('show');
    modalEl.style.display = 'block';
    modalEl.removeAttribute('aria-hidden');
    document.body.classList.add('modal-open');
  }

  function hideModal() {
    const instance = modalInstance();
    if (instance?.hide) return instance.hide();
    if (!modalEl) return;
    modalEl.classList.remove('show');
    modalEl.style.display = 'none';
    modalEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
  }

  function valueOf(selector) {
    return document.querySelector(selector)?.value?.trim() || '';
  }

  function checkedOf(selector) {
    return !!document.querySelector(selector)?.checked;
  }

  function setValue(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.value = value ?? '';
  }

  function setChecked(selector, checked) {
    const el = document.querySelector(selector);
    if (el) el.checked = !!checked;
  }

  function roleFormPayload() {
    const permissions = Array.from(document.querySelectorAll('.access-role-permission-checkbox:checked'))
      .map((checkbox) => checkbox.value)
      .filter(Boolean);

    return {
      name: valueOf('#access-role-name') || valueOf('#modalRoleName'),
      guard: valueOf('#access-role-guard') || 'web',
      description: valueOf('#access-role-description'),
      system: checkedOf('#access-role-system'),
      permissions,
    };
  }

  function resetRoleForm() {
    clearAlerts();
    editingRoleId = '';
    if (form) form.reset();
    setValue('#access-role-id', '');
    setValue('#access-role-name', '');
    setValue('#modalRoleName', '');
    setValue('#access-role-guard', 'web');
    setValue('#access-role-description', '');
    setChecked('#access-role-system', false);
    const nameInput = document.getElementById('access-role-name') || document.getElementById('modalRoleName');
    if (nameInput) nameInput.readOnly = false;
    if (modalTitleEl) modalTitleEl.textContent = 'Add New Role';
    fillPermissionList(permissionsCache, []);
  }

  async function openAddModal() {
    resetRoleForm();
    await loadPermissions([]);
    showModal();
    setTimeout(() => (document.getElementById('access-role-name') || document.getElementById('modalRoleName'))?.focus?.(), 80);
  }

  async function openEditModal(id) {
    id = String(id || '').trim();
    if (!id) return showAlert('danger', 'Role id is missing. Reload the page and try again.');
    clearAlerts();

    const result = await requestJson(route(showUrlTemplate, id), { method: 'GET' });
    const role = result.role || result.data;
    if (!role) throw new Error('Role response did not include a role.');

    editingRoleId = role.id || role.name;
    await loadPermissions(role.permissions || []);

    setValue('#access-role-id', editingRoleId);
    setValue('#access-role-name', role.name || '');
    setValue('#modalRoleName', role.name || '');
    setValue('#access-role-guard', role.guard || 'web');
    setValue('#access-role-description', role.description || '');
    setChecked('#access-role-system', !!role.system);

    const nameInput = document.getElementById('access-role-name') || document.getElementById('modalRoleName');
    if (nameInput) nameInput.readOnly = true;
    if (modalTitleEl) modalTitleEl.textContent = `Edit Role: ${role.title || roleTitle(role.name)}`;

    showModal();
  }

  async function submitRoleForm() {
    const payload = roleFormPayload();
    if (!payload.name) {
      showAlert('danger', 'Role name is required.', formAlertEl);
      return;
    }

    const submit = document.getElementById('btn-save-role') || form?.querySelector('[type="submit"], .data-submit');
    const original = submit?.innerHTML;
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = 'Saving...';
    }

    try {
      const id = editingRoleId || valueOf('#access-role-id');
      const url = id ? route(updateUrlTemplate, id) : storeUrl;
      const method = id ? 'PATCH' : 'POST';
      const result = await requestJson(url, { method, body: payload });
      showAlert('success', result.message || (id ? 'Role updated.' : 'Role created.'));
      hideModal();
      await loadRolesPage();
    } catch (err) {
      console.error('[RawNode Access Roles] save failed:', err.result || err);
      showAlert('danger', err.message || 'Could not save role.', formAlertEl);
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = original;
      }
    }
  }

  async function deleteRole(id, system) {
    id = String(id || '').trim();
    if (!id) return showAlert('danger', 'Role id is missing. Reload the page and try again.');

    const force = system ? confirm('This is a system role. Delete anyway?') : true;
    if (!force) return;

    if (!confirm(`Delete role "${id}"? Users assigned to this role will lose this role assignment.`)) return;

    try {
      await requestJson(route(deleteUrlTemplate, id) + (system ? '?force=1' : ''), { method: 'DELETE' });
      showAlert('success', 'Role deleted.');
      await loadRolesPage();
    } catch (err) {
      console.error('[RawNode Access Roles] delete failed:', err.result || err);
      showAlert('danger', err.message || 'Could not delete role.');
    }
  }

  function bindActions() {
    document.addEventListener('click', function (event) {
      const add = event.target.closest('[data-role-add], .add-new-role');
      if (add) {
        event.preventDefault();
        openAddModal();
        return;
      }

      const edit = event.target.closest('.btn-edit-role, .role-edit-modal');
      if (edit) {
        event.preventDefault();
        openEditModal(edit.dataset.id || edit.dataset.role || '').catch((err) => {
          console.error('[RawNode Access Roles] edit failed:', err.result || err);
          showAlert('danger', err.message || 'Could not load role.');
        });
        return;
      }

      const del = event.target.closest('.btn-delete-role');
      if (del) {
        event.preventDefault();
        deleteRole(del.dataset.id || '', del.dataset.system === '1');
      }
    });

    form?.addEventListener('submit', function (event) {
      event.preventDefault();
      event.stopPropagation();
      submitRoleForm();
    });

    document.getElementById('btn-save-role')?.addEventListener('click', function (event) {
      event.preventDefault();
      submitRoleForm();
    });

    selectAllEl?.addEventListener('change', function (event) {
      document.querySelectorAll('.access-role-permission-checkbox').forEach((checkbox) => {
        checkbox.checked = event.target.checked;
      });
    });
  }

  function updateSummary(summary = {}) {
    const pairs = {
      'access-role-total': summary.total,
      'access-role-system': summary.system,
      'access-role-custom': summary.custom,
      'access-role-assigned-users': summary.assignedUsers,
      'access-role-permissions': summary.permissions,
    };

    for (const [id, value] of Object.entries(pairs)) {
      const el = document.getElementById(id);
      if (el) el.textContent = Number(value || 0).toLocaleString();
    }
  }

  async function loadUsersTable() {
    const result = await requestJson(usersUrl, { method: 'GET' });
    initUsersTable(result.users || result.data || []);
  }

  async function loadRolesPage() {
    try {
      const result = await requestJson(rolesUrl, { method: 'GET' });
      rolesCache = result.roles || result.data || [];
      permissionsCache = result.permissions || [];
      renderRoleCards(rolesCache);
      updateSummary(result.summary || {});
      fillPermissionList(permissionsCache, []);
      await loadUsersTable();
    } catch (err) {
      console.error('[RawNode Access Roles] load failed:', err.result || err);
      showAlert('danger', err.message || 'Could not load roles.');
    }
  }

  function boot() {
    if (page.dataset.accessRolesBooted === '1') return;
    page.dataset.accessRolesBooted = '1';
    bindActions();
    loadRolesPage();
  }

  function scheduleBoot() {
    if (typeof queueMicrotask === 'function') queueMicrotask(boot);
    else setTimeout(boot, 0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
  } else {
    scheduleBoot();
  }

  document.addEventListener('raw:page', scheduleBoot);
  document.addEventListener('raw:updated', scheduleBoot);
})();