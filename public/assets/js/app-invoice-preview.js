/**
 * Mama Africa VIP - Enterprise Invoice Preview
 */
'use strict';

(() => {
  const page = document.getElementById('invoice-preview-page');
  if (!page) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    detail: null,
    invoiceId: '',
    loading: false,
  };

  const endpoints = {
    preview: page.dataset.previewUrl || '/admin/invoices/:id/preview',
    latest: page.dataset.latestUrl || '/admin/invoices/latest/preview',
    payment: page.dataset.paymentUrl || '/admin/invoices/:id/payments',
    send: page.dataset.sendUrl || '/admin/invoices/:id/send',
    print: page.dataset.printUrl || '/admin/invoices/:id/print',
    download: page.dataset.downloadUrl || '/admin/invoices/:id/download',
    list: page.dataset.listUrl || '/app-invoice-list',
    edit: page.dataset.editUrl || '/app-invoice-edit?id=:id',
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;',
    })[char]);
  }

  function route(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function randomKey(prefix = 'invoice') {
    if (window.crypto?.randomUUID) return `${prefix}_${window.crypto.randomUUID()}`;
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  }

  function queryId() {
    const direct = String(page.dataset.invoiceId || '').trim();
    if (direct) return direct;
    const params = new URLSearchParams(window.location.search);
    return String(params.get('id') || params.get('invoice') || '').trim();
  }

  function showAlert(type, message, target = '#invoice-preview-alert') {
    const el = $(target);
    if (!el) return;
    el.innerHTML = message
      ? `<div class="alert alert-${type} alert-dismissible" role="alert">
          ${esc(message)}
          <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
        </div>`
      : '';
  }

  function setText(selector, value, fallback = '—') {
    const el = $(selector);
    if (el) el.textContent = value === undefined || value === null || value === '' ? fallback : String(value);
  }

  function setHtml(selector, value) {
    const el = $(selector);
    if (el) el.innerHTML = value || '';
  }

  function setBadge(selector, label, tone = 'secondary') {
    const el = $(selector);
    if (!el) return;
    el.className = `badge bg-label-${tone}`;
    el.textContent = label || 'Unknown';
  }

  function setLoading(loading) {
    state.loading = !!loading;
    $('#invoice-preview-loading')?.classList.toggle('d-none', !loading);
    $('#invoice-preview-content')?.classList.toggle('d-none', loading);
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

  function addressText(address = {}) {
    return [address.line1, address.line2, address.address, address.city, address.state, address.country]
      .filter(Boolean)
      .join(', ');
  }

  function paymentStatusTone(status) {
    const map = { paid: 'success', partial: 'warning', unpaid: 'danger', refunded: 'info' };
    return map[String(status || '').toLowerCase()] || 'secondary';
  }

  function deliveryStatusTone(status) {
    const map = { sent: 'info', delivered: 'success', failed: 'danger', bounced: 'danger', queued: 'secondary', not_sent: 'secondary' };
    return map[String(status || '').toLowerCase()] || 'secondary';
  }

  function labelize(value) {
    return String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
  }

  function renderLineItems(items = []) {
    const body = $('#invoice-line-items');
    if (!body) return;
    body.innerHTML = items.length
      ? items.map((item) => `<tr>
          <td>
            <div class="fw-semibold text-heading">${esc(item.product_name || 'Item')}</div>
            ${item.sku ? `<small class="text-body-secondary">SKU ${esc(item.sku)}</small>` : ''}
          </td>
          <td class="invoice-line-description text-body-secondary">${esc(item.description || '')}</td>
          <td class="text-end text-nowrap">${esc(item.unit_price_display || item.unit_price || '')}</td>
          <td class="text-end">${esc(item.quantity || 0)}</td>
          <td class="text-end fw-semibold text-nowrap">${esc(item.line_total_display || item.line_total || '')}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="text-center text-body-secondary py-6">No invoice line items.</td></tr>';
  }

  function renderPayments(payments = []) {
    const list = $('#invoice-payment-list');
    setText('#invoice-payment-count', `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`, '0 payments');
    if (!list) return;
    list.innerHTML = payments.length
      ? `<div class="list-group list-group-flush">${payments.map((payment) => `<div class="list-group-item px-0">
          <div class="d-flex justify-content-between gap-3">
            <div>
              <div class="fw-semibold">${esc(payment.method_label || labelize(payment.method))}</div>
              <small class="text-body-secondary">${esc(payment.paid_at_display || '')}${payment.reference ? ` · Ref ${esc(payment.reference)}` : ''}</small>
              ${payment.notes ? `<div class="small mt-1">${esc(payment.notes)}</div>` : ''}
            </div>
            <div class="text-end">
              <div class="fw-semibold text-success">${esc(payment.amount_display || payment.amount || '')}</div>
              <span class="badge bg-label-${payment.status === 'posted' ? 'success' : payment.status === 'failed' ? 'danger' : 'secondary'}">${esc(labelize(payment.status))}</span>
            </div>
          </div>
        </div>`).join('')}</div>`
      : '<div class="invoice-empty-state"><i class="icon-base ti tabler-cash-off icon-32px mb-2"></i><div>No payments have been recorded.</div></div>';
  }

  function renderActivity(activity = [], deliveries = []) {
    const list = $('#invoice-activity-list');
    if (!list) return;

    const rows = [
      ...activity.map((item) => ({
        kind: 'activity',
        at: item.created_at || item.createdAt || '',
        title: labelize(item.action || 'Invoice activity'),
        subtitle: item.created_at_display || '',
        tone: String(item.action || '').includes('failed') ? 'danger' : String(item.action || '').includes('payment') ? 'success' : 'primary',
        details: item.details || {},
      })),
      ...deliveries.map((item) => ({
        kind: 'delivery',
        at: item.sent_at || item.createdAt || '',
        title: `Email ${labelize(item.status || 'queued')}`,
        subtitle: `${item.recipient || ''}${item.sent_at_display ? ` · ${item.sent_at_display}` : ''}`,
        tone: item.status_tone || 'secondary',
        details: { provider: item.provider, provider_message_id: item.provider_message_id },
      })),
    ].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

    list.innerHTML = rows.length
      ? `<ul class="timeline mb-0">${rows.map((row) => `<li class="timeline-item timeline-item-transparent">
          <span class="timeline-point timeline-point-${esc(row.tone)}"></span>
          <div class="timeline-event">
            <div class="timeline-header mb-1">
              <h6 class="mb-0">${esc(row.title)}</h6>
              <small class="text-body-secondary">${esc(row.subtitle)}</small>
            </div>
            ${Object.values(row.details || {}).some(Boolean) ? `<div class="small text-body-secondary">${Object.entries(row.details || {}).filter(([, value]) => value).map(([key, value]) => `${esc(labelize(key))}: ${esc(value)}`).join(' · ')}</div>` : ''}
          </div>
        </li>`).join('')}</ul>`
      : '<div class="invoice-empty-state"><i class="icon-base ti tabler-history icon-32px mb-2"></i><div>No invoice activity yet.</div></div>';
  }

  function render(detail) {
    state.detail = detail;
    const invoice = detail.invoice || {};
    const company = detail.company || {};
    state.invoiceId = String(invoice.id || '');

    setText('#invoice-company-name', company.name, 'Mama Africa VIP');
    setText('#invoice-company-address', company.address, 'Kigali, Rwanda');
    setText('#invoice-company-contact', [company.phone, company.email, company.website].filter(Boolean).join(' · '));
    setText('#invoice-company-tin', company.tin ? `TIN: ${company.tin}` : '');

    setText('#invoice-number', `Invoice #${invoice.invoice_number || invoice.id || ''}`);
    setText('#invoice-issued-date', invoice.issue_date_display);
    setText('#invoice-due-date', invoice.due_date_display);
    setBadge('#invoice-status-badge', invoice.status_label || labelize(invoice.status), invoice.status_tone || 'secondary');
    setBadge('#invoice-payment-badge', labelize(invoice.payment_status || 'unpaid'), paymentStatusTone(invoice.payment_status));
    setBadge('#invoice-delivery-badge', labelize(invoice.delivery_status || 'not_sent'), deliveryStatusTone(invoice.delivery_status));

    setText('#invoice-client-name', invoice.client_name, 'Walk-in customer');
    setText('#invoice-client-address', addressText(invoice.billing_address || {}));
    setText('#invoice-client-phone', invoice.client_phone);
    setText('#invoice-client-email', invoice.client_email);

    setText('#invoice-balance-header', invoice.balance_due_display);
    setText('#invoice-bank-name', company.bank_name);
    setText('#invoice-bank-account', company.bank_account || company.bank_swift);
    setText('#invoice-mobile-money', company.mobile_money);
    setText('#invoice-order-number', invoice.order_number);

    renderLineItems(invoice.line_items || []);

    setText('#invoice-salesperson', invoice.salesperson);
    setText('#invoice-thank-you', company.footer, 'Thank you for your business.');
    setText('#invoice-subtotal', invoice.subtotal_display);
    setText('#invoice-discount', invoice.discount_display);
    setText('#invoice-tax', invoice.tax_display);
    setText('#invoice-total', invoice.total_display);
    setText('#invoice-paid', invoice.amount_paid_display);
    setText('#invoice-balance', invoice.balance_due_display);
    setText('#invoice-notes', invoice.notes);
    setText('#invoice-terms', invoice.terms);

    setText('#invoice-side-total', invoice.total_display);
    setText('#invoice-side-balance', invoice.balance_due_display);
    setText('#invoice-side-sent', invoice.last_sent_at ? new Date(invoice.last_sent_at).toLocaleString() : 'Never');

    renderPayments(detail.payments || []);
    renderActivity(detail.activity || [], detail.deliveries || []);

    $('#invoice-back-link')?.setAttribute('href', detail.urls?.list || endpoints.list);
    $('#invoice-edit-link')?.setAttribute('href', detail.urls?.edit || route(endpoints.edit, invoice.id));
    $('#invoice-print-link')?.setAttribute('href', detail.urls?.print || route(endpoints.print, invoice.id));
    $('#invoice-download-link')?.setAttribute('href', detail.urls?.download || route(endpoints.download, invoice.id));

    const addPayment = $('#btn-add-payment');
    if (addPayment) {
      addPayment.disabled = !invoice.can_add_payment;
      addPayment.title = invoice.can_add_payment ? '' : 'This invoice has no payable balance.';
    }
    const sendButton = $('#btn-send-invoice');
    if (sendButton) {
      sendButton.disabled = !invoice.can_send;
      sendButton.title = invoice.can_send ? '' : 'Add a valid client email before sending.';
    }

    setLoading(false);
  }

  async function load() {
    setLoading(true);
    showAlert('', '');
    try {
      const id = queryId();
      const url = id ? route(endpoints.preview, id) : endpoints.latest;
      const result = await requestJson(url, { method: 'GET' });
      render(result);
    } catch (error) {
      console.error('[Invoice Preview] load failed:', error.result || error);
      setLoading(false);
      $('#invoice-preview-content')?.classList.add('d-none');
      showAlert('danger', error.message || 'Could not load invoice preview.');
    }
  }

  function offcanvas(id) {
    const element = document.getElementById(id);
    if (!element || !window.bootstrap?.Offcanvas) return null;
    return window.bootstrap.Offcanvas.getOrCreateInstance
      ? window.bootstrap.Offcanvas.getOrCreateInstance(element)
      : new window.bootstrap.Offcanvas(element);
  }

  function openSend() {
    const invoice = state.detail?.invoice || {};
    const company = state.detail?.company || {};
    showAlert('', '', '#invoice-send-alert');
    $('#invoice-from').value = company.email || '';
    $('#invoice-to').value = invoice.client_email || '';
    $('#invoice-subject').value = `Invoice ${invoice.invoice_number || ''} from ${company.name || 'Mama Africa VIP'}`;
    $('#invoice-message').value = `Hello ${invoice.client_name || 'there'},\n\nPlease find invoice ${invoice.invoice_number || ''} attached.\nTotal: ${invoice.total_display || ''}\nBalance due: ${invoice.balance_due_display || ''}\nDue date: ${invoice.due_date_display || ''}\n\n${company.footer || 'Thank you for your business.'}`;
    offcanvas('sendInvoiceOffcanvas')?.show();
  }

  function openPayment() {
    const invoice = state.detail?.invoice || {};
    showAlert('', '', '#invoice-payment-alert');
    $('#invoice-payment-balance').value = invoice.balance_due_display || '';
    $('#invoice-payment-amount').value = Number(invoice.balance_due || 0) || '';
    $('#invoice-payment-method').value = 'cash';
    $('#invoice-payment-reference').value = '';
    $('#invoice-payment-notes').value = '';
    const date = new Date();
    const dateInput = $('#invoice-payment-date');
    if (dateInput) {
      dateInput.value = date.toISOString().slice(0, 10);
      if (dateInput._flatpickr) dateInput._flatpickr.setDate(date, true);
    }
    offcanvas('addPaymentOffcanvas')?.show();
  }

  function setButtonLoading(button, loading, label) {
    if (!button) return;
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = !!loading;
    button.innerHTML = loading ? `<span class="spinner-border spinner-border-sm me-1"></span>${esc(label || 'Working…')}` : button.dataset.originalHtml;
  }

  async function submitPayment() {
    const button = $('#btn-confirm-payment');
    try {
      const amount = Number($('#invoice-payment-amount')?.value || 0);
      if (!amount || amount <= 0) throw new Error('Enter a payment amount greater than zero.');
      setButtonLoading(button, true, 'Recording…');
      const result = await requestJson(route(endpoints.payment, state.invoiceId), {
        method: 'POST',
        body: {
          amount,
          paid_at: $('#invoice-payment-date')?.value || new Date().toISOString(),
          method: $('#invoice-payment-method')?.value || 'cash',
          reference: $('#invoice-payment-reference')?.value || '',
          notes: $('#invoice-payment-notes')?.value || '',
          client_request_id: randomKey('payment'),
        },
      });
      render(result);
      offcanvas('addPaymentOffcanvas')?.hide();
      showAlert('success', result.message || 'Payment recorded successfully.');
    } catch (error) {
      console.error('[Invoice Preview] payment failed:', error.result || error);
      showAlert('danger', error.message || 'Could not record payment.', '#invoice-payment-alert');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function submitSend() {
    const button = $('#btn-confirm-send-invoice');
    try {
      const to = String($('#invoice-to')?.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Enter a valid recipient email address.');
      setButtonLoading(button, true, 'Sending…');
      const result = await requestJson(route(endpoints.send, state.invoiceId), {
        method: 'POST',
        body: {
          to,
          subject: $('#invoice-subject')?.value || '',
          message: $('#invoice-message')?.value || '',
          client_request_id: randomKey('send'),
        },
      });
      render(result);
      offcanvas('sendInvoiceOffcanvas')?.hide();
      showAlert('success', result.message || 'Invoice sent successfully.');
    } catch (error) {
      console.error('[Invoice Preview] send failed:', error.result || error);
      showAlert('danger', error.message || 'Could not send invoice.', '#invoice-send-alert');
    } finally {
      setButtonLoading(button, false);
    }
  }

  function initDatePicker() {
    const input = $('#invoice-payment-date');
    if (!input || typeof input.flatpickr !== 'function') return;
    input.flatpickr({
      monthSelectorType: 'static',
      defaultDate: new Date(),
      maxDate: new Date(),
      dateFormat: 'Y-m-d',
      static: true,
    });
  }

  function bind() {
    $('#btn-send-invoice')?.addEventListener('click', openSend);
    $('#btn-add-payment')?.addEventListener('click', openPayment);
    $('#btn-confirm-payment')?.addEventListener('click', submitPayment);
    $('#btn-confirm-send-invoice')?.addEventListener('click', submitSend);
    $('#invoice-payment-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void submitPayment();
    });
    $('#invoice-send-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void submitSend();
    });
  }

  function boot() {
    if (page.dataset.invoicePreviewBooted === '1') return;
    page.dataset.invoicePreviewBooted = '1';
    bind();
    initDatePicker();
    void load();

    window.__mavInvoicePreview = {
      load,
      state,
      openSend,
      openPayment,
      submitSend,
      submitPayment,
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    queueMicrotask(boot);
  }
})();
