/**
 * app-ecommerce-order-details - RawNode order details
 */
'use strict';

(function () {
  const page = document.querySelector('#order-details-page');
  if (!page) return;

  const urlParams = new URLSearchParams(window.location.search);
  const orderId = page.dataset.orderId || urlParams.get('id') || urlParams.get('order') || 'latest';
  const orderUrlTemplate = page.dataset.orderUrl || '/admin/orders/:id/details';
  const receiptUrlTemplate = page.dataset.receiptUrl || '/admin/orders/:id/receipt';
  const voidUrlTemplate = page.dataset.voidUrl || '/admin/orders/:id/void';
  const listUrl = page.dataset.listUrl || '/app-ecommerce-order-list';

  let detailsTable = null;
  let currentOrder = null;

  function endpoint(template, id = orderId) {
    return String(template).replace(':id', encodeURIComponent(id || 'latest'));
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[<>&"]/g, function (char) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char];
    });
  }

  function text(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = value ?? '';
  }

  function html(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.innerHTML = value ?? '';
  }

  function setBadge(selector, label, className) {
    const el = document.querySelector(selector);
    if (!el) return;
    el.className = `badge ${className || 'bg-label-secondary'} me-1 ms-2`;
    el.textContent = label || '';
  }


  function normalizeOrderPayload(payload) {
    const order = payload?.details || payload?.order || payload?.data || payload || {};

    const normalized = {
      ...order,
      line_items: order.line_items || order.items || [],
      created_at_display: order.created_at_display || order.created_at_text || order.created_at_label || '',
      subtotal_display: order.subtotal_display || order.display_subtotal || order.displaySubtotal || '',
      discount_display: order.discount_display || order.display_discount || order.displayDiscount || '',
      tax_display: order.tax_display || order.display_tax || order.displayTax || '',
      total_display: order.total_display || order.display_total || order.displayTotal || '',
      amount_paid_display: order.amount_paid_display || order.display_amount_paid || order.displayPaid || '',
      balance_due_display: order.balance_due_display || order.display_balance_due || order.displayBalance || '',
      payment_badge_class: order.payment_badge_class || order.payment_class || order.payment_status_class || 'bg-label-secondary',
      status_badge_class: order.status_badge_class || order.status_class || 'bg-label-secondary',
    };

    return normalized;
  }

  function initials(name) {
    return String(name || 'WC')
      .match(/\b\w/g)
      ?.slice(0, 2)
      .join('')
      .toUpperCase() || 'WC';
  }

  function productAvatar(row) {
    if (row.image) {
      return `<img src="${escapeHtml(row.image)}" alt="${escapeHtml(row.product_name)}" class="rounded-2">`;
    }

    return `<span class="avatar-initial rounded-2 bg-label-primary">${escapeHtml(initials(row.product_name))}</span>`;
  }

  function renderItemsTable(items) {
    const tableEl = document.querySelector('.datatables-order-details');
    if (!tableEl) return;

    if (detailsTable && typeof detailsTable.destroy === 'function') {
      detailsTable.destroy();
      tableEl.querySelector('tbody')?.remove();
    }

    detailsTable = new DataTable(tableEl, {
      data: items,
      columns: [
        { data: 'id' },
        { data: 'product_name' },
        { data: 'display_price' },
        { data: 'quantity' },
        { data: 'display_total' }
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
          responsivePriority: 1,
          searchable: false,
          orderable: false,
          render: function (data, type, full) {
            return `
              <div class="d-flex justify-content-start align-items-center text-nowrap">
                <div class="avatar-wrapper">
                  <div class="avatar avatar-sm me-3">${productAvatar(full)}</div>
                </div>
                <div class="d-flex flex-column">
                  <h6 class="text-body mb-0">${escapeHtml(full.product_name)}</h6>
                  <small>${escapeHtml(full.product_info || full.sku || '')}</small>
                </div>
              </div>`;
          }
        },
        {
          targets: 2,
          searchable: false,
          orderable: false,
          render: function (data) { return `<span>${escapeHtml(data)}</span>`; }
        },
        {
          targets: 3,
          searchable: false,
          orderable: false,
          render: function (data) { return `<span class="text-body">${escapeHtml(data)}</span>`; }
        },
        {
          targets: 4,
          searchable: false,
          orderable: false,
          render: function (data) { return `<span class="text-body fw-medium">${escapeHtml(data)}</span>`; }
        }
      ],
      order: [1, 'asc'],
      paging: false,
      searching: false,
      info: false,
      layout: {
        topStart: {
          rowClass: 'row card-header border-bottom mx-0 px-3',
          features: [makeTableTitle()]
        },
        topEnd: { features: [makeTableAction()] },
        bottomStart: { features: [] },
        bottomEnd: { features: [] }
      },
      responsive: {
        details: {
          display: DataTable.Responsive.display.modal({
            header: function (row) {
              const data = row.data();
              return `Details of ${data.product_name}`;
            }
          }),
          type: 'column',
          renderer: function (api, rowIdx, columns) {
            const rows = columns
              .map(function (col) {
                return col.title !== ''
                  ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>`
                  : '';
              })
              .join('');

            if (!rows) return false;
            const div = document.createElement('div');
            div.classList.add('table-responsive');
            div.innerHTML = `<table class="table"><tbody>${rows}</tbody></table>`;
            return div;
          }
        }
      }
    });
  }

  function makeTableTitle() {
    const title = document.createElement('h5');
    title.classList.add('card-title', 'mb-0');
    title.textContent = 'Order details';
    return title;
  }

  function makeTableAction() {
    const wrapper = document.createElement('div');
    wrapper.className = 'd-flex gap-2';
    wrapper.innerHTML = `
      <a class="btn btn-sm btn-label-secondary" href="${escapeHtml(listUrl)}">Back to orders</a>
      <button type="button" class="btn btn-sm btn-primary js-print-order">Print receipt</button>`;
    wrapper.querySelector('.js-print-order')?.addEventListener('click', printReceipt);
    return wrapper;
  }

  function renderTimeline(order) {
    const items = Array.isArray(order.timeline) ? order.timeline : [];
    const htmlItems = items.map((item, index) => {
      const isLast = index === items.length - 1;
      return `
        <li class="timeline-item timeline-item-transparent ${isLast ? 'border-transparent pb-0' : 'border-primary'}">
          <span class="timeline-point timeline-point-${escapeHtml(item.state || 'primary')}"></span>
          <div class="timeline-event ${isLast ? 'pb-0' : ''}">
            <div class="timeline-header">
              <h6 class="mb-0">${escapeHtml(item.title)}</h6>
              <small class="text-body-secondary">${escapeHtml(item.time || '')}</small>
            </div>
            <p class="mt-3 mb-0">${escapeHtml(item.body || '')}</p>
          </div>
        </li>`;
    }).join('');

    html('#order-timeline', htmlItems || '<li class="timeline-item border-transparent"><p class="mb-0">No activity yet.</p></li>');
  }

  function renderOrder(order) {
    currentOrder = order;

    text('#order-title', `Order ${order.order_number || order.id || ''}`);
    text('#order-date', order.created_at_display || '');
    setBadge('#order-payment-badge', order.payment_status_label, order.payment_badge_class);
    setBadge('#order-status-badge', order.status_label, order.status_badge_class);

    text('#subtotal-value', order.subtotal_display);
    text('#discount-value', order.discount_display);
    text('#tax-value', order.tax_display);
    text('#total-value', order.total_display);
    text('#paid-value', order.amount_paid_display);
    text('#balance-value', order.balance_due_display);

    text('#customer-name', order.customer_name || 'Walk-in customer');
    text('#customer-id', order.customer_phone ? `Phone: ${order.customer_phone}` : 'Walk-in sale');
    text('#customer-phone', order.customer_phone || 'Not provided');
    text('#customer-orders', `${order.item_count || 0} item${Number(order.item_count || 0) === 1 ? '' : 's'}`);
    text('#customer-avatar-initials', initials(order.customer_name || 'Walk-in customer'));

    text('#employee-name', order.employee_name || 'Employee');
    text('#payment-method', order.payment_method_label || order.payment_method || 'Cash');
    text('#payment-type', order.payment_type_label || order.payment_type || 'Paid in full');
    text('#table-number', order.table_number || 'Counter / Walk-in');
    text('#order-notes', order.notes || 'No notes recorded.');

    const detailsUrl = `/app-ecommerce-order-details?id=${encodeURIComponent(order.id || orderId)}`;
    const receiptUrl = endpoint(receiptUrlTemplate, order.id || orderId);

    document.querySelectorAll('[data-order-details-link]').forEach((el) => { el.href = detailsUrl; });
    document.querySelectorAll('[data-receipt-link]').forEach((el) => { el.href = receiptUrl; });

    renderItemsTable(order.line_items || []);
    renderTimeline(order);
  }

  async function fetchJson(url, options) {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      credentials: 'same-origin',
      ...(options || {})
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.message || `Request failed with ${response.status}`);
    }

    return payload;
  }

  async function loadOrder() {
    try {
      const payload = await fetchJson(endpoint(orderUrlTemplate));
      renderOrder(normalizeOrderPayload(payload));
    } catch (err) {
      console.error('[Order Details] load failed:', err);
      html('#order-details-alert', `<div class="alert alert-danger" role="alert">${escapeHtml(err.message || 'Could not load order details.')}</div>`);
    }
  }

  function printReceipt() {
    const id = currentOrder?.id || orderId;
    window.open(endpoint(receiptUrlTemplate, id), '_blank', 'noopener');
  }

  async function voidOrder() {
    if (!currentOrder) return;

    const result = await Swal.fire({
      title: 'Void this order?',
      text: 'This will mark the order as voided and restore product stock by default.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, void order',
      customClass: {
        confirmButton: 'btn btn-danger me-2 waves-effect waves-light',
        cancelButton: 'btn btn-label-secondary waves-effect waves-light'
      },
      buttonsStyling: false
    });

    if (!result.value) return;

    try {
      const payload = await fetchJson(endpoint(voidUrlTemplate, currentOrder.id || orderId), {
        method: 'POST',
        body: JSON.stringify({ restore_stock: true, reason: 'Voided from order details page' })
      });

      renderOrder(normalizeOrderPayload(payload.order ? payload : { order: currentOrder }));
      await Swal.fire({
        icon: 'success',
        title: 'Voided',
        text: payload.message || 'Order was voided successfully.',
        customClass: { confirmButton: 'btn btn-success waves-effect waves-light' },
        buttonsStyling: false
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'Could not void order',
        text: err.message || 'Try again.',
        customClass: { confirmButton: 'btn btn-primary waves-effect waves-light' },
        buttonsStyling: false
      });
    }
  }

  document.querySelector('.delete-order')?.addEventListener('click', voidOrder);
  document.querySelector('#print-order-receipt')?.addEventListener('click', printReceipt);

  loadOrder();
})();