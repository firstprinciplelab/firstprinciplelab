/**
 * Mama Africa VIP - Access Permission List
 */
'use strict';

(function () {
  const page = document.getElementById('access-permission-page');
  const tableEl = document.querySelector('.datatables-permissions');

  if (!page || !tableEl) return;

  const permissionsUrl = page.dataset.permissionsUrl || '/admin/access/permissions/datatable';
  const rolesUrl = page.dataset.rolesUrl || '/admin/access/roles/options';
  const storeUrl = page.dataset.storeUrl || '/admin/access/permissions';
  const showUrlTemplate = page.dataset.showUrl || '/admin/access/permissions/:id';
  const updateUrlTemplate = page.dataset.updateUrl || '/admin/access/permissions/:id';
  const deleteUrlTemplate = page.dataset.deleteUrl || '/admin/access/permissions/:id';

  let dtPermission = null;
  let rolesCache = [];

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    }[ch]));
  }

  function endpoint(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(id));
  }

  function normalizePermissionName(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[\s:]+/g, '.')
      .replace(/[^a-z0-9_.*{}.-]+/g, '')
      .replace(/\.{2,}/g, '.')
      .replace(/^\.+|\.+$/g, '');
  }

  function capitalize(value) {
    return String(value || '')
      .split(/[-_.\s]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function roleBadge(role) {
    const normalized = String(role || '').trim().toLowerCase();
    const badgeClass = {
      'super-admin': 'bg-label-danger',
      admin: 'bg-label-primary',
      manager: 'bg-label-warning',
      staff: 'bg-label-success',
      employee: 'bg-label-success',
      customer: 'bg-label-secondary',
    }[normalized] || 'bg-label-info';

    return `<span class="badge ${badgeClass} me-2 mb-1">${escapeHtml(capitalize(normalized))}</span>`;
  }

  function showAlert(type, message) {
    const alertEl = document.getElementById('access-permission-alert');
    if (!alertEl) return;

    alertEl.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function showFormAlert(targetId, type, message) {
    const el = document.getElementById(targetId);
    if (!el) return;
    el.innerHTML = `<div class="alert alert-${type}" role="alert">${escapeHtml(message || '')}</div>`;
  }

  function clearFormAlerts() {
    ['add-permission-alert', 'edit-permission-alert'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
  }

  async function requestJson(url, options = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    let body = options.body;
    if (body && typeof body === 'object' && !(body instanceof FormData)) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = JSON.stringify(body);
    }

    const response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers,
      body,
    });

    const contentType = response.headers.get('content-type') || '';
    let result = {};
    if (contentType.includes('application/json')) result = await response.json().catch(() => ({}));
    else result = { message: (await response.text().catch(() => '')).slice(0, 300) };

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Request failed with ${response.status}`), { response, result });
    }

    return result;
  }

  function modalInstance(id) {
    const el = document.getElementById(id);
    if (!el || !window.bootstrap?.Modal) return null;
    return window.bootstrap.Modal.getOrCreateInstance(el);
  }

  function openModal(id) {
    const instance = modalInstance(id);
    if (instance) return instance.show();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('show');
    el.style.display = 'block';
    el.removeAttribute('aria-hidden');
    el.setAttribute('aria-modal', 'true');
    document.body.classList.add('modal-open');
  }

  function closeModal(id) {
    const instance = modalInstance(id);
    if (instance) return instance.hide();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('show');
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
    el.removeAttribute('aria-modal');
    document.body.classList.remove('modal-open');
  }

  function selectedRoles(prefix) {
    return Array.from(document.querySelectorAll(`[data-${prefix}-role]:checked`))
      .map((checkbox) => checkbox.value)
      .filter(Boolean);
  }

  function renderRoleCheckboxes(targetId, attrPrefix, selected = []) {
    const target = document.getElementById(targetId);
    if (!target) return;

    const chosen = new Set((selected || []).map((role) => String(role).toLowerCase()));
    const roles = rolesCache.length ? rolesCache : ['super-admin', 'admin', 'staff', 'customer'];

    target.innerHTML = roles.map((role) => {
      const name = typeof role === 'string' ? role : role.name;
      const value = String(name || '').trim().toLowerCase();
      const id = `${targetId}-${value}`.replace(/[^a-z0-9_-]+/g, '-');
      return `<div class="form-check form-check-inline mb-2">
        <input class="form-check-input" type="checkbox" id="${escapeHtml(id)}" value="${escapeHtml(value)}" data-${attrPrefix}-role ${chosen.has(value) ? 'checked' : ''}>
        <label class="form-check-label" for="${escapeHtml(id)}">${escapeHtml(capitalize(value))}</label>
      </div>`;
    }).join('');
  }

  function updateSummary(summary = {}) {
    const map = {
      'permissions-total': summary.total,
      'permissions-system': summary.system,
      'permissions-custom': summary.custom,
      'permissions-assigned': summary.assigned,
    };
    for (const [id, value] of Object.entries(map)) {
      const el = document.getElementById(id);
      if (el) el.textContent = Number(value || 0).toLocaleString();
    }
  }

  async function loadRoles() {
    try {
      const result = await requestJson(rolesUrl, { method: 'GET' });
      rolesCache = result.roles || [];
    } catch (err) {
      console.warn('[Access Permissions] could not load roles:', err.result || err);
      rolesCache = ['super-admin', 'admin', 'staff', 'customer'];
    }
    renderRoleCheckboxes('add-permission-roles', 'add', []);
    renderRoleCheckboxes('edit-permission-roles', 'edit', []);
  }

  function renderPermissionName(row) {
    const group = row.group || String(row.name || '').split('.')[0] || 'general';
    const description = row.description || '';
    return `<div class="d-flex flex-column">
      <span class="text-nowrap text-heading fw-medium">${escapeHtml(row.name || '')}</span>
      <small class="text-muted">${escapeHtml(group)}${description ? ' · ' + escapeHtml(description) : ''}</small>
    </div>`;
  }

  function primitiveId(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (typeof value === 'object') {
      if (typeof value.$oid === 'string') return value.$oid;
      if (typeof value.oid === 'string') return value.oid;
      if (typeof value.toHexString === 'function') {
        try { return value.toHexString(); } catch {}
      }
    }
    try {
      const text = value.toString?.();
      if (text && text !== '[object Object]') return text;
    } catch {}
    return '';
  }

  function routeIdFromRow(row) {
    // Prefer the permission name because the controller now accepts permission
    // names as route ids. This avoids BSON/ObjectId serialization differences.
    return String(row?.id || row?.name || primitiveId(row?._id) || '').trim();
  }

  function renderActions(row) {
    const id = escapeHtml(routeIdFromRow(row));
    const isSystem = row.system === true || row.core === true;
    return `<div class="d-flex align-items-center gap-1">
      <button type="button" class="btn btn-sm btn-icon btn-label-primary btn-edit-permission" data-id="${id}" title="Edit permission">
        <i class="icon-base ti tabler-edit icon-20px"></i>
      </button>
      <button type="button" class="btn btn-sm btn-icon btn-label-danger btn-delete-permission" data-id="${id}" data-system="${isSystem ? '1' : '0'}" title="Delete permission">
        <i class="icon-base ti tabler-trash icon-20px"></i>
      </button>
    </div>`;
  }

  function initTable() {
    if (!tableEl) return;

    if (typeof window.DataTable !== 'function') {
      loadFallbackTable();
      return;
    }

    dtPermission = new DataTable(tableEl, {
      ajax: {
        url: permissionsUrl,
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'Cache-Control': 'no-cache',
        },
        dataSrc: function (json) {
          updateSummary(json.summary || {});
          if (Array.isArray(json.roles)) {
            rolesCache = json.roles;
            renderRoleCheckboxes('add-permission-roles', 'add', []);
          }
          return json.data || json.permissions || [];
        },
        error: function (xhr) {
          let message = 'Could not load permissions.';
          try { message = JSON.parse(xhr.responseText).message || message; } catch {}
          showAlert('danger', message);
        },
      },
      columns: [
        { data: 'id' },
        { data: 'id' },
        { data: 'name' },
        { data: 'assigned_to' },
        { data: 'created_date' },
        { data: 'id' },
      ],
      columnDefs: [
        { className: 'control', orderable: false, searchable: false, responsivePriority: 2, targets: 0, render: () => '' },
        { targets: 1, searchable: false, visible: false },
        { targets: 2, render: (data, type, full) => renderPermissionName(full) },
        {
          targets: 3,
          orderable: false,
          render: (data, type, full) => {
            const assigned = Array.isArray(full.assigned_to) ? full.assigned_to : [];
            return assigned.length ? `<span class="text-nowrap">${assigned.map(roleBadge).join('')}</span>` : '<span class="text-muted">Not assigned</span>';
          },
        },
        { targets: 4, orderable: false, render: (data, type, full) => `<span class="text-nowrap">${escapeHtml(full.created_date || '')}</span>` },
        { targets: -1, searchable: false, title: 'Actions', orderable: false, render: (data, type, full) => renderActions(full) },
      ],
      order: [[2, 'asc']],
      layout: {
        topStart: {
          rowClass: 'row m-3 my-0 justify-content-between',
          features: [{ pageLength: { menu: [10, 25, 50, 100], text: 'Show _MENU_' } }],
        },
        topEnd: {
          features: [
            { search: { placeholder: 'Search Permissions', text: '_INPUT_' } },
            {
              // buttons: [{
              //   text: '<i class="icon-base ti tabler-plus icon-xs me-0 me-sm-2"></i><span class="d-none d-sm-inline-block">Add Permission</span>',
              //   className: 'add-new btn btn-primary btn-open-add-permission',
              //   attr: { type: 'button' },
              //   action: function () { openAddModal(); },
              // }],
            },
          ],
        },
        bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
        bottomEnd: 'paging',
      },
      language: {
        paginate: {
          next: '<i class="icon-base ti tabler-chevron-right scaleX-n1-rtl icon-18px"></i>',
          previous: '<i class="icon-base ti tabler-chevron-left scaleX-n1-rtl icon-18px"></i>',
          first: '<i class="icon-base ti tabler-chevrons-left scaleX-n1-rtl icon-18px"></i>',
          last: '<i class="icon-base ti tabler-chevrons-right scaleX-n1-rtl icon-18px"></i>',
        },
      },
      responsive: true,
    });
  }

  async function loadFallbackTable() {
    try {
      const result = await requestJson(permissionsUrl, { method: 'GET' });
      const rows = result.data || [];
      updateSummary(result.summary || {});
      tableEl.innerHTML = `<thead><tr><th>Name</th><th>Assigned To</th><th>Created Date</th><th>Actions</th></tr></thead><tbody>${rows.map((row) => `
        <tr>
          <td>${renderPermissionName(row)}</td>
          <td>${Array.isArray(row.assigned_to) && row.assigned_to.length ? row.assigned_to.map(roleBadge).join('') : '<span class="text-muted">Not assigned</span>'}</td>
          <td>${escapeHtml(row.created_date || '')}</td>
          <td>${renderActions(row)}</td>
        </tr>`).join('')}</tbody>`;
    } catch (err) {
      showAlert('danger', err.message || 'Could not load permissions.');
    }
  }

  function reloadTable() {
    if (dtPermission?.ajax?.reload) dtPermission.ajax.reload(null, false);
    else loadFallbackTable();
  }

  function openAddModal() {
    clearFormAlerts();
    const form = document.getElementById('addPermissionForm');
    if (form) form.reset();
    renderRoleCheckboxes('add-permission-roles', 'add', []);
    openModal('addPermissionModal');
    setTimeout(() => document.getElementById('modalPermissionName')?.focus?.(), 100);
  }

  async function openEditModal(id) {
    id = String(id || '').trim();
    if (!id) return showAlert('danger', 'Permission id is missing from the table row. Reload the page and try again.');

    clearFormAlerts();
    const result = await requestJson(endpoint(showUrlTemplate, id), { method: 'GET' });
    const permission = result.permission || result.data || {};

    document.getElementById('editPermissionId').value = permission.id || permission._id || id;
    document.getElementById('editPermissionName').value = permission.name || '';
    document.getElementById('editPermissionDescription').value = permission.description || '';
    document.getElementById('editPermissionGroup').value = permission.group || '';
    document.getElementById('editCorePermission').checked = !!(permission.system || permission.core);
    renderRoleCheckboxes('edit-permission-roles', 'edit', permission.assigned_to || []);

    openModal('editPermissionModal');
    setTimeout(() => document.getElementById('editPermissionName')?.focus?.(), 100);
  }

  async function submitAdd() {
    const nameInput = document.getElementById('modalPermissionName');
    const name = normalizePermissionName(nameInput?.value);
    if (!name) return showFormAlert('add-permission-alert', 'danger', 'Permission name is required.');

    const submit = document.getElementById('btn-create-permission');
    const original = submit?.innerHTML;
    if (submit) { submit.disabled = true; submit.innerHTML = 'Creating...'; }

    try {
      const result = await requestJson(storeUrl, {
        method: 'POST',
        body: {
          name,
          description: document.getElementById('modalPermissionDescription')?.value || '',
          group: document.getElementById('modalPermissionGroup')?.value || '',
          system: document.getElementById('corePermission')?.checked || false,
          assigned_to: selectedRoles('add'),
        },
      });
      closeModal('addPermissionModal');
      showAlert('success', result.message || 'Permission created successfully.');
      reloadTable();
    } catch (err) {
      showFormAlert('add-permission-alert', 'danger', err.message || 'Could not create permission.');
    } finally {
      if (submit) { submit.disabled = false; submit.innerHTML = original; }
    }
  }

  async function submitEdit() {
    const id = document.getElementById('editPermissionId')?.value || '';
    const name = normalizePermissionName(document.getElementById('editPermissionName')?.value);
    if (!id) return showFormAlert('edit-permission-alert', 'danger', 'Permission id is missing.');
    if (!name) return showFormAlert('edit-permission-alert', 'danger', 'Permission name is required.');

    const submit = document.getElementById('btn-update-permission');
    const original = submit?.innerHTML;
    if (submit) { submit.disabled = true; submit.innerHTML = 'Updating...'; }

    try {
      const result = await requestJson(endpoint(updateUrlTemplate, id), {
        method: 'PATCH',
        body: {
          name,
          description: document.getElementById('editPermissionDescription')?.value || '',
          group: document.getElementById('editPermissionGroup')?.value || '',
          system: document.getElementById('editCorePermission')?.checked || false,
          assigned_to: selectedRoles('edit'),
        },
      });
      closeModal('editPermissionModal');
      showAlert('success', result.message || 'Permission updated successfully.');
      reloadTable();
    } catch (err) {
      showFormAlert('edit-permission-alert', 'danger', err.message || 'Could not update permission.');
    } finally {
      if (submit) { submit.disabled = false; submit.innerHTML = original; }
    }
  }

  async function deletePermission(id, system) {
    id = String(id || '').trim();
    if (!id) return showAlert('danger', 'Permission id is missing from the table row. Reload the page and try again.');

    const force = system ? confirm('This is a system permission. Delete anyway?') : true;
    if (!force) return;
    if (!confirm('Delete this permission? Existing role assignments for it will be removed.')) return;

    try {
      const url = endpoint(deleteUrlTemplate, id) + (system ? '?force=1' : '');
      const result = await requestJson(url, { method: 'DELETE' });
      showAlert('success', result.message || 'Permission deleted.');
      reloadTable();
    } catch (err) {
      showAlert('danger', err.message || 'Could not delete permission.');
    }
  }

  function bindActions() {
    document.addEventListener('click', function (event) {
      const openAdd = event.target.closest('.btn-open-add-permission, [data-open-add-permission]');
      if (openAdd) {
        event.preventDefault();
        event.stopPropagation();
        openAddModal();
        return;
      }

      const edit = event.target.closest('.btn-edit-permission');
      if (edit) {
        event.preventDefault();
        event.stopPropagation();
        openEditModal(edit.dataset.id).catch((err) => showAlert('danger', err.message || 'Could not load permission.'));
        return;
      }

      const del = event.target.closest('.btn-delete-permission');
      if (del) {
        event.preventDefault();
        event.stopPropagation();
        deletePermission(del.dataset.id, del.dataset.system === '1');
      }
    });

    document.getElementById('btn-create-permission')?.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      submitAdd();
    });

    document.getElementById('btn-update-permission')?.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      submitEdit();
    });
  }

  function boot() {
    if (page.dataset.accessPermissionBooted === '1') return;
    page.dataset.accessPermissionBooted = '1';
    loadRoles().finally(() => {
      bindActions();
      initTable();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else queueMicrotask(boot);

  document.addEventListener('raw:page', boot);
  document.addEventListener('raw:updated', boot);
})();