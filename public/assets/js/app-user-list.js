/**
 * Page User List - RawNode users collection
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  const page = document.querySelector('#user-list-page');
  const dtUserTable = document.querySelector('.datatables-users');
  const addNewUserForm = document.getElementById('addNewUserForm');
  const alertBox = document.querySelector('#user-list-alert');

  const usersUrl = page?.dataset.usersUrl || '/admin/users/datatable';
  const storeUrl = page?.dataset.storeUrl || '/admin/users';
  const showUrl = page?.dataset.showUrl || '/admin/users/:id';
  const updateUrl = page?.dataset.updateUrl || '/admin/users/:id';
  const statusUrl = page?.dataset.statusUrl || '/admin/users/:id/status';
  const verifyUrl = page?.dataset.verifyUrl || '/admin/users/:id/verify-email';
  const deleteUrl = page?.dataset.deleteUrl || '/admin/users/:id';
  const viewUrl = page?.dataset.viewUrl || '/app-user-view-account?id=:id';

  const roleFilter = document.querySelector('#user-role-filter');
  const verifiedFilter = document.querySelector('#user-verified-filter');
  const statusFilter = document.querySelector('#user-status-filter');

  const roleBadge = {
    admin: 'bg-label-danger',
    staff: 'bg-label-info',
    customer: 'bg-label-primary'
  };

  const statusBadge = {
    active: 'bg-label-success',
    pending: 'bg-label-warning',
    disabled: 'bg-label-secondary'
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[ch];
    });
  }

  function route(template, id) {
    return String(template).replace(':id', encodeURIComponent(id));
  }

  function initials(name) {
    const bits = String(name || 'User').trim().split(/\s+/).filter(Boolean);
    const first = bits[0]?.[0] || 'U';
    const last = bits.length > 1 ? bits[bits.length - 1][0] : '';
    return `${first}${last}`.toUpperCase();
  }

  function showAlert(type, message) {
    if (!alertBox) return;
    alertBox.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlert() {
    if (alertBox) alertBox.innerHTML = '';
  }

  function updateSummary(summary) {
    const map = {
      '#users-total': summary?.total ?? 0,
      '#users-staff': (Number(summary?.staff || 0) + Number(summary?.admins || 0)),
      '#users-active': summary?.active ?? 0,
      '#users-pending': summary?.pending ?? 0,
      '#users-disabled': summary?.disabled ?? 0,
      '#users-verified': summary?.verified ?? 0
    };

    for (const [selector, value] of Object.entries(map)) {
      const el = document.querySelector(selector);
      if (el) el.textContent = Number(value || 0).toLocaleString();
    }
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.headers || {})
      },
      ...options
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      const err = new Error(result.message || `Request failed with ${response.status}`);
      err.response = response;
      err.result = result;
      throw err;
    }

    return result;
  }

  function renderUser(data, type, full) {
    const name = full.full_name || 'User';
    const email = full.email || '';
    const username = full.username || '';
    const avatar = full.avatar || '';
    let output;

    if (avatar) {
      output = `<img src="${escapeHtml(avatar)}" alt="Avatar" class="rounded-circle">`;
    } else {
      output = `<span class="avatar-initial rounded-circle bg-label-primary">${escapeHtml(initials(name))}</span>`;
    }

    return `<div class="d-flex justify-content-start align-items-center user-name">
      <div class="avatar-wrapper"><div class="avatar avatar-sm me-4">${output}</div></div>
      <div class="d-flex flex-column">
        <a href="${escapeHtml(route(viewUrl, full.id))}" class="text-heading text-truncate"><span class="fw-medium">${escapeHtml(name)}</span></a>
        <small>@${escapeHtml(username)} · ${escapeHtml(email)}</small>
      </div>
    </div>`;
  }

  function renderRole(data, type, full) {
    const role = full.role || 'customer';
    const label = full.role_label || role;
    const klass = full.role_class || roleBadge[role] || 'bg-label-primary';
    return `<span class="badge ${klass} text-capitalize">${escapeHtml(label)}</span>`;
  }

  function renderVerified(data, type, full) {
    const klass = full.verified_class || (full.email_verified ? 'bg-label-success' : 'bg-label-warning');
    const label = full.verified_label || (full.email_verified ? 'Verified' : 'Unverified');
    return `<span class="badge ${klass}">${escapeHtml(label)}</span>`;
  }

  function renderStatus(data, type, full) {
    const status = full.status || 'pending';
    const label = full.status_label || status;
    const klass = full.status_class || statusBadge[status] || 'bg-label-secondary';
    return `<span class="badge ${klass} text-capitalize">${escapeHtml(label)}</span>`;
  }

  function renderActions(data, type, full) {
    const id = full.id;
    const verifiedAction = full.email_verified
      ? ''
      : `<a href="javascript:;" class="dropdown-item" data-action="verify" data-id="${escapeHtml(id)}"><i class="icon-base ti tabler-mail-check me-2"></i>Verify Email</a>`;

    const statusAction = full.status === 'disabled'
      ? `<a href="javascript:;" class="dropdown-item" data-action="activate" data-id="${escapeHtml(id)}"><i class="icon-base ti tabler-user-check me-2"></i>Activate</a>`
      : `<a href="javascript:;" class="dropdown-item text-warning" data-action="disable" data-id="${escapeHtml(id)}"><i class="icon-base ti tabler-user-off me-2"></i>Disable</a>`;

    return `<div class="d-flex align-items-center gap-2">
      <a href="${escapeHtml(route(viewUrl, id))}" class="btn btn-sm btn-icon btn-text-secondary rounded-pill"><i class="icon-base ti tabler-eye icon-20px"></i></a>
      <div class="dropdown">
        <button type="button" class="btn btn-sm btn-icon btn-text-secondary rounded-pill dropdown-toggle hide-arrow" data-bs-toggle="dropdown">
          <i class="icon-base ti tabler-dots-vertical icon-20px"></i>
        </button>
        <div class="dropdown-menu dropdown-menu-end m-0">
          <a href="${escapeHtml(route(viewUrl, id))}" class="dropdown-item"><i class="icon-base ti tabler-eye me-2"></i>View</a>
          ${verifiedAction}
          ${statusAction}
          <a href="javascript:;" class="dropdown-item text-danger" data-action="delete" data-id="${escapeHtml(id)}"><i class="icon-base ti tabler-trash me-2"></i>Disable Account</a>
        </div>
      </div>
    </div>`;
  }

  let dtUser = null;

  if (dtUserTable) {
    dtUser = new DataTable(dtUserTable, {
      ajax: async function (_data, callback) {
        try {
          const url = new URL(usersUrl, window.location.origin);
          if (roleFilter?.value) url.searchParams.set('role', roleFilter.value);
          if (verifiedFilter?.value) url.searchParams.set('verified', verifiedFilter.value);
          if (statusFilter?.value) url.searchParams.set('status', statusFilter.value);

          const result = await fetchJson(url.toString(), { method: 'GET' });
          updateSummary(result.summary || {});
          callback({ data: result.data || [] });
        } catch (err) {
          console.error('[RawNode User List] load failed:', err);
          showAlert('danger', err.message || 'Could not load users.');
          callback({ data: [] });
        }
      },
      columns: [
        { data: 'id' },
        { data: 'id', orderable: false, render: DataTable.render.select() },
        { data: 'full_name' },
        { data: 'role_label' },
        { data: 'phone' },
        { data: 'verified_label' },
        { data: 'status_label' },
        { data: 'action' }
      ],
      columnDefs: [
        {
          className: 'control',
          searchable: false,
          orderable: false,
          responsivePriority: 2,
          targets: 0,
          render: function () { return ''; }
        },
        {
          targets: 1,
          orderable: false,
          searchable: false,
          responsivePriority: 4,
          checkboxes: true,
          render: function () { return '<input type="checkbox" class="dt-checkboxes form-check-input">'; },
          checkboxes: { selectAllRender: '<input type="checkbox" class="form-check-input">' }
        },
        { targets: 2, responsivePriority: 1, render: renderUser },
        { targets: 3, render: renderRole },
        {
          targets: 4,
          render: function (data) {
            return data ? `<span class="text-nowrap">${escapeHtml(data)}</span>` : '<span class="text-muted">—</span>';
          }
        },
        { targets: 5, render: renderVerified },
        { targets: 6, render: renderStatus },
        { targets: -1, title: 'Actions', searchable: false, orderable: false, render: renderActions }
      ],
      order: [[2, 'asc']],
      displayLength: 10,
      layout: {
        topStart: {
          rowClass: 'row m-3 my-0 justify-content-between',
          features: [{ pageLength: { menu: [10, 25, 50, 100] } }]
        },
        topEnd: {
          features: [
            { search: { placeholder: 'Search User', text: '_INPUT_' } },
            {
              buttons: [
                {
                  extend: 'collection',
                  className: 'btn btn-label-secondary dropdown-toggle',
                  text: '<span class="d-flex align-items-center gap-2"><i class="icon-base ti tabler-upload icon-xs"></i> <span class="d-none d-sm-inline-block">Export</span></span>',
                  buttons: [
                    { extend: 'print', text: '<i class="icon-base ti tabler-printer me-1"></i>Print', exportOptions: { columns: [2, 3, 4, 5, 6] } },
                    { extend: 'csv', text: '<i class="icon-base ti tabler-file-text me-1"></i>Csv', exportOptions: { columns: [2, 3, 4, 5, 6] } },
                    { extend: 'excel', text: '<i class="icon-base ti tabler-file-spreadsheet me-1"></i>Excel', exportOptions: { columns: [2, 3, 4, 5, 6] } },
                    { extend: 'copy', text: '<i class="icon-base ti tabler-copy me-1"></i>Copy', exportOptions: { columns: [2, 3, 4, 5, 6] } }
                  ]
                },
                {
                  text: '<span class="d-flex align-items-center gap-2"><i class="icon-base ti tabler-plus icon-xs"></i> <span class="d-none d-sm-inline-block">Add User</span></span>',
                  className: 'add-new btn btn-primary',
                  attr: { 'data-bs-toggle': 'offcanvas', 'data-bs-target': '#offcanvasAddUser' }
                }
              ]
            }
          ]
        },
        bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
        bottomEnd: 'paging'
      },
      language: {
        sLengthMenu: '_MENU_',
        search: '',
        searchPlaceholder: 'Search User',
        paginate: {
          next: '<i class="icon-base ti tabler-chevron-right scaleX-n1-rtl icon-18px"></i>',
          previous: '<i class="icon-base ti tabler-chevron-left scaleX-n1-rtl icon-18px"></i>',
          first: '<i class="icon-base ti tabler-chevrons-left scaleX-n1-rtl icon-18px"></i>',
          last: '<i class="icon-base ti tabler-chevrons-right scaleX-n1-rtl icon-18px"></i>'
        }
      },
      responsive: {
        details: {
          display: DataTable.Responsive.display.modal({
            header: function (row) {
              const data = row.data();
              return `Details of ${data.full_name || 'User'}`;
            }
          }),
          type: 'column',
          renderer: function (api, rowIdx, columns) {
            const data = columns
              .map(function (col) {
                return col.title !== ''
                  ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>`
                  : '';
              })
              .join('');

            if (!data) return false;
            const div = document.createElement('div');
            div.classList.add('table-responsive');
            div.innerHTML = `<table class="table"><tbody>${data}</tbody></table>`;
            return div;
          }
        }
      }
    });
  }

  [roleFilter, verifiedFilter, statusFilter].forEach((el) => {
    if (el) el.addEventListener('change', () => dtUser?.ajax.reload());
  });

  setTimeout(() => {
    const tweaks = [
      { selector: '.dt-buttons .btn', remove: 'btn-secondary' },
      { selector: '.dt-search .form-control', remove: 'form-control-sm' },
      { selector: '.dt-length .form-select', remove: 'form-select-sm', add: 'ms-0' },
      { selector: '.dt-length', add: 'mb-md-6 mb-0' },
      { selector: '.dt-buttons', add: 'd-flex gap-4 mb-md-0 mb-4' },
      { selector: '.dt-layout-table', remove: 'row mt-2' },
      { selector: '.dt-layout-full', remove: 'col-md col-12', add: 'table-responsive' }
    ];

    tweaks.forEach(({ selector, remove, add }) => {
      document.querySelectorAll(selector).forEach((element) => {
        if (remove) remove.split(' ').forEach((name) => element.classList.remove(name));
        if (add) add.split(' ').forEach((name) => element.classList.add(name));
      });
    });
  }, 100);

  function formPayload() {
    const data = new FormData(addNewUserForm);
    return {
      first_name: data.get('first_name'),
      last_name: data.get('last_name'),
      username: data.get('username'),
      email: data.get('email'),
      phone: data.get('phone'),
      password: data.get('password'),
      role: data.get('role'),
      status: data.get('status'),
      email_verified: addNewUserForm.querySelector('[name="email_verified"]')?.checked || false
    };
  }

  function clearFieldErrors() {
    addNewUserForm?.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    addNewUserForm?.querySelectorAll('[data-rawnode-error]').forEach((el) => el.remove());
  }

  function showFieldErrors(errors) {
    if (!errors || !addNewUserForm) return;

    for (const [name, message] of Object.entries(errors)) {
      const input = addNewUserForm.querySelector(`[name="${name}"]`);
      if (!input) continue;
      input.classList.add('is-invalid');
      const holder = document.createElement('div');
      holder.className = 'invalid-feedback d-block';
      holder.dataset.rawnodeError = '1';
      holder.textContent = String(message || 'Invalid value.');
      const parent = input.closest('.form-control-validation') || input.closest('.mb-6') || input.parentNode;
      parent?.appendChild(holder);
    }
  }

  async function submitNewUser(event) {
    event.preventDefault();
    clearAlert();
    clearFieldErrors();

    const submit = addNewUserForm.querySelector('[type="submit"]');
    const original = submit?.innerHTML || '';

    try {
      if (submit) {
        submit.disabled = true;
        submit.innerHTML = 'Saving...';
      }

      const result = await fetchJson(storeUrl, {
        method: 'POST',
        body: JSON.stringify(formPayload())
      });

      showAlert('success', result.message || 'User created successfully.');
      addNewUserForm.reset();
      dtUser?.ajax.reload();

      const offcanvasEl = document.querySelector('#offcanvasAddUser');
      const instance = window.bootstrap?.Offcanvas?.getInstance(offcanvasEl) || (offcanvasEl ? new window.bootstrap.Offcanvas(offcanvasEl) : null);
      instance?.hide();
    } catch (err) {
      console.error('[RawNode User List] create failed:', err);
      showAlert('danger', err.message || 'Could not create user.');
      showFieldErrors(err.result?.errors);
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = original;
      }
    }
  }

  if (addNewUserForm) {
    addNewUserForm.addEventListener('submit', submitNewUser);
  }

  document.addEventListener('click', async function (event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;
    if (!id || !action) return;

    try {
      if (action === 'verify') {
        await fetchJson(route(verifyUrl, id), { method: 'PATCH', body: JSON.stringify({}) });
        showAlert('success', 'User email marked as verified.');
      }

      if (action === 'activate') {
        await fetchJson(route(statusUrl, id), { method: 'PATCH', body: JSON.stringify({ status: 'active', verify: true }) });
        showAlert('success', 'User activated.');
      }

      if (action === 'disable' || action === 'delete') {
        if (!window.confirm('Disable this user account?')) return;
        if (action === 'delete') await fetchJson(route(deleteUrl, id), { method: 'DELETE' });
        else await fetchJson(route(statusUrl, id), { method: 'PATCH', body: JSON.stringify({ status: 'disabled' }) });
        showAlert('warning', 'User account disabled.');
      }

      dtUser?.ajax.reload();
    } catch (err) {
      console.error('[RawNode User List] action failed:', err);
      showAlert('danger', err.message || 'User action failed.');
    }
  });
});