/**
 * Mama Africa VIP - Enterprise Invoice Editor
 */
'use strict';

(() => {
  const page = document.getElementById('invoice-edit-page');
  if (!page) return;

  window.__mavInvoiceEdit?.destroy?.();

  const abort = new AbortController();
  const signal = abort.signal;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    detail: null,
    invoice: null,
    policy: {},
    products: [],
    customers: [],
    lines: [],
    dirty: false,
    financialDirty: false,
    loading: false,
    datepickers: [],
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;',
    })[char]);
  }

  function num(value, fallback = 0) {
    const out = Number(value);
    return Number.isFinite(out) ? out : fallback;
  }

  function bool(value, fallback = false) {
    if (value === true || value === false) return value;
    const text = String(value ?? '').trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(text)) return true;
    if (['0', 'false', 'no', 'off'].includes(text)) return false;
    return fallback;
  }

  function idempotencyKey(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${crypto.randomUUID?.() || Math.random().toString(36).slice(2)}`;
  }

  function endpoint(template, id = state.invoice?.id || '') {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function queryId() {
    return new URL(window.location.href).searchParams.get('id') || page.dataset.invoiceId || '';
  }

  function dateInput(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function labelize(value) {
    return String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
  }

  function formatMoney(value, currency = state.invoice?.currency || 'RWF') {
    const amount = num(value, 0);
    const code = String(currency || 'RWF').toUpperCase();
    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency: code,
        maximumFractionDigits: code === 'RWF' ? 0 : 2,
      }).format(amount);
    } catch {
      return `${code} ${amount.toLocaleString()}`;
    }
  }

  function showAlert(type, message, { sticky = false } = {}) {
    const target = $('#invoice-edit-alert');
    if (!target) return;
    target.innerHTML = `<div class="alert alert-${esc(type)} alert-dismissible" role="alert">
      ${esc(message)}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
    if (!sticky) {
      window.setTimeout(() => {
        const alert = target.querySelector('.alert');
        if (alert) alert.remove();
      }, 7000);
    }
  }

  function formAlert(selector, type, message) {
    const target = $(selector);
    if (!target) return;
    target.innerHTML = message ? `<div class="alert alert-${esc(type)} mb-0">${esc(message)}</div>` : '';
  }

  function setLoading(loading) {
    state.loading = !!loading;
    $('#invoice-edit-loading')?.classList.toggle('d-none', !loading);
    $('#invoice-edit-form')?.classList.toggle('d-none', loading);
  }

  async function requestJson(url, options = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };
    const request = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      signal,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      request.body = JSON.stringify(options.body);
    }

    const response = await fetch(url, request);
    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 500) };

    if (!response.ok || result.ok === false) {
      const error = new Error(result.message || `Request failed with ${response.status}`);
      error.response = response;
      error.result = result;
      throw error;
    }
    return result;
  }

  function setButtonLoading(button, loading, text = 'Saving…') {
    if (!button) return;
    if (loading) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>${esc(text)}`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    }
  }

  function offcanvas(id) {
    const element = document.getElementById(id);
    if (!element || !window.bootstrap?.Offcanvas) return null;
    return window.bootstrap.Offcanvas.getOrCreateInstance
      ? window.bootstrap.Offcanvas.getOrCreateInstance(element)
      : new window.bootstrap.Offcanvas(element);
  }

  function navigate(url) {
    if (!url) return;
    if (window.RawNode?.sdspa?.navigate) window.RawNode.sdspa.navigate(url);
    else window.location.href = url;
  }

  function productById(id) {
    return state.products.find((product) => String(product.id) === String(id)) || null;
  }

  function normalizeLine(line = {}) {
    const quantity = Math.max(0, num(line.quantity, 1));
    const unitPrice = Math.max(0, num(line.unit_price, 0));
    const base = quantity * unitPrice;
    const discountAmount = Math.max(0, num(line.discount_amount, 0));
    const taxable = Math.max(0, base - discountAmount);
    const taxAmount = Math.max(0, num(line.tax_amount, 0));
    return {
      line_id: String(line.line_id || line.id || idempotencyKey('line')),
      product_id: String(line.product_id || ''),
      product_name: String(line.product_name || ''),
      sku: String(line.sku || ''),
      description: String(line.description || ''),
      unit: String(line.unit || 'each'),
      quantity: quantity || 1,
      unit_price: unitPrice,
      discount_rate: line.discount_rate !== undefined
        ? Math.max(0, Math.min(100, num(line.discount_rate, 0)))
        : (base > 0 ? (discountAmount / base) * 100 : 0),
      tax_rate: line.tax_rate !== undefined
        ? Math.max(0, Math.min(100, num(line.tax_rate, 0)))
        : (taxable > 0 ? (taxAmount / taxable) * 100 : 0),
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      line_total: Math.max(0, num(line.line_total, taxable + taxAmount)),
      snapshot: line.snapshot || {},
    };
  }

  function recalcLine(line) {
    const base = Math.max(0, num(line.quantity, 0)) * Math.max(0, num(line.unit_price, 0));
    const discountRate = Math.max(0, Math.min(100, num(line.discount_rate, 0)));
    const discount = base * (discountRate / 100);
    const taxable = Math.max(0, base - discount);
    const taxRate = Math.max(0, Math.min(100, num(line.tax_rate, 0)));
    const tax = taxable * (taxRate / 100);
    line.discount_amount = discount;
    line.tax_amount = tax;
    line.line_total = taxable + tax;
    return line;
  }

  function summary() {
    const totals = state.lines.reduce((out, line) => {
      const base = num(line.quantity, 0) * num(line.unit_price, 0);
      out.subtotal += base;
      out.discount += num(line.discount_amount, 0);
      out.tax += num(line.tax_amount, 0);
      out.total += num(line.line_total, 0);
      return out;
    }, { subtotal: 0, discount: 0, tax: 0, total: 0 });
    const paid = num(state.invoice?.amount_paid, 0);
    return { ...totals, paid, balance: Math.max(0, totals.total - paid) };
  }

  function renderSummary() {
    const totals = summary();
    const currency = $('#invoice-currency')?.value || state.invoice?.currency || 'RWF';
    const values = {
      '#invoice-summary-subtotal': formatMoney(totals.subtotal, currency),
      '#invoice-summary-discount': formatMoney(totals.discount, currency),
      '#invoice-summary-tax': formatMoney(totals.tax, currency),
      '#invoice-summary-total': formatMoney(totals.total, currency),
      '#invoice-summary-paid': formatMoney(totals.paid, currency),
      '#invoice-summary-balance': formatMoney(totals.balance, currency),
    };
    Object.entries(values).forEach(([selector, value]) => {
      const element = $(selector);
      if (element) element.textContent = value;
    });
  }

  function productOptions(selected = '') {
    const options = ['<option value="">Custom item</option>'];
    for (const product of state.products) {
      options.push(`<option value="${esc(product.id)}" ${String(product.id) === String(selected) ? 'selected' : ''}>${esc(product.name)}${product.sku ? ` · ${esc(product.sku)}` : ''}</option>`);
    }
    return options.join('');
  }

  function unitOptions(selected = 'each') {
    const units = state.detail?.edit?.units || ['each', 'bottle', 'glass', 'pack', 'kg', 'l', 'service'];
    return units.map((unit) => `<option value="${esc(unit)}" ${unit === selected ? 'selected' : ''}>${esc(labelize(unit))}</option>`).join('');
  }

  function renderLines() {
    const container = $('#invoice-edit-lines');
    const empty = $('#invoice-empty-lines');
    if (!container) return;
    empty?.classList.toggle('d-none', state.lines.length > 0);
    const locked = !state.policy.can_edit_financials;

    container.innerHTML = state.lines.map((line, index) => `<article class="invoice-line-card" data-line-index="${index}">
      <div class="invoice-line-grid">
        <div class="invoice-line-product">
          <label class="form-label small">Catalog Product</label>
          <select class="form-select invoice-line-input" data-field="product_id" ${locked ? 'disabled' : ''}>${productOptions(line.product_id)}</select>
          <input class="form-control mt-2 invoice-line-input" data-field="product_name" value="${esc(line.product_name)}" placeholder="Item name" maxlength="180" ${locked ? 'disabled' : ''} />
          <input class="form-control mt-2 invoice-line-input" data-field="sku" value="${esc(line.sku)}" placeholder="SKU (optional)" maxlength="80" ${locked ? 'disabled' : ''} />
        </div>
        <div class="invoice-line-description">
          <label class="form-label small">Description</label>
          <textarea class="form-control invoice-line-input" data-field="description" rows="5" maxlength="1000" ${locked ? 'disabled' : ''}>${esc(line.description)}</textarea>
        </div>
        <div>
          <label class="form-label small">Unit</label>
          <select class="form-select invoice-line-input" data-field="unit" ${locked ? 'disabled' : ''}>${unitOptions(line.unit)}</select>
        </div>
        <div>
          <label class="form-label small">Qty</label>
          <input type="number" class="form-control invoice-line-input" data-field="quantity" min="0.0001" step="0.01" value="${esc(line.quantity)}" ${locked ? 'disabled' : ''} />
        </div>
        <div>
          <label class="form-label small">Unit Price</label>
          <input type="number" class="form-control invoice-line-input" data-field="unit_price" min="0" step="0.01" value="${esc(line.unit_price)}" ${locked ? 'disabled' : ''} />
        </div>
        <div>
          <label class="form-label small">Discount %</label>
          <input type="number" class="form-control invoice-line-input" data-field="discount_rate" min="0" max="100" step="0.01" value="${esc(Number(line.discount_rate || 0).toFixed(2))}" ${locked ? 'disabled' : ''} />
        </div>
        <div>
          <label class="form-label small">Tax %</label>
          <input type="number" class="form-control invoice-line-input" data-field="tax_rate" min="0" max="100" step="0.01" value="${esc(Number(line.tax_rate || 0).toFixed(2))}" ${locked ? 'disabled' : ''} />
        </div>
        <div>
          <label class="form-label small text-end d-block">Line Total</label>
          <div class="invoice-line-total" data-line-total>${esc(formatMoney(line.line_total))}</div>
        </div>
        <div class="invoice-line-remove">
          <button type="button" class="btn btn-sm btn-icon btn-label-danger" data-remove-line title="Remove item" ${locked ? 'disabled' : ''}>
            <i class="icon-base ti tabler-trash"></i>
          </button>
        </div>
      </div>
    </article>`).join('');

    renderSummary();
  }

  function markDirty({ financial = false } = {}) {
    state.dirty = true;
    if (financial) state.financialDirty = true;
  }

  function setControl(selector, value) {
    const element = $(selector);
    if (!element) return;
    if (element.type === 'checkbox') element.checked = bool(value, false);
    else element.value = value ?? '';
  }

  function setDisabled(selector, disabled, readonly = false) {
    const element = $(selector);
    if (!element) return;
    if (readonly && 'readOnly' in element) element.readOnly = !!disabled;
    else element.disabled = !!disabled;
    element.classList.toggle('readonly-field', !!disabled);
  }

  function renderCustomers() {
    const select = $('#invoice-customer-select');
    if (!select) return;
    select.innerHTML = '<option value="">Choose a saved customer…</option>' + state.customers.map((customer, index) => `<option value="${index}">${esc(customer.name)}${customer.email ? ` · ${esc(customer.email)}` : ''}</option>`).join('');
  }

  function render(detail) {
    state.detail = detail;
    state.invoice = detail.invoice || {};
    state.policy = detail.edit?.policy || {};
    state.products = detail.edit?.product_catalog || [];
    state.customers = detail.edit?.customer_catalog || [];
    state.lines = (state.invoice.line_items || []).map(normalizeLine).map(recalcLine);

    setControl('#invoice-edit-id', state.invoice.id);
    setControl('#invoice-edit-version', detail.edit?.version || state.invoice.version || 1);
    $('#invoice-edit-number').textContent = `Invoice #${state.invoice.invoice_number || state.invoice.id || ''}`;
    $('#invoice-edit-company').textContent = [detail.company?.name, detail.company?.address].filter(Boolean).join(' · ') || 'Mama Africa VIP · Kigali, Rwanda';

    const statusBadge = $('#invoice-edit-status-badge');
    if (statusBadge) {
      statusBadge.className = `badge bg-label-${esc(state.invoice.status_tone || 'secondary')}`;
      statusBadge.textContent = state.invoice.status_label || labelize(state.invoice.status);
    }
    const sourceBadge = $('#invoice-edit-source-badge');
    if (sourceBadge) {
      sourceBadge.className = `badge bg-label-${state.policy.order_linked ? 'warning' : 'info'}`;
      sourceBadge.textContent = state.policy.order_linked ? 'POS Order' : labelize(state.invoice.source || 'manual');
    }

    const status = $('#invoice-edit-status');
    if (status) {
      const options = state.policy.allowed_statuses || [state.invoice.status || 'draft'];
      status.innerHTML = options.map((value) => `<option value="${esc(value)}" ${value === state.invoice.status ? 'selected' : ''}>${esc(labelize(value))}</option>`).join('');
    }

    setControl('#invoice-edit-issue-date', dateInput(state.invoice.issue_date));
    setControl('#invoice-edit-due-date', dateInput(state.invoice.due_date));
    setControl('#invoice-client-name', state.invoice.client_name);
    setControl('#invoice-client-company', state.invoice.client_company);
    setControl('#invoice-client-email', state.invoice.client_email);
    setControl('#invoice-client-phone', state.invoice.client_phone);
    setControl('#invoice-client-tax-id', state.invoice.client_tax_id);
    const address = state.invoice.billing_address || {};
    setControl('#invoice-address-line1', address.line1 || address.address || '');
    setControl('#invoice-address-line2', address.line2 || '');
    setControl('#invoice-address-city', address.city || '');
    setControl('#invoice-address-state', address.state || address.province || '');
    setControl('#invoice-address-country', address.country || 'Rwanda');
    setControl('#invoice-notes', state.invoice.notes);
    setControl('#invoice-terms', state.invoice.terms);
    setControl('#invoice-revision-reason', '');
    setControl('#invoice-po-number', state.invoice.purchase_order_number);
    setControl('#invoice-payment-terms-days', state.invoice.payment_terms_days || 0);
    setControl('#invoice-show-payment-terms', state.invoice.show_payment_terms !== false);
    setControl('#invoice-show-client-notes', state.invoice.show_client_notes !== false);
    setControl('#invoice-show-payment-stub', state.invoice.show_payment_stub !== false);

    const currencies = detail.edit?.currencies || ['RWF', 'USD', 'EUR', 'GBP'];
    const currency = $('#invoice-currency');
    if (currency) currency.innerHTML = currencies.map((value) => `<option value="${esc(value)}" ${value === state.invoice.currency ? 'selected' : ''}>${esc(value)}</option>`).join('');

    const methods = new Set(state.invoice.accepted_payment_methods || []);
    $$('#invoice-payment-methods option').forEach((option) => { option.selected = methods.has(option.value); });

    renderCustomers();
    renderLines();

    const lock = $('#invoice-financial-lock');
    lock?.classList.toggle('d-none', Boolean(state.policy.can_edit_financials));
    $('#invoice-financial-lock-message').textContent = state.policy.lock_reason || '';

    const customerFields = ['#invoice-customer-select', '#invoice-client-name', '#invoice-client-company', '#invoice-client-email', '#invoice-client-phone', '#invoice-client-tax-id', '#invoice-address-line1', '#invoice-address-line2', '#invoice-address-city', '#invoice-address-state', '#invoice-address-country'];
    customerFields.forEach((selector) => setDisabled(selector, !state.policy.can_edit_customer));
    setDisabled('#invoice-edit-issue-date', !state.policy.can_edit_issue_date, true);
    setDisabled('#invoice-edit-due-date', !state.policy.can_edit_due_date, true);
    setDisabled('#invoice-edit-status', !state.policy.can_edit_status);
    setDisabled('#invoice-currency', !state.policy.can_edit_financials);
    setDisabled('#btn-invoice-add-line', !state.policy.can_edit_financials);
    setDisabled('#invoice-notes', !state.policy.can_edit_notes, true);
    setDisabled('#invoice-terms', !state.policy.can_edit_terms, true);

    const revision = $('#invoice-revision-reason');
    if (revision) revision.required = Boolean(state.policy.requires_revision_reason);
    $('#invoice-revision-help').textContent = state.policy.requires_revision_reason
      ? 'Required for this invoice. The reason will be preserved in the audit trail.'
      : 'Optional. Explain why the invoice was changed for the audit trail.';

    $('#invoice-integrity-source').textContent = labelize(state.invoice.source || 'manual');
    $('#invoice-integrity-order').textContent = state.invoice.order_number || 'Not linked';
    $('#invoice-integrity-version').textContent = String(detail.edit?.version || state.invoice.version || 1);
    $('#invoice-integrity-payments').textContent = String(state.invoice.payment_count || detail.payments?.length || 0);
    $('#invoice-integrity-edited').textContent = state.invoice.last_edited_at ? new Date(state.invoice.last_edited_at).toLocaleString() : 'Never';

    $('#btn-invoice-preview').href = endpoint(page.dataset.previewUrl, state.invoice.id);
    $('#btn-invoice-back').href = page.dataset.listUrl || '/app-invoice-list';
    $('#btn-invoice-save').disabled = !state.policy.can_edit;
    $('#btn-invoice-save-draft').disabled = !state.policy.can_edit_status || !['draft', 'issued'].includes(String(state.invoice.status || '').toLowerCase());
    $('#btn-invoice-send').disabled = !state.invoice.can_send;
    $('#btn-invoice-payment').disabled = !state.invoice.can_add_payment;

    setControl('#invoice-edit-send-to', state.invoice.client_email || '');
    setControl('#invoice-edit-send-subject', `Invoice ${state.invoice.invoice_number || ''} from ${detail.company?.name || 'Mama Africa VIP'}`);
    setControl('#invoice-edit-send-message', `Hello ${state.invoice.client_name || 'there'},\n\nPlease find invoice ${state.invoice.invoice_number || ''} attached. The outstanding balance is ${state.invoice.balance_due_display || formatMoney(state.invoice.balance_due)}.\n\nThank you for your business.`);
    setControl('#invoice-edit-payment-amount', state.invoice.balance_due || 0);
    setControl('#invoice-edit-payment-date', dateInput(new Date()));

    initPickers();
    state.dirty = false;
    state.financialDirty = false;
    setLoading(false);
  }

  function initPickers() {
    for (const picker of state.datepickers) picker?.destroy?.();
    state.datepickers = [];
    if (!window.flatpickr) return;
    for (const selector of ['#invoice-edit-issue-date', '#invoice-edit-due-date', '#invoice-edit-payment-date']) {
      const element = $(selector);
      if (!element) continue;
      state.datepickers.push(window.flatpickr(element, { dateFormat: 'Y-m-d', allowInput: true }));
    }
  }

  async function load() {
    setLoading(true);
    try {
      const id = queryId();
      const url = id ? endpoint(page.dataset.editUrl, id) : page.dataset.latestUrl;
      const result = await requestJson(url);
      render(result);
    } catch (error) {
      if (error.name === 'AbortError') return;
      setLoading(false);
      showAlert('danger', error.message || 'Could not load invoice editor.', { sticky: true });
    }
  }

  function currentLine(index) {
    return state.lines[Number(index)] || null;
  }

  function updateLineField(row, field, rawValue) {
    const index = Number(row.dataset.lineIndex);
    const line = currentLine(index);
    if (!line) return;
    const numeric = ['quantity', 'unit_price', 'discount_rate', 'tax_rate'];
    line[field] = numeric.includes(field) ? num(rawValue, 0) : rawValue;

    if (field === 'product_id') {
      const product = productById(rawValue);
      if (product) {
        line.product_name = product.name || line.product_name;
        line.sku = product.sku || '';
        line.description = product.description || '';
        line.unit_price = num(product.price, 0);
        if ($('#invoice-currency') && product.currency) $('#invoice-currency').value = product.currency;
        state.lines[index] = recalcLine(line);
        renderLines();
        markDirty({ financial: true });
        return;
      }
    }

    recalcLine(line);
    row.querySelector('[data-line-total]').textContent = formatMoney(line.line_total, $('#invoice-currency')?.value);
    renderSummary();
    markDirty({ financial: true });
  }

  function addLine() {
    if (!state.policy.can_edit_financials) return;
    state.lines.push(normalizeLine({ quantity: 1, unit: 'each' }));
    renderLines();
    markDirty({ financial: true });
    $('#invoice-edit-lines article:last-child input[data-field="product_name"]')?.focus();
  }

  function removeLine(index) {
    if (!state.policy.can_edit_financials) return;
    state.lines.splice(Number(index), 1);
    renderLines();
    markDirty({ financial: true });
  }

  function selectedValues(selector) {
    const element = $(selector);
    return element ? Array.from(element.selectedOptions || []).map((option) => option.value).filter(Boolean) : [];
  }

  function validateBeforeSave() {
    if (state.policy.can_edit_customer) {
      if (!$('#invoice-client-name')?.value.trim()) throw new Error('Customer name is required.');
      const email = $('#invoice-client-email')?.value.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid customer email address.');
    }
    const issue = $('#invoice-edit-issue-date')?.value;
    const due = $('#invoice-edit-due-date')?.value;
    if (issue && due && new Date(due).getTime() < new Date(issue).getTime()) throw new Error('Due date cannot be before the issue date.');
    if (state.policy.requires_revision_reason && !$('#invoice-revision-reason')?.value.trim()) throw new Error('A revision reason is required for this invoice.');
    if (state.policy.can_edit_financials) {
      if (!state.lines.length) throw new Error('Add at least one invoice item.');
      state.lines.forEach((line, index) => {
        if (!String(line.product_name || '').trim()) throw new Error(`Item ${index + 1} needs a name.`);
        if (!(num(line.quantity, 0) > 0)) throw new Error(`Item ${index + 1} quantity must be greater than zero.`);
        if (num(line.unit_price, 0) < 0) throw new Error(`Item ${index + 1} unit price cannot be negative.`);
      });
      if (summary().total < num(state.invoice.amount_paid, 0)) throw new Error('The revised total cannot be lower than payments already recorded.');
    }
  }

  function payload(saveMode = 'save') {
    const out = {
      version: num($('#invoice-edit-version')?.value, state.invoice.version || 1),
      save_mode: saveMode,
      status: saveMode === 'save_draft' ? 'draft' : $('#invoice-edit-status')?.value,
      issue_date: $('#invoice-edit-issue-date')?.value,
      due_date: $('#invoice-edit-due-date')?.value,
      notes: $('#invoice-notes')?.value,
      terms: $('#invoice-terms')?.value,
      revision_reason: $('#invoice-revision-reason')?.value,
      purchase_order_number: $('#invoice-po-number')?.value,
      payment_terms_days: num($('#invoice-payment-terms-days')?.value, 0),
      accepted_payment_methods: selectedValues('#invoice-payment-methods'),
      show_payment_terms: $('#invoice-show-payment-terms')?.checked,
      show_client_notes: $('#invoice-show-client-notes')?.checked,
      show_payment_stub: $('#invoice-show-payment-stub')?.checked,
      edit_source: 'app-invoice-edit',
      financials_touched: Boolean(state.policy.can_edit_financials && state.financialDirty),
    };

    if (state.policy.can_edit_customer) {
      Object.assign(out, {
        client_id: '',
        client_name: $('#invoice-client-name')?.value,
        client_company: $('#invoice-client-company')?.value,
        client_email: $('#invoice-client-email')?.value,
        client_phone: $('#invoice-client-phone')?.value,
        client_tax_id: $('#invoice-client-tax-id')?.value,
        billing_address: {
          line1: $('#invoice-address-line1')?.value,
          line2: $('#invoice-address-line2')?.value,
          city: $('#invoice-address-city')?.value,
          state: $('#invoice-address-state')?.value,
          country: $('#invoice-address-country')?.value,
        },
      });
    }

    if (state.policy.can_edit_financials) {
      out.currency = $('#invoice-currency')?.value;
      out.line_items = state.lines.map((line) => ({
        line_id: line.line_id,
        product_id: line.product_id || null,
        product_name: line.product_name,
        sku: line.sku,
        description: line.description,
        unit: line.unit,
        quantity: num(line.quantity, 0),
        unit_price: num(line.unit_price, 0),
        discount_rate: num(line.discount_rate, 0),
        tax_rate: num(line.tax_rate, 0),
        snapshot: line.snapshot || {},
      }));
    }
    return out;
  }

  async function save(saveMode = 'save') {
    const button = saveMode === 'save_draft' ? $('#btn-invoice-save-draft') : $('#btn-invoice-save');
    try {
      validateBeforeSave();
      setButtonLoading(button, true, saveMode === 'save_draft' ? 'Saving draft…' : 'Saving…');
      const result = await requestJson(endpoint(page.dataset.updateUrl), {
        method: 'PATCH',
        body: payload(saveMode),
      });
      render(result);
      showAlert('success', result.message || 'Invoice updated successfully.');
    } catch (error) {
      if (error.result?.code === 'INVOICE_VERSION_CONFLICT') {
        showAlert('danger', `${error.message} Reload the invoice before continuing.`, { sticky: true });
      } else {
        showAlert('danger', error.message || 'Could not update invoice.', { sticky: true });
      }
    } finally {
      setButtonLoading(button, false);
    }
  }

  function fillCustomer(index) {
    const customer = state.customers[Number(index)];
    if (!customer || !state.policy.can_edit_customer) return;
    setControl('#invoice-client-name', customer.name);
    setControl('#invoice-client-company', customer.company);
    setControl('#invoice-client-email', customer.email);
    setControl('#invoice-client-phone', customer.phone);
    setControl('#invoice-client-tax-id', customer.tax_id);
    const address = customer.billing_address || {};
    setControl('#invoice-address-line1', address.line1 || address.address || '');
    setControl('#invoice-address-line2', address.line2 || '');
    setControl('#invoice-address-city', address.city || '');
    setControl('#invoice-address-state', address.state || '');
    setControl('#invoice-address-country', address.country || 'Rwanda');
    markDirty();
  }

  async function duplicateInvoice() {
    const button = $('#btn-invoice-duplicate');
    try {
      setButtonLoading(button, true, 'Duplicating…');
      const result = await requestJson(endpoint(page.dataset.duplicateUrl), { method: 'POST', body: {} });
      showAlert('success', result.message || 'Invoice duplicated.');
      navigate(result.redirect || `/app-invoice-edit?id=${encodeURIComponent(result.invoice?.id || '')}`);
    } catch (error) {
      showAlert('danger', error.message || 'Could not duplicate invoice.', { sticky: true });
    } finally {
      setButtonLoading(button, false);
    }
  }

  function openSend() {
    formAlert('#invoice-edit-send-alert', '', '');
    offcanvas('invoiceEditSendOffcanvas')?.show();
  }

  async function sendInvoice() {
    const button = $('#btn-invoice-send-submit');
    try {
      const recipient = $('#invoice-edit-send-to')?.value.trim();
      if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) throw new Error('Enter a valid recipient email address.');
      setButtonLoading(button, true, 'Sending…');
      const result = await requestJson(endpoint(page.dataset.sendUrl), {
        method: 'POST',
        body: {
          recipient,
          subject: $('#invoice-edit-send-subject')?.value,
          message: $('#invoice-edit-send-message')?.value,
          idempotency_key: idempotencyKey('invoice-send'),
        },
      });
      offcanvas('invoiceEditSendOffcanvas')?.hide();
      showAlert('success', result.message || 'Invoice sent successfully.');
      await load();
    } catch (error) {
      formAlert('#invoice-edit-send-alert', 'danger', error.message || 'Could not send invoice.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  function openPayment() {
    formAlert('#invoice-edit-payment-alert', '', '');
    setControl('#invoice-edit-payment-amount', state.invoice.balance_due || 0);
    setControl('#invoice-edit-payment-date', dateInput(new Date()));
    offcanvas('invoiceEditPaymentOffcanvas')?.show();
  }

  async function recordPayment() {
    const button = $('#btn-invoice-payment-submit');
    try {
      const amount = num($('#invoice-edit-payment-amount')?.value, 0);
      if (!(amount > 0)) throw new Error('Payment amount must be greater than zero.');
      setButtonLoading(button, true, 'Recording…');
      const result = await requestJson(endpoint(page.dataset.paymentUrl), {
        method: 'POST',
        body: {
          amount,
          method: $('#invoice-edit-payment-method')?.value,
          paid_at: $('#invoice-edit-payment-date')?.value,
          reference: $('#invoice-edit-payment-reference')?.value,
          notes: $('#invoice-edit-payment-notes')?.value,
          idempotency_key: idempotencyKey('invoice-payment'),
        },
      });
      offcanvas('invoiceEditPaymentOffcanvas')?.hide();
      showAlert('success', result.message || 'Payment recorded successfully.');
      await load();
    } catch (error) {
      formAlert('#invoice-edit-payment-alert', 'danger', error.message || 'Could not record payment.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  function bind() {
    $('#invoice-edit-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void save('save');
    }, { signal });

    $('#btn-invoice-save')?.addEventListener('click', () => void save('save'), { signal });
    $('#btn-invoice-save-draft')?.addEventListener('click', () => void save('save_draft'), { signal });
    $('#btn-invoice-add-line')?.addEventListener('click', addLine, { signal });
    $('#btn-invoice-duplicate')?.addEventListener('click', duplicateInvoice, { signal });
    $('#btn-invoice-send')?.addEventListener('click', openSend, { signal });
    $('#btn-invoice-payment')?.addEventListener('click', openPayment, { signal });
    $('#btn-invoice-send-submit')?.addEventListener('click', sendInvoice, { signal });
    $('#btn-invoice-payment-submit')?.addEventListener('click', recordPayment, { signal });

    $('#invoice-customer-select')?.addEventListener('change', (event) => fillCustomer(event.target.value), { signal });

    $('#invoice-edit-lines')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-line]');
      if (!button) return;
      const row = button.closest('[data-line-index]');
      removeLine(row?.dataset.lineIndex);
    }, { signal });

    const lineHandler = (event) => {
      const input = event.target.closest('.invoice-line-input');
      if (!input) return;
      const row = input.closest('[data-line-index]');
      updateLineField(row, input.dataset.field, input.value);
    };
    $('#invoice-edit-lines')?.addEventListener('input', lineHandler, { signal });
    $('#invoice-edit-lines')?.addEventListener('change', lineHandler, { signal });

    const nonFinancialSelectors = [
      '#invoice-edit-status', '#invoice-edit-issue-date', '#invoice-edit-due-date', '#invoice-client-name',
      '#invoice-client-company', '#invoice-client-email', '#invoice-client-phone', '#invoice-client-tax-id',
      '#invoice-address-line1', '#invoice-address-line2', '#invoice-address-city', '#invoice-address-state',
      '#invoice-address-country', '#invoice-notes', '#invoice-terms', '#invoice-revision-reason', '#invoice-po-number',
      '#invoice-payment-terms-days', '#invoice-payment-methods', '#invoice-show-payment-terms',
      '#invoice-show-client-notes', '#invoice-show-payment-stub',
    ];
    for (const selector of nonFinancialSelectors) {
      $(selector)?.addEventListener('change', () => markDirty(), { signal });
      $(selector)?.addEventListener('input', () => markDirty(), { signal });
    }
    $('#invoice-currency')?.addEventListener('change', () => {
      markDirty({ financial: true });
      renderLines();
    }, { signal });

    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save('save');
      }
    }, { signal });

    window.addEventListener('beforeunload', (event) => {
      if (!state.dirty) return;
      event.preventDefault();
      event.returnValue = '';
    }, { signal });
  }

  function destroy() {
    abort.abort();
    for (const picker of state.datepickers) picker?.destroy?.();
    state.datepickers = [];
  }

  bind();
  void load();

  window.__mavInvoiceEdit = {
    state,
    load,
    save,
    payload,
    addLine,
    renderLines,
    destroy,
  };
})();
