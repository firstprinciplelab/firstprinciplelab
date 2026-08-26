/**
 * app-ecommerce-order-list - RawNode / RawMongo orders
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  const page = document.querySelector('#order-list-page') || document.body;
  const table = document.querySelector('.datatables-order');

  if (!table) return;

  const ordersUrl = page.dataset.ordersUrl || '/admin/orders/datatable';
  const createUrl = page.dataset.createUrl || '/app-sales-create';
  const detailsUrl = page.dataset.detailsUrl || '/app-ecommerce-order-details';

  const borderColor = config?.colors?.borderColor || '#e7e7e8';
  const bodyBg = config?.colors?.bodyBg || '#fff';
  const headingColor = config?.colors?.headingColor || '#444';

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function money(value, currency) {
    const n = Number(value || 0);
    const cur = String(currency || 'RWF').toUpperCase();

    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency: cur,
        maximumFractionDigits: cur === 'RWF' ? 0 : 2
      }).format(n);
    } catch {
      return `${cur} ${Math.round(n).toLocaleString()}`;
    }
  }

  function dateTime(value) {
    const date = value ? new Date(value) : new Date();
    if (!Number.isFinite(date.getTime())) return '';

    return `${date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })}, ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
  }

  function initials(name) {
    const chars = String(name || 'Walk-in')
      .match(/\b\w/g);
    return (chars || ['W']).slice(0, 2).join('').toUpperCase();
  }

  function paymentBadge(row) {
    const status = String(row.payment_status || '').toLowerCase();
    const map = {
      paid: ['Paid', 'text-success'],
      partial: ['Partial', 'text-warning'],
      unpaid: ['Unpaid', 'text-danger'],
      failed: ['Failed', 'text-danger'],
      cancelled: ['Cancelled', 'text-secondary']
    };
    const [label, cls] = map[status] || [row.payment_status_label || status || 'Unknown', 'text-secondary'];

    return `<h6 class="mb-0 align-items-center d-flex w-px-100 ${cls}">
      <i class="icon-base ti tabler-circle-filled icon-12px me-1"></i>${escapeHtml(label)}
    </h6>`;
  }

  function statusBadge(row) {
    const status = String(row.status_raw || row.status_label || '').toLowerCase();
    const map = {
      completed: ['Completed', 'bg-label-success'],
      open: ['Open', 'bg-label-warning'],
      voided: ['Voided', 'bg-label-danger'],
      cancelled: ['Cancelled', 'bg-label-secondary'],
      refunded: ['Refunded', 'bg-label-info']
    };
    const [label, cls] = map[status] || [row.status_label || status || 'Unknown', 'bg-label-secondary'];

    return `<span class="badge px-2 ${cls} text-capitalized">${escapeHtml(label)}</span>`;
  }

  function methodMarkup(row) {
    const method = String(row.payment_method || row.method || 'cash').toLowerCase();
    const iconMap = {
      cash: 'cash',
      momo: 'mobilepay',
      card: 'mastercard',
      bank: 'bank',
      other: 'cash'
    };
    const icon = iconMap[method] || 'cash';
    const label = row.payment_method_label || method.toUpperCase();

    return `<div class="d-flex align-items-center text-nowrap">
      <img src="${assetsPath}img/icons/payments/${icon}.png" alt="${escapeHtml(method)}" width="29" onerror="this.style.display='none'">
      <span><i class="icon-base ti tabler-dots mt-1 me-1"></i>${escapeHtml(label)}</span>
    </div>`;
  }

  function updateSummary(summary) {
    if (!summary) return;

    const targets = {
      '[data-order-summary="todayTotal"]': summary.todayTotalFormatted,
      '[data-order-summary="grossTotal"]': summary.grossTotalFormatted,
      '[data-order-summary="paidTotal"]': summary.paidTotalFormatted,
      '[data-order-summary="balanceDue"]': summary.balanceDueFormatted,
      '[data-order-summary="todayOrders"]': summary.todayOrders,
      '[data-order-summary="totalOrders"]': summary.totalOrders,
      '[data-order-summary="paid"]': summary.paid,
      '[data-order-summary="partial"]': summary.partial,
      '[data-order-summary="unpaid"]': summary.unpaid,
      '[data-order-summary="voided"]': summary.voided
    };

    Object.entries(targets).forEach(([selector, value]) => {
      const el = document.querySelector(selector);
      if (el) el.textContent = value ?? '0';
    });
  }

  async function voidOrder(id, dt) {
    if (!id) return;
    if (!window.confirm('Void this order? This keeps the record but marks it as voided.')) return;

    const response = await fetch(`/admin/orders/${encodeURIComponent(id)}/void`, {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      credentials: 'same-origin',
      body: JSON.stringify({ reason: 'Voided from order list' })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.message || 'Could not void order.');

    dt.ajax.reload(null, false);
  }

  const dt = new DataTable(table, {
    ajax: function (_data, callback) {
      fetch(ordersUrl, {
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        credentials: 'same-origin'
      })
        .then((response) => response.json())
        .then((payload) => {
          updateSummary(payload.summary || {});
          callback({ data: payload.data || [] });
        })
        .catch((err) => {
          console.error('[RawNode Orders] failed to load:', err);
          callback({ data: [] });
        });
    },
    columns: [
      { data: 'id' },
      { data: 'id', orderable: false, render: DataTable.render.select() },
      { data: 'order_number' },
      { data: 'createdAt' },
      { data: 'customer' },
      { data: 'payment_status' },
      { data: 'status_raw' },
      { data: 'payment_method' },
      { data: 'id' }
    ],
    columnDefs: [
      {
        className: 'control',
        searchable: false,
        orderable: false,
        responsivePriority: 2,
        targets: 0,
        render: () => ''
      },
      {
        targets: 1,
        orderable: false,
        searchable: false,
        responsivePriority: 3,
        checkboxes: true,
        render: () => '<input type="checkbox" class="dt-checkboxes form-check-input">',
        checkboxes: { selectAllRender: '<input type="checkbox" class="form-check-input">' }
      },
      {
        targets: 2,
        responsivePriority: 1,
        render: function (_data, _type, row) {
          return `<div class="d-flex flex-column">
            <a href="${detailsUrl}?id=${encodeURIComponent(row.id)}" class="text-heading fw-medium">#${escapeHtml(row.order_number || row.order)}</a>
            <small class="text-muted">${escapeHtml(row.first_item || '')}</small>
          </div>`;
        }
      },
      {
        targets: 3,
        render: function (_data, _type, row) {
          return `<span class="text-nowrap">${escapeHtml(dateTime(row.createdAt || row.date))}</span>`;
        }
      },
      {
        targets: 4,
        responsivePriority: 1,
        render: function (_data, _type, row) {
          const name = row.customer || row.customer_name || 'Walk-in Customer';
          const secondary = row.email || row.customer_phone || row.table_number || row.employee_name || '';

          return `<div class="d-flex justify-content-start align-items-center order-name text-nowrap">
            <div class="avatar-wrapper">
              <div class="avatar avatar-sm me-3">
                <span class="avatar-initial rounded-circle bg-label-primary">${escapeHtml(initials(name))}</span>
              </div>
            </div>
            <div class="d-flex flex-column">
              <h6 class="m-0 text-heading">${escapeHtml(name)}</h6>
              <small>${escapeHtml(secondary)}</small>
            </div>
          </div>`;
        }
      },
      {
        targets: 5,
        render: function (_data, _type, row) {
          return paymentBadge(row);
        }
      },
      {
        targets: 6,
        render: function (_data, _type, row) {
          return `<div class="d-flex flex-column gap-1">
            ${statusBadge(row)}
            <small class="text-muted">${escapeHtml(row.total_formatted || money(row.total, row.currency))}</small>
          </div>`;
        }
      },
      {
        targets: 7,
        render: function (_data, _type, row) {
          return methodMarkup(row);
        }
      },
      {
        targets: -1,
        title: 'Actions',
        searchable: false,
        orderable: false,
        render: function (_data, _type, row) {
          return `<div class="d-flex justify-content-sm-start align-items-sm-center">
            <a href="${detailsUrl}?id=${encodeURIComponent(row.id)}" class="btn btn-text-secondary rounded-pill waves-effect btn-icon" title="View">
              <i class="icon-base ti tabler-eye"></i>
            </a>
            <button class="btn btn-text-secondary rounded-pill waves-effect btn-icon dropdown-toggle hide-arrow" data-bs-toggle="dropdown">
              <i class="icon-base ti tabler-dots-vertical"></i>
            </button>
            <div class="dropdown-menu dropdown-menu-end m-0">
              <a href="${detailsUrl}?id=${encodeURIComponent(row.id)}" class="dropdown-item">View</a>
              <a href="${createUrl}" class="dropdown-item">New Sale</a>
              <a href="javascript:void(0);" class="dropdown-item text-danger void-record" data-id="${escapeHtml(row.id)}">Void</a>
            </div>
          </div>`;
        }
      }
    ],
    select: {
      style: 'multi',
      selector: 'td:nth-child(2)'
    },
    order: [[3, 'desc']],
    layout: {
      topStart: {
        search: {
          placeholder: 'Search orders',
          text: '_INPUT_'
        }
      },
      topEnd: {
        rowClass: 'row mx-3 my-0 justify-content-between',
        features: [
          {
            pageLength: {
              menu: [7, 10, 25, 50, 100],
              text: '_MENU_'
            }
          },
          {
            buttons: [
              {
                extend: 'collection',
                className: 'btn btn-label-primary dropdown-toggle',
                text: '<span class="d-flex align-items-center gap-1"><i class="icon-base ti tabler-upload icon-xs"></i> <span class="d-none d-sm-inline-block">Export</span></span>',
                buttons: [
                  {
                    extend: 'print',
                    text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-printer me-1"></i>Print</span>',
                    exportOptions: { columns: [2, 3, 4, 5, 6, 7] },
                    customize: function (win) {
                      win.document.body.style.color = headingColor;
                      win.document.body.style.borderColor = borderColor;
                      win.document.body.style.backgroundColor = bodyBg;
                      const exportedTable = win.document.body.querySelector('table');
                      exportedTable?.classList.add('compact');
                    }
                  },
                  { extend: 'csv', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-file me-1"></i>Csv</span>', exportOptions: { columns: [2, 3, 4, 5, 6, 7] } },
                  { extend: 'excel', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-upload me-1"></i>Excel</span>', exportOptions: { columns: [2, 3, 4, 5, 6, 7] } },
                  { extend: 'pdf', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-file-text me-1"></i>Pdf</span>', exportOptions: { columns: [2, 3, 4, 5, 6, 7] } }
                ]
              },
              {
                text: '<i class="icon-base ti tabler-cash-register me-0 me-sm-1 icon-16px"></i><span class="d-none d-sm-inline-block">Sell / Place Order</span>',
                className: 'add-new btn btn-primary',
                action: function () {
                  window.location.href = createUrl;
                }
              }
            ]
          }
        ]
      },
      bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
      bottomEnd: 'paging'
    },
    responsive: {
      details: {
        display: DataTable.Responsive.display.modal({
          header: function (row) {
            const data = row.data();
            return `Order #${data.order_number || data.order}`;
          }
        }),
        type: 'column',
        renderer: function (_api, _rowIdx, columns) {
          const rows = columns
            .map(function (col) {
              return col.title !== ''
                ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>`
                : '';
            })
            .join('');

          if (!rows) return false;
          const table = document.createElement('table');
          table.classList.add('table');
          table.innerHTML = `<tbody>${rows}</tbody>`;
          return table;
        }
      }
    }
  });

  table.addEventListener('click', function (event) {
    const action = event.target.closest('.void-record');
    if (!action) return;

    event.preventDefault();
    voidOrder(action.dataset.id, dt).catch((err) => {
      window.alert(err.message || 'Could not void order.');
    });
  });

  setTimeout(() => {
    document.querySelectorAll('.dt-buttons .btn').forEach(btn => btn.classList.remove('btn-secondary'));
  }, 100);
});