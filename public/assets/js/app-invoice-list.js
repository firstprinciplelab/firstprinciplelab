/**
 * Mama Africa VIP - Enterprise Invoice List
 * RawMongo-backed, server-paginated, SDSPA-safe.
 */
'use strict';

(() => {
  const page = document.getElementById('invoice-list-page');
  if (!page) return;

  const tableEl = page.querySelector('.invoice-list-table');
  const alertEl = document.getElementById('invoice-list-alert');

  const endpoints = {
    list: page.dataset.invoicesUrl || '/admin/invoices/datatable',
    show: page.dataset.showUrl || '/admin/invoices/:id',
    status: page.dataset.statusUrl || '/admin/invoices/:id/status',
    duplicate: page.dataset.duplicateUrl || '/admin/invoices/:id/duplicate',
    archive: page.dataset.deleteUrl || '/admin/invoices/:id',
    sync: page.dataset.syncUrl || '/admin/invoices/sync-orders',
    preview: page.dataset.previewUrl || '/app-invoice-preview?id=:id',
    edit: page.dataset.editUrl || '/app-invoice-edit?id=:id',
  };

  const state = {
    table: null,
    archiveId: '',
    archiveNumber: '',
    abort: new AbortController(),
  };

  function esc(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function route(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function showAlert(type, message) {
    if (!alertEl) return;
    alertEl.innerHTML = message
      ? `<div class="alert alert-${esc(type || 'info')} alert-dismissible" role="alert">
          ${esc(message)}
          <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
        </div>`
      : '';
  }

  function formAlert(target, type, message) {
    if (!target) return;
    target.innerHTML = message
      ? `<div class="alert alert-${esc(type || 'info')} mb-0" role="alert">${esc(message)}</div>`
      : '';
  }

  async function requestJson(url, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    headers.set('X-Requested-With', 'XMLHttpRequest');

    let body = options.body;
    if (body && !(body instanceof FormData) && typeof body !== 'string') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }

    const response = await fetch(url, {
      ...options,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal || state.abort.signal,
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      const error = new Error(result.message || `Invoice request failed (${response.status}).`);
      error.status = response.status;
      error.result = result;
      throw error;
    }
    return result;
  }

  function updateSummary(summary = {}) {
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value ?? '0';
    };

    set('invoice-stat-clients', Number(summary.clients || 0).toLocaleString());
    set('invoice-stat-invoices', Number(summary.invoices || 0).toLocaleString());
    set('invoice-stat-paid', summary.paid_display || 'RWF 0');
    set('invoice-stat-unpaid', summary.unpaid_display || 'RWF 0');
  }

  function statusIcon(row) {
    const label = row.status_label || row.invoice_status || 'Issued';
    const balance = row.balance_display || row.balance || '';
    const due = row.due_date_display || '—';
    const tone = row.status_tone || 'secondary';
    const icon = row.status_icon || 'tabler-file-invoice';
    const tooltip = `${label}<br><span class="fw-medium">Balance:</span> ${balance}<br><span class="fw-medium">Due:</span> ${due}`
      .replaceAll('"', '&quot;');

    return `<span class="d-inline-block" data-bs-toggle="tooltip" data-bs-html="true" title="${tooltip}">
      <span class="invoice-status-icon badge rounded-pill bg-label-${esc(tone)}">
        <i class="icon-base ti ${esc(icon)} icon-16px"></i>
      </span>
    </span>`;
  }

  function clientCell(row) {
    const name = row.client_name || 'Walk-in customer';
    const subtitle = row.client_email || row.client_phone || row.service || 'Invoice client';
    const tones = ['primary', 'success', 'warning', 'info', 'danger', 'secondary'];
    const tone = tones[Math.abs(hashString(name)) % tones.length];

    return `<div class="d-flex align-items-center">
      <div class="avatar avatar-sm me-3 invoice-client-avatar">
        <span class="avatar-initial rounded-circle bg-label-${tone}">${esc(row.client_initials || initials(name))}</span>
      </div>
      <div class="d-flex flex-column min-w-0">
        <span class="text-heading fw-medium text-truncate">${esc(name)}</span>
        <small class="text-body-secondary text-truncate">${esc(subtitle)}</small>
      </div>
    </div>`;
  }

  function initials(value) {
    return String(value || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'WC';
  }

  function hashString(value) {
    let hash = 0;
    for (const char of String(value || '')) hash = ((hash << 5) - hash) + char.charCodeAt(0);
    return hash | 0;
  }

  function paymentBadge(row) {
    const status = String(row.payment_status || 'unpaid').toLowerCase();
    const map = {
      paid: ['success', 'Paid'],
      partial: ['warning', 'Partial'],
      unpaid: ['danger', 'Unpaid'],
      refunded: ['info', 'Refunded'],
    };
    const [tone, label] = map[status] || ['secondary', status || 'Unknown'];
    return `<span class="badge bg-label-${tone} text-capitalize">${esc(label)}</span>`;
  }

  function actions(row) {
    const id = esc(row.id || '');
    const number = esc(row.invoice_number || row.invoice_id || 'Invoice');
    const preview = esc(row.preview_url || route(endpoints.preview, row.id));
    const edit = esc(row.edit_url || route(endpoints.edit, row.id));

    return `<div class="d-flex align-items-center invoice-actions">
      <a href="${preview}" class="btn btn-icon btn-text-secondary rounded-pill" data-bs-toggle="tooltip" title="Preview invoice">
        <i class="icon-base ti tabler-eye icon-22px"></i>
      </a>
      <div class="dropdown">
        <button type="button" class="btn dropdown-toggle hide-arrow btn-icon btn-text-secondary rounded-pill p-0" data-bs-toggle="dropdown" aria-expanded="false">
          <i class="icon-base ti tabler-dots-vertical icon-22px"></i>
        </button>
        <div class="dropdown-menu dropdown-menu-end">
          <a href="${edit}" class="dropdown-item"><i class="icon-base ti tabler-edit me-2"></i>Edit</a>
          <button type="button" class="dropdown-item btn-duplicate-invoice" data-id="${id}" data-no-sdspa>
            <i class="icon-base ti tabler-copy me-2"></i>Duplicate
          </button>
          <button type="button" class="dropdown-item text-danger btn-archive-invoice" data-id="${id}" data-number="${number}" data-no-sdspa>
            <i class="icon-base ti tabler-archive me-2"></i>Archive
          </button>
        </div>
      </div>
    </div>`;
  }

  function filterParams(data = {}) {
    const length = Number(data.length || 10);
    const start = Number(data.start || 0);
    const order = data.order?.[0] || {};
    const column = data.columns?.[Number(order.column)] || {};
    const sortMap = {
      invoice_number: 'invoice_number',
      status_label: 'status',
      client_name: 'client_name',
      total: 'total',
      issued_date: 'issue_date',
      balance: 'balance_due',
      payment_status: 'payment_status',
    };

    return {
      page: Math.floor(start / Math.max(1, length)) + 1,
      per_page: length,
      search: data.search?.value || '',
      status: document.getElementById('invoice-status-filter')?.value || '',
      payment_status: document.getElementById('invoice-payment-filter')?.value || '',
      from: document.getElementById('invoice-from-filter')?.value || '',
      to: document.getElementById('invoice-to-filter')?.value || '',
      sort: sortMap[column.data] || 'issue_date',
      direction: order.dir || 'desc',
    };
  }

  function queryString(params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== '' && value !== undefined && value !== null) query.set(key, String(value));
    });
    return query.toString();
  }

  function datatableConfig() {
    return {
      processing: true,
      serverSide: true,
      searching: true,
      responsive: {
        details: {
          type: 'column',
          display: window.DataTable?.Responsive?.display?.modal?.({
            header: (row) => `Invoice ${row.data()?.invoice_number || ''}`,
          }),
        },
      },
      ajax: async (data, callback) => {
        try {
          const params = filterParams(data);
          const result = await requestJson(`${endpoints.list}?${queryString(params)}`, { method: 'GET' });
          updateSummary(result.summary || {});
          if (result.warnings?.length) console.warn('[Invoice List] warnings:', result.warnings);

          callback({
            draw: data.draw,
            recordsTotal: Number(result.meta?.total ?? result.recordsTotal ?? 0),
            recordsFiltered: Number(result.meta?.filtered ?? result.recordsFiltered ?? 0),
            data: result.data || result.invoices || [],
          });
        } catch (error) {
          console.error('[Invoice List] load failed:', error.result || error);
          showAlert('danger', error.message || 'Could not load invoices.');
          callback({ draw: data.draw, recordsTotal: 0, recordsFiltered: 0, data: [] });
        }
      },
      columns: [
        { data: null },
        { data: 'id' },
        { data: 'invoice_number' },
        { data: 'status_label' },
        { data: 'client_name' },
        { data: 'total' },
        { data: 'issued_date' },
        { data: 'balance' },
        { data: 'payment_status' },
        { data: null },
      ],
      columnDefs: [
        {
          targets: 0,
          className: 'control',
          orderable: false,
          searchable: false,
          responsivePriority: 2,
          render: () => '',
        },
        {
          targets: 1,
          orderable: false,
          searchable: false,
          responsivePriority: 4,
          render: (_data, _type, row) => `<input type="checkbox" class="form-check-input invoice-row-checkbox" value="${esc(row.id || '')}">`,
        },
        {
          targets: 2,
          responsivePriority: 1,
          render: (_data, type, row) => {
            if (type === 'sort' || type === 'type') return row.invoice_number || '';
            return `<a href="${esc(row.preview_url || route(endpoints.preview, row.id))}" class="fw-medium">#${esc(row.invoice_number || '')}</a>
              ${row.order_number ? `<div class="small text-body-secondary">${esc(row.order_number)}</div>` : ''}`;
          },
        },
        {
          targets: 3,
          orderable: false,
          searchable: false,
          render: (_data, _type, row) => statusIcon(row),
        },
        {
          targets: 4,
          responsivePriority: 2,
          render: (_data, _type, row) => clientCell(row),
        },
        {
          targets: 5,
          className: 'text-end',
          render: (_data, type, row) => type === 'sort' ? Number(row.total || 0) : `<span class="fw-medium text-heading">${esc(row.total_display || row.total || '')}</span>`,
        },
        {
          targets: 6,
          render: (_data, type, row) => {
            if (type === 'sort') return row.issued_date || '';
            return `<span>${esc(row.issued_date_display || '—')}</span>
              <div class="small text-body-secondary">Due ${esc(row.due_date_display || '—')}</div>`;
          },
        },
        {
          targets: 7,
          className: 'text-end',
          orderable: true,
          render: (_data, type, row) => {
            const balance = Number(row.balance || 0);
            if (type === 'sort') return balance;
            return balance <= 0
              ? '<span class="badge bg-label-success">Paid</span>'
              : `<span class="text-heading fw-medium">${esc(row.balance_display || row.balance)}</span>`;
          },
        },
        {
          targets: 8,
          render: (_data, _type, row) => paymentBadge(row),
        },
        {
          targets: 9,
          orderable: false,
          searchable: false,
          render: (_data, _type, row) => actions(row),
        },
      ],
      order: [[6, 'desc']],
      displayLength: 10,
      layout: {
        topStart: {
          rowClass: 'row mx-3 my-0 align-items-center',
          features: [
            {
              pageLength: {
                menu: [10, 25, 50, 100],
                text: 'Show _MENU_',
              },
            },
          ],
        },
        topEnd: {
          rowClass: 'row mx-3 my-0 align-items-center',
          features: [
            {
              search: {
                placeholder: 'Search invoice, client or order',
                text: '_INPUT_',
              },
            },
          ],
        },
        bottomStart: {
          rowClass: 'row mx-3 justify-content-between',
          features: ['info'],
        },
        bottomEnd: 'paging',
      },
      language: {
        emptyTable: 'No invoices found.',
        zeroRecords: 'No invoices matched the current filters.',
        paginate: {
          next: '<i class="icon-base ti tabler-chevron-right icon-18px"></i>',
          previous: '<i class="icon-base ti tabler-chevron-left icon-18px"></i>',
          first: '<i class="icon-base ti tabler-chevrons-left icon-18px"></i>',
          last: '<i class="icon-base ti tabler-chevrons-right icon-18px"></i>',
        },
      },
      drawCallback: () => initTooltips(),
    };
  }

  function initTooltips() {
    if (!window.bootstrap?.Tooltip) return;
    page.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => {
      window.bootstrap.Tooltip.getOrCreateInstance
        ? window.bootstrap.Tooltip.getOrCreateInstance(el)
        : new window.bootstrap.Tooltip(el);
    });
  }

  async function loadFallback() {
    try {
      const params = filterParams({ length: 100, start: 0, search: { value: '' }, order: [] });
      params.per_page = 100;
      const result = await requestJson(`${endpoints.list}?${queryString(params)}`, { method: 'GET' });
      updateSummary(result.summary || {});
      renderFallback(result.data || []);
    } catch (error) {
      console.error('[Invoice List] fallback failed:', error.result || error);
      showAlert('danger', error.message || 'Could not load invoices.');
    }
  }

  function renderFallback(rows) {
    const tbody = tableEl?.querySelector('tbody');
    if (!tbody) return;
    tbody.innerHTML = rows.length
      ? rows.map((row) => `<tr>
          <td></td>
          <td><input type="checkbox" class="form-check-input" value="${esc(row.id || '')}"></td>
          <td><a href="${esc(row.preview_url || route(endpoints.preview, row.id))}">#${esc(row.invoice_number || '')}</a></td>
          <td>${statusIcon(row)}</td>
          <td>${clientCell(row)}</td>
          <td class="text-end">${esc(row.total_display || '')}</td>
          <td>${esc(row.issued_date_display || '—')}</td>
          <td class="text-end">${Number(row.balance || 0) <= 0 ? '<span class="badge bg-label-success">Paid</span>' : esc(row.balance_display || '')}</td>
          <td>${paymentBadge(row)}</td>
          <td>${actions(row)}</td>
        </tr>`).join('')
      : '<tr><td colspan="10"><div class="invoice-empty-state"><i class="icon-base ti tabler-file-invoice icon-42px mb-2"></i><div>No invoices found.</div></div></td></tr>';
    initTooltips();
  }

  function initTable() {
    if (!tableEl) return;

    if (typeof window.DataTable === 'function') {
      state.table = new window.DataTable(tableEl, datatableConfig());
      return;
    }

    if (window.jQuery?.fn?.DataTable) {
      state.table = window.jQuery(tableEl).DataTable(datatableConfig());
      return;
    }

    console.warn('[Invoice List] DataTables is unavailable; using fallback table.');
    void loadFallback();
  }

  function reloadTable(resetPage = false) {
    if (state.table?.ajax?.reload) {
      state.table.ajax.reload(null, !resetPage);
      return;
    }
    void loadFallback();
  }

  function modalInstance(id) {
    const el = document.getElementById(id);
    if (!el || !window.bootstrap?.Modal) return null;
    return window.bootstrap.Modal.getOrCreateInstance
      ? window.bootstrap.Modal.getOrCreateInstance(el)
      : new window.bootstrap.Modal(el);
  }

  async function duplicateInvoice(id, button) {
    const original = button?.innerHTML;
    try {
      if (button) {
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Duplicating';
      }
      const result = await requestJson(route(endpoints.duplicate, id), { method: 'POST' });
      showAlert('success', result.message || 'Invoice duplicated.');
      reloadTable();
    } catch (error) {
      showAlert('danger', error.message || 'Could not duplicate invoice.');
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original || 'Duplicate';
      }
    }
  }

  function openArchive(id, number) {
    state.archiveId = id;
    state.archiveNumber = number;
    const label = document.getElementById('invoice-archive-number');
    if (label) label.textContent = number || 'this invoice';
    formAlert(document.getElementById('invoice-archive-alert'), '', '');
    modalInstance('invoiceArchiveModal')?.show();
  }

  async function confirmArchive() {
    if (!state.archiveId) return;
    const button = document.getElementById('btn-confirm-invoice-archive');
    const original = button?.innerHTML;
    const alert = document.getElementById('invoice-archive-alert');

    try {
      if (button) {
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Archiving';
      }
      const result = await requestJson(route(endpoints.archive, state.archiveId), { method: 'DELETE' });
      modalInstance('invoiceArchiveModal')?.hide();
      showAlert('success', result.message || 'Invoice archived.');
      state.archiveId = '';
      state.archiveNumber = '';
      reloadTable();
    } catch (error) {
      formAlert(alert, 'danger', error.message || 'Could not archive invoice.');
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original || 'Archive';
      }
    }
  }

  async function syncOrders() {
    const button = document.getElementById('btn-sync-order-invoices');
    const original = button?.innerHTML;
    try {
      if (button) {
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Syncing';
      }
      const result = await requestJson(endpoints.sync, {
        method: 'POST',
        body: { limit: 2000 },
      });
      showAlert('success', result.message || 'Order invoices synchronized.');
      reloadTable(true);
    } catch (error) {
      showAlert('danger', error.message || 'Could not synchronize order invoices.');
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original || 'Sync POS Orders';
      }
    }
  }

  function resetFilters() {
    ['invoice-status-filter', 'invoice-payment-filter', 'invoice-from-filter', 'invoice-to-filter'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    reloadTable(true);
  }

  function bind() {
    document.getElementById('btn-apply-invoice-filters')?.addEventListener('click', () => reloadTable(true), { signal: state.abort.signal });
    document.getElementById('btn-reset-invoice-filters')?.addEventListener('click', resetFilters, { signal: state.abort.signal });
    document.getElementById('btn-sync-order-invoices')?.addEventListener('click', () => void syncOrders(), { signal: state.abort.signal });
    document.getElementById('btn-confirm-invoice-archive')?.addEventListener('click', () => void confirmArchive(), { signal: state.abort.signal });

    page.addEventListener('click', (event) => {
      const duplicate = event.target.closest('.btn-duplicate-invoice');
      if (duplicate) {
        event.preventDefault();
        event.stopPropagation();
        void duplicateInvoice(duplicate.dataset.id, duplicate);
        return;
      }

      const archive = event.target.closest('.btn-archive-invoice');
      if (archive) {
        event.preventDefault();
        event.stopPropagation();
        openArchive(archive.dataset.id, archive.dataset.number);
      }
    }, { signal: state.abort.signal });
  }

  function cleanup() {
    state.abort.abort();
    try { state.table?.destroy?.(); } catch {}
    page.dataset.invoiceListBooted = '0';
  }

  function boot() {
    if (page.dataset.invoiceListBooted === '1') return;
    page.dataset.invoiceListBooted = '1';

    try {
      bind();
      initTable();
      window.__mavInvoiceList = {
        reload: reloadTable,
        syncOrders,
        cleanup,
      };
    } catch (error) {
      console.error('[Invoice List] initialization failed:', error);
      showAlert('danger', error.message || 'Could not initialize the invoice list.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    queueMicrotask(boot);
  }

  document.addEventListener('raw:before-page-change', cleanup, { once: true });
})();
