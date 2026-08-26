/**
 * Mama Africa VIP - Enterprise Invoice Creator
 * Browser calculations are advisory; the server recalculates and validates all totals.
 */
'use strict';

(() => {
  const root = document.getElementById('invoice-add-page');
  if (!root) return;

  if (root.dataset.invoiceAddBooted === '1') return;
  root.dataset.invoiceAddBooted = '1';

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const state = {
    products: [],
    productMap: new Map(),
    customers: [],
    customerMap: new Map(),
    currencies: [],
    units: [],
    company: {},
    config: {},
    lines: [],
    defaults: {},
    dirty: false,
    saving: false,
    localTimer: null,
    abort: new AbortController(),
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    })[char]);
  }

  function clean(value) {
    return String(value ?? '').trim();
  }

  function num(value, fallback = 0) {
    const out = Number(value);
    return Number.isFinite(out) ? out : fallback;
  }

  function round(value) {
    return Math.round((num(value, 0) + Number.EPSILON) * 100) / 100;
  }

  function uid(prefix = 'line') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function endpoint(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(id || ''));
  }

  function today() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatMoney(value, currency = $('#invoice-add-currency')?.value || state.defaults.currency || 'RWF') {
    const code = clean(currency || 'RWF').toUpperCase();
    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency: code,
        maximumFractionDigits: code === 'RWF' ? 0 : 2,
      }).format(num(value, 0));
    } catch {
      return `${code} ${num(value, 0).toLocaleString()}`;
    }
  }

  function alertMarkup(type, message) {
    return `<div class="alert alert-${esc(type)} alert-dismissible" role="alert">
      ${esc(message)}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function showAlert(type, message) {
    const target = $('#invoice-add-alert');
    if (target) target.innerHTML = message ? alertMarkup(type, message) : '';
  }

  function setButtonLoading(button, loading, text = 'Working…') {
    if (!button) return;
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = Boolean(loading);
    button.innerHTML = loading ? text : button.dataset.originalHtml;
  }

  async function requestJson(url, options = {}) {
    if (!url) throw new Error('The requested invoice endpoint is not configured.');

    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    const init = {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: state.abort.signal,
      ...options,
      headers,
    };

    if (init.body && !(init.body instanceof FormData) && typeof init.body !== 'string') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      init.body = JSON.stringify(init.body);
    }

    const response = await fetch(url, init);
    const contentType = response.headers.get('content-type') || '';
    let result = {};

    if (contentType.includes('application/json')) {
      result = await response.json().catch(() => ({}));
    } else {
      const text = await response.text().catch(() => '');
      result = { message: text ? text.slice(0, 500) : '' };
    }

    if (!response.ok || result.ok === false) {
      const error = new Error(result.message || `Request failed with HTTP ${response.status}.`);
      error.response = response;
      error.result = result;
      error.status = response.status;
      error.code = result.code;
      throw error;
    }

    return result;
  }

  function navigate(url) {
    if (!url) return;
    if (window.RawNode?.sdspa?.navigate) {
      window.RawNode.sdspa.navigate(url).catch(() => { window.location.href = url; });
      return;
    }
    window.location.href = url;
  }

  function localDraftKey() {
    const userId = clean(root.dataset.userId || 'anonymous');
    return `mav:invoice:add:v1:${userId}`;
  }

  function localSnapshot() {
    return {
      saved_at: new Date().toISOString(),
      client_request_id: $('#invoice-add-client-request-id')?.value || '',
      issue_date: $('#invoice-add-issue-date')?.value || '',
      due_date: $('#invoice-add-due-date')?.value || '',
      currency: $('#invoice-add-currency')?.value || 'RWF',
      customer: customerPayload(),
      line_items: state.lines.map((line) => ({ ...line })),
      additional_discount_amount: num($('#invoice-add-extra-discount')?.value, 0),
      additional_tax_amount: num($('#invoice-add-extra-tax')?.value, 0),
      purchase_order_number: $('#invoice-add-po-number')?.value || '',
      payment_terms_days: num($('#invoice-add-payment-terms-days')?.value, 0),
      accepted_payment_methods: selectedValues($('#invoice-add-payment-methods')),
      show_payment_terms: Boolean($('#invoice-add-show-terms')?.checked),
      show_client_notes: Boolean($('#invoice-add-show-notes')?.checked),
      show_payment_stub: Boolean($('#invoice-add-show-stub')?.checked),
      notes: $('#invoice-add-notes')?.value || '',
      terms: $('#invoice-add-terms')?.value || '',
      email_subject: $('#invoice-add-email-subject')?.value || '',
      email_message: $('#invoice-add-email-message')?.value || '',
    };
  }

  function saveLocalDraft() {
    if (!state.dirty) return;
    try {
      localStorage.setItem(localDraftKey(), JSON.stringify(localSnapshot()));
    } catch {}
  }

  function queueLocalDraft() {
    clearTimeout(state.localTimer);
    state.localTimer = setTimeout(saveLocalDraft, 350);
  }

  function clearLocalDraft() {
    try { localStorage.removeItem(localDraftKey()); } catch {}
    $('#invoice-add-local-draft')?.classList.add('d-none');
  }

  function readLocalDraft() {
    try {
      const raw = localStorage.getItem(localDraftKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.line_items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function markDirty() {
    state.dirty = true;
    queueLocalDraft();
  }

  function normalizeLine(line = {}) {
    return {
      line_id: clean(line.line_id) || uid(),
      product_id: clean(line.product_id),
      product_name: clean(line.product_name),
      sku: clean(line.sku),
      description: clean(line.description),
      unit: clean(line.unit) || 'each',
      quantity: Math.max(0, num(line.quantity, 1)),
      unit_price: Math.max(0, num(line.unit_price, 0)),
      discount_rate: Math.max(0, Math.min(100, num(line.discount_rate, 0))),
      tax_rate: Math.max(0, Math.min(100, num(line.tax_rate, 0))),
    };
  }

  function emptyLine() {
    return normalizeLine({ quantity: 1, unit: 'each' });
  }

  function calculateLine(line) {
    const quantity = Math.max(0, num(line.quantity, 0));
    const unitPrice = Math.max(0, num(line.unit_price, 0));
    const subtotal = round(quantity * unitPrice);
    const discount = round(subtotal * (Math.max(0, Math.min(100, num(line.discount_rate, 0))) / 100));
    const taxable = round(Math.max(0, subtotal - discount));
    const tax = round(taxable * (Math.max(0, Math.min(100, num(line.tax_rate, 0))) / 100));
    return {
      subtotal,
      discount,
      tax,
      total: round(taxable + tax),
    };
  }

  function totals() {
    const summary = state.lines.reduce((out, line) => {
      const calculated = calculateLine(line);
      out.subtotal += calculated.subtotal;
      out.discount += calculated.discount;
      out.tax += calculated.tax;
      out.linesTotal += calculated.total;
      return out;
    }, { subtotal: 0, discount: 0, tax: 0, linesTotal: 0 });

    const extraDiscount = Math.max(0, num($('#invoice-add-extra-discount')?.value, 0));
    const extraTax = Math.max(0, num($('#invoice-add-extra-tax')?.value, 0));
    summary.extraDiscount = round(extraDiscount);
    summary.extraTax = round(extraTax);
    summary.total = round(Math.max(0, summary.linesTotal - summary.extraDiscount) + summary.extraTax);
    return summary;
  }

  function renderTotals() {
    const value = totals();
    const currency = $('#invoice-add-currency')?.value || 'RWF';
    const set = (selector, amount) => {
      const element = $(selector);
      if (element) element.textContent = formatMoney(amount, currency);
    };
    set('#invoice-add-subtotal', value.subtotal);
    set('#invoice-add-line-discount', value.discount);
    set('#invoice-add-line-tax', value.tax);
    set('#invoice-add-extra-discount-display', value.extraDiscount);
    set('#invoice-add-extra-tax-display', value.extraTax);
    set('#invoice-add-total', value.total);
  }

  function productOptions(selected = '') {
    const options = ['<option value="">Manual item / service</option>'];
    for (const product of state.products) {
      const suffix = [product.sku, formatMoney(product.price, product.currency), `Stock ${num(product.stock, 0)}`]
        .filter(Boolean)
        .join(' · ');
      options.push(`<option value="${esc(product.id)}" ${String(product.id) === String(selected) ? 'selected' : ''}>${esc(product.name)}${suffix ? ` — ${esc(suffix)}` : ''}</option>`);
    }
    return options.join('');
  }

  function unitOptions(selected = 'each') {
    return state.units.map((unit) => `<option value="${esc(unit)}" ${unit === selected ? 'selected' : ''}>${esc(unit.replace(/_/g, ' '))}</option>`).join('');
  }

  function renderLines() {
    const target = $('#invoice-add-lines');
    if (!target) return;

    if (!state.lines.length) {
      target.innerHTML = `<div class="invoice-empty-lines">
        <i class="icon-base ti tabler-file-invoice icon-36px mb-2"></i>
        <div class="fw-semibold">No invoice items yet</div>
        <div class="small">Add a catalog product or a manual service line.</div>
      </div>`;
      renderTotals();
      return;
    }

    target.innerHTML = state.lines.map((line, index) => {
      const calc = calculateLine(line);
      return `<div class="invoice-line-card mb-3" data-line-id="${esc(line.line_id)}">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <div class="fw-semibold">Item ${index + 1}</div>
          <span class="badge bg-label-secondary">${esc(formatMoney(calc.total))}</span>
        </div>
        <div class="invoice-line-grid">
          <div class="invoice-line-product">
            <label class="form-label">Catalog Product</label>
            <select class="form-select" data-line-field="product_id">${productOptions(line.product_id)}</select>
          </div>
          <div class="invoice-line-description">
            <label class="form-label">Item / Service</label>
            <input class="form-control" data-line-field="product_name" value="${esc(line.product_name)}" maxlength="180" placeholder="Item name" />
          </div>
          <div>
            <label class="form-label">Unit</label>
            <select class="form-select" data-line-field="unit">${unitOptions(line.unit)}</select>
          </div>
          <div>
            <label class="form-label">Qty</label>
            <input type="number" class="form-control" data-line-field="quantity" min="0.0001" step="0.01" value="${esc(line.quantity)}" />
          </div>
          <div>
            <label class="form-label">Unit Price</label>
            <input type="number" class="form-control" data-line-field="unit_price" min="0" step="0.01" value="${esc(line.unit_price)}" />
          </div>
          <div>
            <label class="form-label">Discount %</label>
            <input type="number" class="form-control" data-line-field="discount_rate" min="0" max="100" step="0.01" value="${esc(line.discount_rate)}" />
          </div>
          <div>
            <label class="form-label">Tax %</label>
            <input type="number" class="form-control" data-line-field="tax_rate" min="0" max="100" step="0.01" value="${esc(line.tax_rate)}" />
          </div>
          <div>
            <label class="form-label">Line Total</label>
            <div class="invoice-line-total">${esc(formatMoney(calc.total))}</div>
          </div>
          <div class="invoice-line-remove">
            <button type="button" class="btn btn-icon btn-label-danger" data-line-remove="${esc(line.line_id)}" aria-label="Remove item">
              <i class="icon-base ti tabler-trash"></i>
            </button>
          </div>
        </div>
        <div class="row g-3 mt-1">
          <div class="col-md-3">
            <label class="form-label">SKU</label>
            <input class="form-control readonly-field" data-line-field="sku" value="${esc(line.sku)}" readonly />
          </div>
          <div class="col-md-9">
            <label class="form-label">Description</label>
            <textarea class="form-control" rows="2" data-line-field="description" maxlength="1000">${esc(line.description)}</textarea>
          </div>
        </div>
      </div>`;
    }).join('');

    renderTotals();
  }

  function fillProduct(line, productId) {
    const product = state.productMap.get(String(productId));
    if (!product) {
      line.product_id = '';
      return;
    }

    line.product_id = String(product.id);
    line.product_name = product.name || '';
    line.sku = product.sku || '';
    line.description = product.description || '';
    line.unit_price = Math.max(0, num(product.price, 0));

    const invoiceCurrency = $('#invoice-add-currency')?.value || state.defaults.currency || 'RWF';
    if (product.currency && product.currency !== invoiceCurrency) {
      showAlert('warning', `The selected product uses ${product.currency}. The invoice currently uses ${invoiceCurrency}; choose one currency before saving.`);
    }
  }

  function selectedValues(select) {
    if (!select) return [];
    return Array.from(select.selectedOptions || []).map((option) => option.value).filter(Boolean);
  }

  function setSelectedValues(select, values = []) {
    if (!select) return;
    const selected = new Set(Array.isArray(values) ? values.map(String) : []);
    Array.from(select.options || []).forEach((option) => {
      option.selected = selected.has(String(option.value));
    });
    if (window.jQuery?.fn?.select2 && window.jQuery(select).data('select2')) {
      window.jQuery(select).trigger('change.select2');
    }
  }

  function setCurrencyOptions(selected) {
    const select = $('#invoice-add-currency');
    if (!select) return;
    select.innerHTML = state.currencies.map((currency) => `<option value="${esc(currency)}">${esc(currency)}</option>`).join('');
    select.value = selected || state.defaults.currency || 'RWF';
  }

  function setPaymentOptions(selected = []) {
    const select = $('#invoice-add-payment-methods');
    if (!select) return;
    const methods = [
      ['cash', 'Cash'],
      ['mobile_money', 'Mobile Money'],
      ['card', 'Card'],
      ['bank_transfer', 'Bank Transfer'],
      ['cheque', 'Cheque'],
      ['other', 'Other'],
    ];
    select.innerHTML = methods.map(([value, text]) => `<option value="${value}">${text}</option>`).join('');
    setSelectedValues(select, selected);
  }

  function setCustomerOptions() {
    const select = $('#invoice-add-customer-select');
    if (!select) return;
    select.innerHTML = '<option value="">Choose a saved customer…</option>' + state.customers.map((customer) => {
      const subtitle = [customer.company, customer.email, customer.phone].filter(Boolean).join(' · ');
      return `<option value="${esc(customer.id || customer.email || customer.phone || customer.name)}">${esc(customer.name)}${subtitle ? ` — ${esc(subtitle)}` : ''}</option>`;
    }).join('');
  }

  function applyCustomer(customer) {
    if (!customer) return;
    $('#invoice-add-client-id').value = customer.id || '';
    $('#invoice-add-client-name').value = customer.name || '';
    $('#invoice-add-client-company').value = customer.company || '';
    $('#invoice-add-client-email').value = customer.email || '';
    $('#invoice-add-client-phone').value = customer.phone || '';
    $('#invoice-add-client-tax-id').value = customer.tax_id || '';
    const address = customer.billing_address || {};
    $('#invoice-add-address-line1').value = address.line1 || address.address || '';
    $('#invoice-add-address-line2').value = address.line2 || '';
    $('#invoice-add-address-city').value = address.city || '';
    $('#invoice-add-address-state').value = address.state || address.province || '';
    $('#invoice-add-address-country').value = address.country || 'Rwanda';
    markDirty();
  }

  function customerPayload() {
    return {
      client_id: $('#invoice-add-client-id')?.value || '',
      client_name: $('#invoice-add-client-name')?.value || '',
      client_company: $('#invoice-add-client-company')?.value || '',
      client_email: $('#invoice-add-client-email')?.value || '',
      client_phone: $('#invoice-add-client-phone')?.value || '',
      client_tax_id: $('#invoice-add-client-tax-id')?.value || '',
      billing_address: {
        line1: $('#invoice-add-address-line1')?.value || '',
        line2: $('#invoice-add-address-line2')?.value || '',
        city: $('#invoice-add-address-city')?.value || '',
        state: $('#invoice-add-address-state')?.value || '',
        country: $('#invoice-add-address-country')?.value || 'Rwanda',
      },
    };
  }

  function buildPayload(action) {
    const summary = totals();
    return {
      client_request_id: $('#invoice-add-client-request-id')?.value || uid('invoice'),
      client_created_at: new Date().toISOString(),
      create_source: 'invoice_add_page',
      action,
      issue_date: $('#invoice-add-issue-date')?.value || today(),
      due_date: $('#invoice-add-due-date')?.value || '',
      currency: $('#invoice-add-currency')?.value || 'RWF',
      ...customerPayload(),
      line_items: state.lines.map((line) => ({
        ...line,
        quantity: num(line.quantity, 0),
        unit_price: num(line.unit_price, 0),
        discount_rate: num(line.discount_rate, 0),
        tax_rate: num(line.tax_rate, 0),
      })),
      additional_discount_amount: num($('#invoice-add-extra-discount')?.value, 0),
      additional_tax_amount: num($('#invoice-add-extra-tax')?.value, 0),
      purchase_order_number: $('#invoice-add-po-number')?.value || '',
      payment_terms_days: num($('#invoice-add-payment-terms-days')?.value, state.defaults.payment_terms_days || 0),
      accepted_payment_methods: selectedValues($('#invoice-add-payment-methods')),
      show_payment_terms: Boolean($('#invoice-add-show-terms')?.checked),
      show_client_notes: Boolean($('#invoice-add-show-notes')?.checked),
      show_payment_stub: Boolean($('#invoice-add-show-stub')?.checked),
      notes: $('#invoice-add-notes')?.value || '',
      terms: $('#invoice-add-terms')?.value || '',
      email_subject: $('#invoice-add-email-subject')?.value || '',
      email_message: $('#invoice-add-email-message')?.value || '',
      send_to: $('#invoice-add-client-email')?.value || '',
      calculated_total: summary.total,
    };
  }

  function validate(action) {
    const issue = $('#invoice-add-issue-date')?.value;
    const due = $('#invoice-add-due-date')?.value;
    if (!issue) throw new Error('Issue date is required.');
    if (due && new Date(due).getTime() < new Date(issue).getTime()) {
      throw new Error('Due date cannot be before the issue date.');
    }

    if (!state.lines.length) throw new Error('Add at least one invoice item.');

    for (let index = 0; index < state.lines.length; index += 1) {
      const line = state.lines[index];
      if (!clean(line.product_name)) throw new Error(`Item ${index + 1} needs a name.`);
      if (!(num(line.quantity, 0) > 0)) throw new Error(`Item ${index + 1} quantity must be greater than zero.`);
      if (num(line.unit_price, 0) < 0) throw new Error(`Item ${index + 1} unit price cannot be negative.`);
    }

    if (action !== 'draft' && !(totals().total > 0)) {
      throw new Error('An issued invoice must have a total greater than zero.');
    }

    const email = clean($('#invoice-add-client-email')?.value);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Enter a valid customer email address.');
    }
    if (action === 'send' && !email) {
      throw new Error('Customer email is required for Create & Send.');
    }
  }

  async function save(action) {
    if (state.saving) return;

    const buttons = [
      $('#btn-invoice-save-draft'),
      $('#btn-invoice-create'),
      $('#btn-invoice-create-send'),
    ];
    const activeButton = action === 'draft'
      ? buttons[0]
      : action === 'send'
        ? buttons[2]
        : buttons[1];

    try {
      validate(action);
      state.saving = true;
      buttons.forEach((button) => { if (button) button.disabled = true; });
      setButtonLoading(activeButton, true, action === 'send' ? 'Creating & Sending…' : 'Saving…');
      showAlert('', '');

      const result = await requestJson(root.dataset.storeUrl || '/admin/invoices', {
        method: 'POST',
        body: buildPayload(action),
      });

      state.dirty = false;
      clearLocalDraft();
      showAlert('success', result.message || 'Invoice created successfully.');

      const redirect = result.redirect
        || (action === 'draft'
          ? endpoint(root.dataset.editUrl, result.invoice?.id)
          : endpoint(root.dataset.previewUrl, result.invoice?.id));

      setTimeout(() => navigate(redirect), 350);
    } catch (error) {
      console.error('[Invoice Add] Save failed:', error.result || error);

      if (error.result?.invoice_created && error.result?.redirect) {
        showAlert('warning', `${error.result.message || 'Invoice created.'} ${error.result.send_error || ''}`.trim());
        state.dirty = false;
        clearLocalDraft();
        setTimeout(() => navigate(error.result.redirect), 900);
      } else {
        showAlert('danger', error.message || 'Could not create invoice.');
      }
    } finally {
      state.saving = false;
      buttons.forEach((button) => { if (button) button.disabled = false; });
      setButtonLoading(activeButton, false);
    }
  }

  function applyDefaults(defaults = {}) {
    state.defaults = defaults;
    $('#invoice-add-client-request-id').value = defaults.client_request_id || uid('invoice');
    $('#invoice-add-number').value = defaults.invoice_number_hint || 'Generated on save';
    $('#invoice-add-issue-date').value = defaults.issue_date || today();
    $('#invoice-add-due-date').value = defaults.due_date || '';
    $('#invoice-add-client-name').value = defaults.client_name || '';
    $('#invoice-add-client-company').value = defaults.client_company || '';
    $('#invoice-add-client-email').value = defaults.client_email || '';
    $('#invoice-add-client-phone').value = defaults.client_phone || '';
    $('#invoice-add-client-tax-id').value = defaults.client_tax_id || '';
    const address = defaults.billing_address || {};
    $('#invoice-add-address-line1').value = address.line1 || '';
    $('#invoice-add-address-line2').value = address.line2 || '';
    $('#invoice-add-address-city').value = address.city || 'Kigali';
    $('#invoice-add-address-state').value = address.state || '';
    $('#invoice-add-address-country').value = address.country || 'Rwanda';
    $('#invoice-add-extra-discount').value = num(defaults.additional_discount_amount, 0);
    $('#invoice-add-extra-tax').value = num(defaults.additional_tax_amount, 0);
    $('#invoice-add-po-number').value = defaults.purchase_order_number || '';
    $('#invoice-add-payment-terms-days').value = num(defaults.payment_terms_days, 7);
    $('#invoice-add-notes').value = defaults.notes || '';
    $('#invoice-add-terms').value = defaults.terms || '';
    $('#invoice-add-show-terms').checked = defaults.show_payment_terms !== false;
    $('#invoice-add-show-notes').checked = defaults.show_client_notes !== false;
    $('#invoice-add-show-stub').checked = defaults.show_payment_stub !== false;
    state.lines = (defaults.line_items || [emptyLine()]).map(normalizeLine);
    setCurrencyOptions(defaults.currency || 'RWF');
    setPaymentOptions(defaults.accepted_payment_methods || []);
    renderLines();
  }

  function restoreSnapshot(snapshot) {
    $('#invoice-add-client-request-id').value = snapshot.client_request_id || uid('invoice');
    $('#invoice-add-issue-date').value = snapshot.issue_date || today();
    $('#invoice-add-due-date').value = snapshot.due_date || '';
    if (snapshot.currency) $('#invoice-add-currency').value = snapshot.currency;
    const customer = snapshot.customer || {};
    $('#invoice-add-client-id').value = customer.client_id || '';
    $('#invoice-add-client-name').value = customer.client_name || '';
    $('#invoice-add-client-company').value = customer.client_company || '';
    $('#invoice-add-client-email').value = customer.client_email || '';
    $('#invoice-add-client-phone').value = customer.client_phone || '';
    $('#invoice-add-client-tax-id').value = customer.client_tax_id || '';
    const address = customer.billing_address || {};
    $('#invoice-add-address-line1').value = address.line1 || '';
    $('#invoice-add-address-line2').value = address.line2 || '';
    $('#invoice-add-address-city').value = address.city || '';
    $('#invoice-add-address-state').value = address.state || '';
    $('#invoice-add-address-country').value = address.country || 'Rwanda';
    state.lines = (snapshot.line_items || [emptyLine()]).map(normalizeLine);
    $('#invoice-add-extra-discount').value = num(snapshot.additional_discount_amount, 0);
    $('#invoice-add-extra-tax').value = num(snapshot.additional_tax_amount, 0);
    $('#invoice-add-po-number').value = snapshot.purchase_order_number || '';
    $('#invoice-add-payment-terms-days').value = num(snapshot.payment_terms_days, state.defaults.payment_terms_days || 7);
    setPaymentOptions(snapshot.accepted_payment_methods || []);
    $('#invoice-add-show-terms').checked = snapshot.show_payment_terms !== false;
    $('#invoice-add-show-notes').checked = snapshot.show_client_notes !== false;
    $('#invoice-add-show-stub').checked = snapshot.show_payment_stub !== false;
    $('#invoice-add-notes').value = snapshot.notes || '';
    $('#invoice-add-terms').value = snapshot.terms || '';
    $('#invoice-add-email-subject').value = snapshot.email_subject || '';
    $('#invoice-add-email-message').value = snapshot.email_message || '';
    renderLines();
    state.dirty = true;
    $('#invoice-add-local-draft')?.classList.add('d-none');
    showAlert('info', 'Unsaved browser draft restored.');
  }

  function initWidgets() {
    if (window.flatpickr) {
      ['#invoice-add-issue-date', '#invoice-add-due-date'].forEach((selector) => {
        const element = $(selector);
        if (element && !element._flatpickr) {
          window.flatpickr(element, { dateFormat: 'Y-m-d', allowInput: true });
        }
      });
    }

    if (window.jQuery?.fn?.select2) {
      const customer = $('#invoice-add-customer-select');
      if (customer && !window.jQuery(customer).data('select2')) {
        window.jQuery(customer).select2({
          width: '100%',
          placeholder: 'Choose a saved customer…',
          allowClear: true,
        });
      }

      const payments = $('#invoice-add-payment-methods');
      if (payments && !window.jQuery(payments).data('select2')) {
        window.jQuery(payments).select2({ width: '100%', placeholder: 'Accepted payment methods' });
      }
    }
  }

  function updateLineFromEvent(event) {
    const field = event.target.closest('[data-line-field]');
    if (!field) return;
    const card = field.closest('[data-line-id]');
    const line = state.lines.find((entry) => entry.line_id === card?.dataset.lineId);
    if (!line) return;

    const key = field.dataset.lineField;
    if (['quantity', 'unit_price', 'discount_rate', 'tax_rate'].includes(key)) {
      line[key] = num(field.value, 0);
    } else {
      line[key] = field.value;
    }

    if (key === 'product_id') fillProduct(line, field.value);
    renderLines();
    markDirty();
  }

  function bind() {
    const signal = state.abort.signal;

    $('#btn-invoice-add-line')?.addEventListener('click', () => {
      if (state.lines.length >= num(state.config.max_lines, 100)) {
        showAlert('warning', `This invoice is limited to ${state.config.max_lines} items.`);
        return;
      }
      state.lines.push(emptyLine());
      renderLines();
      markDirty();
    }, { signal });

    $('#invoice-add-lines')?.addEventListener('change', updateLineFromEvent, { signal });
    $('#invoice-add-lines')?.addEventListener('input', (event) => {
      if (event.target.matches('[data-line-field]:not(select)')) updateLineFromEvent(event);
    }, { signal });

    $('#invoice-add-lines')?.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-line-remove]');
      if (!remove) return;
      state.lines = state.lines.filter((line) => line.line_id !== remove.dataset.lineRemove);
      renderLines();
      markDirty();
    }, { signal });

    $('#invoice-add-customer-select')?.addEventListener('change', (event) => {
      const customer = state.customerMap.get(String(event.target.value));
      if (customer) applyCustomer(customer);
    }, { signal });

    $('#btn-invoice-save-draft')?.addEventListener('click', () => void save('draft'), { signal });
    $('#btn-invoice-create')?.addEventListener('click', () => void save('issue'), { signal });
    $('#btn-invoice-create-send')?.addEventListener('click', () => void save('send'), { signal });

    $('#btn-invoice-add-restore')?.addEventListener('click', () => {
      const draft = readLocalDraft();
      if (draft) restoreSnapshot(draft);
    }, { signal });

    $('#btn-invoice-add-discard')?.addEventListener('click', () => {
      clearLocalDraft();
      applyDefaults(state.defaults);
      state.dirty = false;
      showAlert('info', 'Browser draft discarded.');
    }, { signal });

    $('#invoice-add-form')?.addEventListener('input', (event) => {
      if (!event.target.closest('#invoice-add-lines')) {
        if (event.target.id === 'invoice-add-extra-discount' || event.target.id === 'invoice-add-extra-tax') renderTotals();
        markDirty();
      }
    }, { signal });

    $('#invoice-add-form')?.addEventListener('change', (event) => {
      if (!event.target.closest('#invoice-add-lines')) {
        if (event.target.id === 'invoice-add-currency') {
          renderLines();
          renderTotals();
        }
        markDirty();
      }
    }, { signal });

    window.addEventListener('beforeunload', saveLocalDraft, { signal });
  }

  async function boot() {
    try {
      const result = await requestJson(root.dataset.bootstrapUrl || '/admin/invoices/create/bootstrap');
      state.products = result.products || result.product_catalog || [];
      state.productMap = new Map(state.products.map((product) => [String(product.id), product]));
      state.customers = result.customers || result.customer_catalog || [];
      state.customerMap = new Map(state.customers.map((customer) => [String(customer.id || customer.email || customer.phone || customer.name), customer]));
      state.currencies = result.currencies || ['RWF'];
      state.units = result.units || ['each'];
      state.company = result.company || {};
      state.config = result.config || {};
      state.defaults = result.defaults || {};

      $('#invoice-add-company-name').textContent = [state.company.name, state.company.address].filter(Boolean).join(' · ') || 'Mama Africa VIP · Kigali, Rwanda';
      setCustomerOptions();
      applyDefaults(state.defaults);
      initWidgets();
      bind();

      $('#invoice-add-loading')?.classList.add('d-none');
      $('#invoice-add-form')?.classList.remove('d-none');

      const localDraft = readLocalDraft();
      if (localDraft) $('#invoice-add-local-draft')?.classList.remove('d-none');

      window.__mavInvoiceAdd = {
        state,
        save,
        buildPayload,
        totals,
        restoreSnapshot,
        clearLocalDraft,
      };
    } catch (error) {
      console.error('[Invoice Add] Initialization failed:', error.result || error);
      $('#invoice-add-loading')?.classList.add('d-none');
      showAlert('danger', error.message || 'Could not initialize invoice creation.');
    }
  }

  void boot();

  const cleanup = () => {
    clearTimeout(state.localTimer);
    state.abort.abort();
    if (window.__mavInvoiceAdd?.state === state) delete window.__mavInvoiceAdd;
  };

  document.addEventListener('raw:before-navigate', cleanup, { once: true });
})();
