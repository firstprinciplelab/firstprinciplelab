/**
 * Mama Africa VIP POS / Place Order page.
 */
'use strict';

(function () {
  const page = document.querySelector('#pos-order-page');
  if (!page) return;

  const productsUrl = page.dataset.productsUrl || '/admin/sales/products';
  const storeUrl = page.dataset.storeUrl || '/admin/orders';
  const ordersUrl = page.dataset.ordersUrl || '/app-ecommerce-order-list';

  const alertBox = document.querySelector('#pos-order-alert');
  const linesBody = document.querySelector('#pos-lines-body');
  const addLineButton = document.querySelector('#pos-add-line');
  const submitButton = document.querySelector('#pos-submit-order');
  const discountInput = document.querySelector('#pos-discount');
  const paymentType = document.querySelector('#pos-payment-type');
  const paymentMethod = document.querySelector('#pos-payment-method');
  const amountPaidInput = document.querySelector('#pos-amount-paid');

  const products = new Map();
  let currency = 'RWF';
  let lineCounter = 0;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  }

  function number(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function money(value) {
    return Math.round((number(value) + Number.EPSILON) * 100) / 100;
  }

  function formatMoney(value, curr = currency) {
    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency: curr || 'RWF',
        maximumFractionDigits: curr === 'RWF' ? 0 : 2,
      }).format(number(value));
    } catch {
      return `${curr || 'RWF'} ${number(value).toLocaleString()}`;
    }
  }

  function showAlert(type, message) {
    if (!alertBox) return;
    alertBox.innerHTML = `<div class="alert alert-${type} mb-4" role="alert">${escapeHtml(message || '')}</div>`;
  }

  function productOptionsHtml(selectedId = '') {
    const options = ['<option value="">Select product</option>'];
    for (const product of products.values()) {
      const selected = String(product.id) === String(selectedId) ? ' selected' : '';
      // const label = `${product.name} — ${formatMoney(product.price, product.currency)} — stock: ${product.stock}`;
       const label = `${product.name} — ${formatMoney(product.price, product.currency)}`;
      options.push(`<option value="${escapeHtml(product.id)}"${selected}>${escapeHtml(label)}</option>`);
    }
    return options.join('');
  }

  function refreshSelect2(row) {
    if (!window.jQuery || !jQuery.fn?.select2) return;
    const select = row ? jQuery(row).find('.pos-product-select') : jQuery('.pos-product-select');
    select.select2({ width: '100%', placeholder: 'Select product' });
  }

  function addLine(selectedId = '') {
    lineCounter += 1;
    const tr = document.createElement('tr');
    tr.dataset.line = String(lineCounter);
    tr.innerHTML = `
      <td>
        <select class="form-select pos-product-select" data-field="product_id">
          ${productOptionsHtml(selectedId)}
        </select>
        <small class="text-muted d-block mt-1 pos-stock-note"></small>
      </td>
      <td class="text-end pos-unit-price">${formatMoney(0)}</td>
      <td>
        <input type="number" min="1" step="1" value="1" class="form-control pos-quantity" data-field="quantity" />
      </td>
      <td class="text-end fw-medium pos-line-total">${formatMoney(0)}</td>
      <td class="text-end">
        <button type="button" class="btn btn-sm btn-text-danger rounded-pill btn-icon pos-remove-line" title="Remove">
          <i class="icon-base ti tabler-trash"></i>
        </button>
      </td>
    `;

    linesBody.appendChild(tr);
    refreshSelect2(tr);
    updateLine(tr);
    updateSummary();
  }

  function getRowProduct(row) {
    const id = row.querySelector('.pos-product-select')?.value || '';
    return products.get(String(id)) || null;
  }

  function updateLine(row) {
    const product = getRowProduct(row);
    const qtyInput = row.querySelector('.pos-quantity');
    const qty = Math.max(1, Math.floor(number(qtyInput?.value, 1)));
    if (qtyInput) qtyInput.value = String(qty);

    const unit = product ? money(product.price) : 0;
    const curr = product?.currency || currency;
    const total = money(unit * qty);

    row.querySelector('.pos-unit-price').textContent = formatMoney(unit, curr);
    row.querySelector('.pos-line-total').textContent = formatMoney(total, curr);
    row.querySelector('.pos-stock-note').textContent = product
      ? `SKU: ${product.sku || '—'} · Available: ${product.stock}`
      : '';

    row.dataset.price = String(unit);
    row.dataset.total = String(total);
    row.dataset.currency = curr;
  }

  function currentLines() {
    return [...linesBody.querySelectorAll('tr')]
      .map((row) => {
        const product = getRowProduct(row);
        const qty = Math.max(1, Math.floor(number(row.querySelector('.pos-quantity')?.value, 1)));
        return product ? { product, quantity: qty, row } : null;
      })
      .filter(Boolean);
  }

  function updateSummary() {
    const lines = currentLines();
    const firstCurrency = lines[0]?.product?.currency || currency;
    currency = firstCurrency;

    let subtotal = 0;
    for (const { row } of lines) {
      updateLine(row);
      subtotal += number(row.dataset.total, 0);
    }

    const discount = Math.min(subtotal, Math.max(0, number(discountInput?.value, 0)));
    const total = money(subtotal - discount);
    const payType = paymentType?.value || 'paid_in_full';
    let amountPaid = total;

    if (payType === 'partial') {
      amountPaidInput.readOnly = false;
      amountPaid = Math.min(total, Math.max(0, number(amountPaidInput.value, 0)));
    } else if (payType === 'unpaid') {
      amountPaidInput.readOnly = true;
      amountPaid = 0;
    } else {
      amountPaidInput.readOnly = true;
      amountPaid = total;
    }

    if (amountPaidInput) amountPaidInput.value = String(money(amountPaid));

    document.querySelector('#pos-subtotal').textContent = formatMoney(subtotal, firstCurrency);
    document.querySelector('#pos-total').textContent = formatMoney(total, firstCurrency);
    document.querySelector('#pos-balance-due').textContent = formatMoney(Math.max(0, total - amountPaid), firstCurrency);
  }

  async function loadProducts() {
    const response = await fetch(productsUrl, {
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'same-origin',
    });
    const json = await response.json().catch(() => ({}));

    if (!response.ok || !json.ok) {
      throw new Error(json.message || 'Could not load products.');
    }

    products.clear();
    for (const product of json.data || []) products.set(String(product.id), product);
  }

  function payload() {
    const payType = paymentType?.value || 'paid_in_full';
    return {
      customer_name: document.querySelector('#pos-customer-name')?.value || '',
      customer_phone: document.querySelector('#pos-customer-phone')?.value || '',
      table_number: document.querySelector('#pos-table-number')?.value || '',
      notes: document.querySelector('#pos-notes')?.value || '',
      discount_amount: number(discountInput?.value, 0),
      payment_type: payType,
      payment_method: paymentMethod?.value || 'cash',
      amount_paid: payType === 'paid_in_full' ? undefined : number(amountPaidInput?.value, 0),
      items: currentLines().map(({ product, quantity }) => ({
        product_id: product.id,
        quantity,
      })),
    };
  }

  function validatePayload(data) {
    if (!data.items.length) return 'Select at least one product.';
    for (const item of currentLines()) {
      if (item.quantity > number(item.product.stock, 0)) {
        return `${item.product.name} has only ${item.product.stock} in stock.`;
      }
    }
    return '';
  }

  async function submitOrder() {
    const data = payload();
    const error = validatePayload(data);
    if (error) {
      showAlert('danger', error);
      return;
    }

    submitButton.disabled = true;
    submitButton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Recording sale...';

    try {
      const response = await fetch(storeUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'same-origin',
        body: JSON.stringify(data),
      });
      const json = await response.json().catch(() => ({}));

      if (!response.ok || !json.ok) {
        throw new Error(json.message || 'Could not record sale.');
      }

      showAlert('success', `${json.message || 'Order recorded.'} Order: ${json.order?.order_number || ''}`);

      // Refresh stocks from the server, reset current order, and keep employee on the sale page.
      await loadProducts();
      linesBody.innerHTML = '';
      addLine();
      document.querySelector('#pos-customer-name').value = '';
      document.querySelector('#pos-customer-phone').value = '';
      document.querySelector('#pos-table-number').value = '';
      document.querySelector('#pos-notes').value = '';
      discountInput.value = '0';
      paymentType.value = 'paid_in_full';
      paymentMethod.value = 'cash';
      updateSummary();
    } catch (err) {
      showAlert('danger', err.message || 'Could not record sale.');
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = '<i class="icon-base ti tabler-receipt me-1"></i> Record sale';
    }
  }

  linesBody.addEventListener('change', (event) => {
    if (event.target.matches('.pos-product-select, .pos-quantity')) {
      const row = event.target.closest('tr');
      if (row) updateLine(row);
      updateSummary();
    }
  });

  linesBody.addEventListener('input', (event) => {
    if (event.target.matches('.pos-quantity')) updateSummary();
  });

  linesBody.addEventListener('click', (event) => {
    const button = event.target.closest('.pos-remove-line');
    if (!button) return;
    button.closest('tr')?.remove();
    if (!linesBody.querySelector('tr')) addLine();
    updateSummary();
  });

  addLineButton?.addEventListener('click', () => addLine());
  submitButton?.addEventListener('click', submitOrder);
  discountInput?.addEventListener('input', updateSummary);
  paymentType?.addEventListener('change', updateSummary);
  amountPaidInput?.addEventListener('input', updateSummary);

  loadProducts()
    .then(() => {
      if (!products.size) showAlert('warning', 'No active in-stock products were found. Add products or update stock first.');
      addLine();
    })
    .catch((err) => showAlert('danger', err.message || 'Could not load products.'));
})();