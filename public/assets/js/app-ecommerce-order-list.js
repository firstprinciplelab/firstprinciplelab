/**
 * RawNode order list - real Mongo-backed DataTable
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  const page = document.querySelector('#order-list-page');
  const table = document.querySelector('.datatables-order');
  if (!table) return;

  const borderColor = window.config?.colors?.borderColor;
  const bodyBg = window.config?.colors?.bodyBg;
  const headingColor = window.config?.colors?.headingColor;

  const ordersUrl = page?.dataset.ordersUrl || '/admin/orders/datatable';
  const showUrlTemplate = page?.dataset.showUrl || '/admin/orders/:id';
  const receiptUrlTemplate = page?.dataset.receiptUrl || '/admin/orders/:id/receipt';
  const voidUrlTemplate = page?.dataset.voidUrl || '/admin/orders/:id/void';
  const createUrl = page?.dataset.createUrl || '/app-sales-create';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[<>&"]/g, function (c) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
    });
  }

  function endpoint(template, id) {
    return String(template).replace(':id', encodeURIComponent(id));
  }

  function icon(name, cls = '') {
    return `<i class="icon-base ti tabler-${name} ${cls}"></i>`;
  }

  function money(value, currency = 'RWF') {
    const n = Number(value || 0);
    const code = String(currency || 'RWF').toUpperCase();
    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency: code,
        maximumFractionDigits: code === 'RWF' ? 0 : 2,
      }).format(n);
    } catch {
      return `${code} ${n.toLocaleString()}`;
    }
  }

  function setText(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = String(value ?? '0');
  }

  function updateSummary(summary) {
    const s = summary || {};
    setText('[data-order-summary="todayOrders"]', s.todayOrders ?? 0);
    setText('[data-order-summary="todayRevenue"]', s.displayTodayRevenue || money(s.todayRevenue || 0));
    setText('[data-order-summary="paidOrders"]', s.paidOrders ?? 0);
    setText('[data-order-summary="balanceDue"]', s.displayBalanceDue || money(s.balanceDue || 0));
    setText('[data-order-summary="totalOrders"]', s.totalOrders ?? 0);
    setText('[data-order-summary="revenue"]', s.displayRevenue || money(s.revenue || 0));
    setText('[data-order-summary="voidedOrders"]', s.voidedOrders ?? 0);
  }

  function paymentBadge(row) {
    const klass = row.payment_class || (row.payment_status === 'paid' ? 'text-success' : row.payment_status === 'partial' ? 'text-warning' : 'text-danger');
    return `<h6 class="mb-0 align-items-center d-flex text-nowrap ${klass}">${icon('circle-filled', 'icon-12px me-1')}${escapeHtml(row.payment_status_label || row.payment_status || '')}</h6>`;
  }

  function statusBadge(row) {
    return `<span class="badge px-2 ${escapeHtml(row.status_class || 'bg-label-secondary')} text-capitalized">${escapeHtml(row.status_label || row.status || '')}</span>`;
  }

  function methodBadge(row) {
    const method = String(row.payment_method || row.method || 'cash').toLowerCase();
    const label = row.payment_method_label || method;
    const iconName = method === 'momo' ? 'device-mobile' : method === 'card' ? 'credit-card' : method === 'bank' ? 'building-bank' : method === 'cash' ? 'cash' : 'wallet';
    return `<div class="d-flex align-items-center text-nowrap">${icon(iconName, 'me-2 text-muted')}<span>${escapeHtml(label)}</span></div>`;
  }

  function initials(name) {
    const letters = String(name || 'Walk-in customer').match(/\b\w/g) || [];
    return letters.slice(0, 2).join('').toUpperCase() || 'WC';
  }

  function customerCell(row) {
    const name = row.customer_name || 'Walk-in customer';
    const meta = [row.customer_phone, row.table_number].filter(Boolean).join(' · ');
    return `
      <div class="d-flex justify-content-start align-items-center order-name text-nowrap">
        <div class="avatar-wrapper">
          <div class="avatar avatar-sm me-3">
            <span class="avatar-initial rounded-circle bg-label-primary">${escapeHtml(initials(name))}</span>
          </div>
        </div>
        <div class="d-flex flex-column">
          <h6 class="m-0 text-heading">${escapeHtml(name)}</h6>
          <small>${escapeHtml(meta || row.item_summary || '')}</small>
        </div>
      </div>`;
  }

  function detailsHtml(order) {
    const row = order?.row || order;
    const doc = order?.order || order;
    const items = Array.isArray(doc.line_items) ? doc.line_items : Array.isArray(row.items) ? row.items : [];
    const itemRows = items.map((item) => `
      <tr>
        <td>
          <div class="fw-medium">${escapeHtml(item.product_name || 'Item')}</div>
          <small class="text-muted">${escapeHtml(item.sku || '')}</small>
        </td>
        <td class="text-end">${Number(item.quantity || 0)}</td>
        <td class="text-end">${money(item.unit_price || 0, item.currency || row.currency)}</td>
        <td class="text-end fw-medium">${money(item.line_total || 0, item.currency || row.currency)}</td>
      </tr>`).join('');

    return `
      <div class="row g-4">
        <div class="col-md-6">
          <h6 class="mb-2">Order</h6>
          <p class="mb-1"><strong>#${escapeHtml(row.order_number || doc.order_number || '')}</strong></p>
          <p class="mb-1 text-muted">${escapeHtml(row.date || '')} ${escapeHtml(row.time || '')}</p>
          <p class="mb-0">Status: ${statusBadge(row)}</p>
        </div>
        <div class="col-md-6">
          <h6 class="mb-2">Customer / Staff</h6>
          <p class="mb-1">${escapeHtml(row.customer || row.customer_name || 'Walk-in customer')}</p>
          <p class="mb-1 text-muted">Employee: ${escapeHtml(row.employee_name || 'Employee')}</p>
          <p class="mb-0">Payment: ${paymentBadge(row)}</p>
        </div>
      </div>
      <hr>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Item</th><th class="text-end">Qty</th><th class="text-end">Unit</th><th class="text-end">Line total</th></tr></thead>
          <tbody>${itemRows || '<tr><td colspan="4" class="text-center text-muted">No items</td></tr>'}</tbody>
        </table>
      </div>
      <div class="d-flex justify-content-end">
        <div class="w-px-300">
          <div class="d-flex justify-content-between"><span>Subtotal</span><strong>${money(row.subtotal || 0, row.currency)}</strong></div>
          <div class="d-flex justify-content-between"><span>Discount</span><strong>-${money(row.discount_amount || 0, row.currency)}</strong></div>
          <div class="d-flex justify-content-between"><span>Tax</span><strong>${money(row.tax_amount || 0, row.currency)}</strong></div>
          <hr class="my-2">
          <div class="d-flex justify-content-between fs-5"><span>Total</span><strong>${escapeHtml(row.display_total || money(row.total || 0, row.currency))}</strong></div>
          <div class="d-flex justify-content-between"><span>Paid</span><strong>${money(row.amount_paid || 0, row.currency)}</strong></div>
          <div class="d-flex justify-content-between"><span>Balance</span><strong>${escapeHtml(row.display_balance || money(row.balance_due || 0, row.currency))}</strong></div>
        </div>
      </div>`;
  }

  function ensureModal() {
    let modal = document.querySelector('#order-details-modal');
    if (modal) return modal;

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal fade" id="order-details-modal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-lg modal-dialog-scrollable">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">Order details</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body" id="order-details-modal-body"></div>
            <div class="modal-footer">
              <button type="button" class="btn btn-label-secondary" data-bs-dismiss="modal">Close</button>
              <a class="btn btn-primary" id="order-details-receipt-link" target="_blank" rel="noopener">Print receipt</a>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrapper.firstElementChild);
    return document.querySelector('#order-details-modal');
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.headers || {}),
      },
      credentials: 'same-origin',
      ...options,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.message || `Request failed (${response.status})`);
    }
    return payload;
  }

  const dtOrders = new DataTable(table, {
    ajax: {
      url: ordersUrl,
      data: function (d) {
        const status = document.querySelector('#order-filter-status')?.value || '';
        const payment = document.querySelector('#order-filter-payment')?.value || '';
        const method = document.querySelector('#order-filter-method')?.value || '';
        if (status) d.status = status;
        if (payment) d.payment_status = payment;
        if (method) d.payment_method = method;
      },
      dataSrc: function (json) {
        updateSummary(json.summary || {});
        return json.data || [];
      }
    },
    columns: [
      { data: 'id' },
      { data: 'id', orderable: false, render: DataTable.render.select() },
      { data: 'order_number' },
      { data: 'created_at' },
      { data: 'customer_name' },
      { data: 'item_count' },
      { data: 'display_total' },
      { data: 'payment_status' },
      { data: 'status' },
      { data: 'payment_method' },
      { data: 'employee_name' },
      { data: 'id' }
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
        responsivePriority: 3,
        render: function () { return '<input type="checkbox" class="dt-checkboxes form-check-input">'; },
        checkboxes: { selectAllRender: '<input type="checkbox" class="form-check-input">' }
      },
      {
        targets: 2,
        responsivePriority: 1,
        render: function (data, type, row) {
          return `<a href="javascript:void(0);" class="js-view-order fw-medium" data-id="${escapeHtml(row.id)}">#${escapeHtml(data || row.order || row.id)}</a>`;
        }
      },
      {
        targets: 3,
        render: function (data, type, row) {
          return `<span class="text-nowrap">${escapeHtml(row.date || '')}${row.time ? ', ' + escapeHtml(row.time) : ''}</span>`;
        }
      },
      {
        targets: 4,
        responsivePriority: 1,
        render: function (data, type, row) { return customerCell(row); }
      },
      {
        targets: 5,
        render: function (data, type, row) {
          return `<div class="text-nowrap"><strong>${Number(row.item_count || 0)}</strong><br><small class="text-muted">${escapeHtml(row.item_summary || '')}</small></div>`;
        }
      },
      {
        targets: 6,
        render: function (data) { return `<span class="fw-medium text-nowrap">${escapeHtml(data || '')}</span>`; }
      },
      {
        targets: 7,
        render: function (data, type, row) { return paymentBadge(row); }
      },
      {
        targets: 8,
        render: function (data, type, row) { return statusBadge(row); }
      },
      {
        targets: 9,
        render: function (data, type, row) { return methodBadge(row); }
      },
      {
        targets: 10,
        render: function (data) { return `<span class="text-nowrap">${escapeHtml(data || 'Employee')}</span>`; }
      },
      {
        targets: -1,
        title: 'Actions',
        searchable: false,
        orderable: false,
        render: function (data, type, row) {
          const disabled = ['voided', 'cancelled', 'refunded'].includes(String(row.status || '').toLowerCase()) ? 'disabled' : '';
          return `
            <div class="d-flex justify-content-sm-start align-items-sm-center">
              <button class="btn btn-text-secondary rounded-pill waves-effect btn-icon dropdown-toggle hide-arrow" data-bs-toggle="dropdown">
                ${icon('dots-vertical')}
              </button>
              <div class="dropdown-menu dropdown-menu-end m-0">
                <a href="javascript:void(0);" class="dropdown-item js-view-order" data-id="${escapeHtml(row.id)}">View</a>
                <a href="${endpoint(receiptUrlTemplate, row.id)}" target="_blank" rel="noopener" class="dropdown-item">Print receipt</a>
                <a href="javascript:void(0);" class="dropdown-item text-danger js-void-order ${disabled}" data-id="${escapeHtml(row.id)}">Void / restore stock</a>
              </div>
            </div>`;
        }
      }
    ],
    select: { style: 'multi', selector: 'td:nth-child(2)' },
    order: [[3, 'desc']],
    layout: {
      topStart: {
        search: { placeholder: 'Search Order', text: '_INPUT_' }
      },
      topEnd: {
        rowClass: 'row mx-3 my-0 justify-content-between',
        features: [
          { pageLength: { menu: [7, 10, 25, 50, 100], text: '_MENU_' } },
          {
            buttons: [
              {
                text: `<span class="d-flex align-items-center gap-1">${icon('cash-register', 'icon-xs')} <span class="d-none d-sm-inline-block">Place Order</span></span>`,
                className: 'btn btn-primary',
                action: function () { window.location.href = createUrl; }
              },
              {
                extend: 'collection',
                className: 'btn btn-label-secondary dropdown-toggle',
                text: `<span class="d-flex align-items-center gap-1">${icon('upload', 'icon-xs')} <span class="d-none d-sm-inline-block">Export</span></span>`,
                buttons: [
                  { extend: 'print', text: `${icon('printer', 'me-1')}Print`, exportOptions: { columns: [2, 3, 4, 5, 6, 7, 8, 9, 10] } },
                  { extend: 'csv', text: `${icon('file', 'me-1')}CSV`, exportOptions: { columns: [2, 3, 4, 5, 6, 7, 8, 9, 10] } },
                  { extend: 'excel', text: `${icon('file-spreadsheet', 'me-1')}Excel`, exportOptions: { columns: [2, 3, 4, 5, 6, 7, 8, 9, 10] } },
                  { extend: 'copy', text: `${icon('copy', 'me-1')}Copy`, exportOptions: { columns: [2, 3, 4, 5, 6, 7, 8, 9, 10] } }
                ]
              }
            ]
          }
        ]
      },
      bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
      bottomEnd: 'paging'
    },
    language: {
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
            return 'Details of ' + (data.order_number || data.customer_name || 'order');
          }
        }),
        type: 'column',
        renderer: function (api, rowIdx, columns) {
          const data = columns.map(function (col) {
            return col.title !== '' ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>` : '';
          }).join('');
          if (!data) return false;
          const div = document.createElement('div');
          div.classList.add('table-responsive');
          const t = document.createElement('table');
          t.classList.add('table');
          t.innerHTML = `<tbody>${data}</tbody>`;
          div.appendChild(t);
          return div;
        }
      }
    }
  });

  document.querySelectorAll('[data-order-filter]').forEach((el) => {
    el.addEventListener('change', () => dtOrders.ajax.reload());
  });

  document.querySelector('#order-list-refresh')?.addEventListener('click', () => dtOrders.ajax.reload(null, false));

  document.addEventListener('click', async function (e) {
    const view = e.target.closest('.js-view-order');
    if (view) {
      e.preventDefault();
      const id = view.dataset.id;
      try {
        const payload = await requestJson(endpoint(showUrlTemplate, id));
        const modal = ensureModal();
        const body = modal.querySelector('#order-details-modal-body');
        const receipt = modal.querySelector('#order-details-receipt-link');
        body.innerHTML = detailsHtml(payload);
        receipt.href = endpoint(receiptUrlTemplate, id);
        bootstrap.Modal.getOrCreateInstance(modal).show();
      } catch (err) {
        window.alert(err.message || 'Could not load order.');
      }
      return;
    }

    const voidBtn = e.target.closest('.js-void-order');
    if (voidBtn && !voidBtn.classList.contains('disabled')) {
      e.preventDefault();
      const id = voidBtn.dataset.id;
      const reason = window.prompt('Reason for voiding this order?', 'Voided by employee');
      if (reason === null) return;
      if (!window.confirm('Void this order and restore stock?')) return;

      try {
        await requestJson(endpoint(voidUrlTemplate, id), {
          method: 'POST',
          body: JSON.stringify({ reason, restore_stock: true }),
        });
        dtOrders.ajax.reload(null, false);
      } catch (err) {
        window.alert(err.message || 'Could not void order.');
      }
    }
  });

  setTimeout(() => {
    const elementsToModify = [
      { selector: '.dt-buttons .btn', classToRemove: 'btn-secondary', classToAdd: 'btn-label-secondary' },
      { selector: '.dt-buttons .btn-primary', classToRemove: 'btn-label-secondary', classToAdd: 'btn-primary' },
      { selector: '.dt-search .form-control', classToRemove: 'form-control-sm', classToAdd: 'ms-0' },
      { selector: '.dt-length .form-select', classToRemove: 'form-select-sm' },
      { selector: '.dt-length', classToAdd: 'mt-md-6 mt-0' },
      { selector: '.dt-layout-table', classToRemove: 'row mt-2' },
      { selector: '.dt-layout-end', classToAdd: 'px-3 mt-0' },
      { selector: '.dt-layout-end .dt-buttons', classToAdd: 'gap-2 px-3 mt-0 mb-md-0 mb-6' },
      { selector: '.dt-layout-end .dt-buttons .btn-group', classToAdd: 'mx-auto' },
      { selector: '.dt-layout-start', classToAdd: 'px-3 mt-0' },
      { selector: '.dt-layout-full', classToRemove: 'col-md col-12', classToAdd: 'table-responsive' }
    ];

    elementsToModify.forEach(({ selector, classToRemove, classToAdd }) => {
      document.querySelectorAll(selector).forEach((element) => {
        if (classToRemove) classToRemove.split(' ').forEach((className) => element.classList.remove(className));
        if (classToAdd) classToAdd.split(' ').forEach((className) => element.classList.add(className));
      });
    });
  }, 100);
});