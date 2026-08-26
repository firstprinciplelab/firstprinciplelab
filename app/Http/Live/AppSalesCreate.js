// app/Http/Live/AppSalesCreate.js

import { LiveComponent } from '#live';
import { OrderPlacementService } from '../../Services/POS/OrderPlacementService.js';

function clean(value) {
  return String(value ?? '').trim();
}

function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function money(value) {
  return Math.round((number(value) + Number.EPSILON) * 100) / 100;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(value, currency = 'RWF') {
  const n = number(value, 0);
  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency: currency || 'RWF',
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(n);
  } catch {
    return `${currency || 'RWF'} ${n.toLocaleString()}`;
  }
}

function uid(prefix = 'line') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function titleCase(value) {
  return clean(value)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function pathParts(path) {
  return String(path || '')
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean);
}

function deepSet(target, path, value) {
  const parts = pathParts(path);
  if (!parts.length) return;
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = parts[i + 1];
    const shouldArray = /^\d+$/.test(next);
    if (node[key] === undefined || node[key] === null) node[key] = shouldArray ? [] : {};
    node = node[key];
  }
  node[parts[parts.length - 1]] = value;
}

function normalizeLine(line = {}) {
  const quantity = Math.max(1, Math.floor(number(line.quantity, 1)));
  return {
    id: clean(line.id) || uid(),
    product_id: clean(line.product_id || line.productId),
    quantity,
  };
}

function actorFromProps(props = {}) {
  const user = props.user && typeof props.user === 'object' ? props.user : {};
  return {
    id: clean(props.userId || user.id || user._id || ''),
    name: clean(props.userName || user.name || user.fullName || user.full_name || user.email || ''),
    email: clean(props.userEmail || user.email || ''),
    role: clean(props.userRole || user.role || ''),
  };
}

export default class AppSalesCreate extends LiveComponent {
  static key = 'AppSalesCreate';
  static view = 'live.app-sales-create';

  static actions = [
    'syncInput',
    'reloadProducts',
    'addLine',
    'removeLine',
    'clearDraft',
    'placeOrder',
  ];

  static syncMaxFields = 256;
  static syncMaxDepth = 8;

  static shouldPersist = true;
  static persistScope = 'user';
  static persistKey = 'mav:live:pos:sales-create';
  static persistFields = [
    'lines',
    'discount_amount',
    'payment_type',
    'payment_method',
    'amount_paid',
    'customer_name',
    'customer_phone',
    'table_number',
    'notes',
  ];

  static shouldBroadcast = true;
  static broadcastRoom = 'pos.sales';

  constructor(ctx = {}) {
    super(ctx);
    this.orderPlacement = new OrderPlacementService();
  }

  async mount(props = {}) {
    const actor = actorFromProps(props);

    await super.mount({
      products: [],
      lines: [],
      discount_amount: 0,
      payment_type: 'paid_in_full',
      payment_method: 'cash',
      amount_paid: 0,
      customer_name: '',
      customer_phone: '',
      table_number: '',
      notes: '',
      currency: 'RWF',
      alertType: '',
      alertMessage: '',
      lastOrderId: '',
      lastOrderNumber: '',
      actor,
      ...props,
    });

    this.state.actor = actorFromProps({ ...props, ...(this.state.actor || {}) });
    this.state.lines = Array.isArray(this.state.lines) ? this.state.lines.map(normalizeLine) : [];
    if (!this.state.lines.length) this.state.lines = [normalizeLine()];

    await this.loadProducts();
    this.recalculate();
  }

  async hydrated() {
    this.state.lines = Array.isArray(this.state.lines) ? this.state.lines.map(normalizeLine) : [normalizeLine()];
    if (!Array.isArray(this.state.products) || !this.state.products.length) await this.loadProducts();
    this.recalculate();
  }

  dehydrate() {
    this.prepareViewState();
    return this.state;
  }

  async loadProducts() {
    const products = await this.orderPlacement.loadProducts({ includeOutOfStock: false, limit: 500 });
    this.state.products = products;
    if (products[0]?.currency) this.state.currency = products[0].currency;
    return products;
  }

  productMap() {
    const map = new Map();
    for (const product of Array.isArray(this.state.products) ? this.state.products : []) {
      map.set(String(product.id), product);
    }
    return map;
  }

  recalculate() {
    const products = this.productMap();
    let subtotal = 0;
    let currency = this.state.currency || 'RWF';

    this.state.lines = (Array.isArray(this.state.lines) ? this.state.lines : [])
      .map(normalizeLine)
      .map((line) => {
        const product = products.get(String(line.product_id));
        const unitPrice = product ? money(product.price) : 0;
        const lineCurrency = product?.currency || currency;
        const lineTotal = money(unitPrice * line.quantity);
        if (product?.currency) currency = product.currency;
        subtotal += lineTotal;

        return {
          ...line,
          unit_price: unitPrice,
          line_total: lineTotal,
          currency: lineCurrency,
          stock: product ? number(product.stock, 0) : 0,
          product_name: product?.name || '',
          sku: product?.sku || '',
        };
      });

    if (!this.state.lines.length) this.state.lines = [normalizeLine()];

    const discount = Math.min(subtotal, Math.max(0, money(this.state.discount_amount || 0)));
    const total = money(subtotal - discount);
    const paymentType = clean(this.state.payment_type || 'paid_in_full') || 'paid_in_full';
    let amountPaid = total;

    if (paymentType === 'partial') amountPaid = Math.min(total, Math.max(0, money(this.state.amount_paid || 0)));
    else if (paymentType === 'unpaid') amountPaid = 0;

    this.state.currency = currency || 'RWF';
    this.state.subtotal = subtotal;
    this.state.discount_amount = discount;
    this.state.total = total;
    this.state.amount_paid = amountPaid;
    this.state.balance_due = Math.max(0, money(total - amountPaid));

    return this.state;
  }

  prepareViewState() {
    this.recalculate();
    this.state.linesHtml = this.renderLinesHtml();
    this.state.productOptionsHtml = this.renderProductOptionsHtml('');
    this.state.subtotalDisplay = formatMoney(this.state.subtotal, this.state.currency);
    this.state.totalDisplay = formatMoney(this.state.total, this.state.currency);
    this.state.balanceDueDisplay = formatMoney(this.state.balance_due, this.state.currency);
    this.state.amountPaidReadonly = this.state.payment_type === 'partial' ? '' : 'readonly';
    this.state.paymentTypeOptionsHtml = this.renderPaymentTypeOptionsHtml();
    this.state.paymentMethodOptionsHtml = this.renderPaymentMethodOptionsHtml();
    this.state.canSubmit = this.validatableLines().length > 0;
    this.state.summaryNote = this.summaryNote();
  }

  renderProductOptionsHtml(selectedId = '') {
    const options = ['<option value="">Select product</option>'];
    for (const product of Array.isArray(this.state.products) ? this.state.products : []) {
      const selected = String(product.id) === String(selectedId) ? ' selected' : '';
      const label = `${product.name} — ${formatMoney(product.price, product.currency)}${product.stock !== undefined ? ` · Stock ${product.stock}` : ''}`;
      options.push(`<option value="${escapeHtml(product.id)}"${selected}>${escapeHtml(label)}</option>`);
    }
    return options.join('');
  }

  renderLinesHtml() {
    return (Array.isArray(this.state.lines) ? this.state.lines : []).map((line, index) => {
      const productOptions = this.renderProductOptionsHtml(line.product_id);
      const stockClass = line.product_id && line.quantity > number(line.stock, 0) ? 'text-danger' : 'text-muted';
      const stockNote = line.product_id
        ? `SKU: ${line.sku || '—'} · Available: ${line.stock}`
        : 'Choose a product to load price and stock.';

      return `<tr data-line-id="${escapeHtml(line.id)}">
        <td>
          <select class="form-select pos-product-select" rn:model.lazy="lines.${index}.product_id">
            ${productOptions}
          </select>
          <small class="${stockClass} d-block mt-1">${escapeHtml(stockNote)}</small>
        </td>
        <td class="text-end text-nowrap">${escapeHtml(formatMoney(line.unit_price || 0, line.currency || this.state.currency))}</td>
        <td style="width:130px">
          <input type="number" min="1" step="1" value="${escapeHtml(line.quantity || 1)}" class="form-control" rn:model.lazy="lines.${index}.quantity" />
        </td>
        <td class="text-end fw-medium text-nowrap">${escapeHtml(formatMoney(line.line_total || 0, line.currency || this.state.currency))}</td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-text-danger rounded-pill btn-icon" rn:click="removeLine('${escapeHtml(line.id)}')" title="Remove">
            <i class="icon-base ti tabler-trash"></i>
          </button>
        </td>
      </tr>`;
    }).join('');
  }

  renderPaymentTypeOptionsHtml() {
    const value = this.state.payment_type || 'paid_in_full';
    const options = [
      ['paid_in_full', 'Pay in full'],
      ['partial', 'Partial payment'],
      ['unpaid', 'Unpaid / credit'],
    ];
    return options.map(([v, label]) => `<option value="${v}"${v === value ? ' selected' : ''}>${label}</option>`).join('');
  }

  renderPaymentMethodOptionsHtml() {
    const value = this.state.payment_method || 'cash';
    const options = [
      ['cash', 'Cash'],
      ['momo', 'Mobile Money'],
      ['card', 'Card'],
      ['bank', 'Bank transfer'],
      ['other', 'Other'],
    ];
    return options.map(([v, label]) => `<option value="${v}"${v === value ? ' selected' : ''}>${label}</option>`).join('');
  }

  validatableLines() {
    return (Array.isArray(this.state.lines) ? this.state.lines : [])
      .map(normalizeLine)
      .filter((line) => clean(line.product_id) && line.quantity > 0);
  }

  summaryNote() {
    const count = this.validatableLines().reduce((sum, line) => sum + line.quantity, 0);
    if (!count) return 'No sale items selected yet.';
    return `${count} item${count === 1 ? '' : 's'} ready to sell.`;
  }

  syncInput(path, value) {
    deepSet(this.state, path, value);
    if (path === 'payment_type' && value !== 'partial') this.state.amount_paid = 0;
    this.recalculate();
  }

  async reloadProducts() {
    await this.loadProducts();
    this.recalculate();
    this.state.alertType = 'info';
    this.state.alertMessage = 'Product catalog refreshed.';
  }

  addLine() {
    this.state.lines = Array.isArray(this.state.lines) ? this.state.lines : [];
    this.state.lines.push(normalizeLine());
    this.recalculate();
  }

  removeLine(lineId) {
    const id = clean(lineId);
    this.state.lines = (Array.isArray(this.state.lines) ? this.state.lines : []).filter((line) => line.id !== id);
    if (!this.state.lines.length) this.state.lines = [normalizeLine()];
    this.recalculate();
  }

  clearDraft() {
    this.state.lines = [normalizeLine()];
    this.state.discount_amount = 0;
    this.state.payment_type = 'paid_in_full';
    this.state.payment_method = 'cash';
    this.state.amount_paid = 0;
    this.state.customer_name = '';
    this.state.customer_phone = '';
    this.state.table_number = '';
    this.state.notes = '';
    this.state.alertType = 'info';
    this.state.alertMessage = 'Sale draft cleared.';
    this.recalculate();
  }

  validateDraft() {
    const lines = this.validatableLines();
    if (!lines.length) return 'Select at least one product.';

    for (const line of this.state.lines) {
      if (line.product_id && line.quantity > number(line.stock, 0)) {
        return `${line.product_name || 'Product'} has only ${line.stock} in stock.`;
      }
    }

    return '';
  }

  async placeOrder() {
    this.clearErrors();
    this.state.alertType = '';
    this.state.alertMessage = '';
    this.recalculate();

    const error = this.validateDraft();
    if (error) {
      this.state.alertType = 'danger';
      this.state.alertMessage = error;
      return;
    }

    try {
      const result = await this.orderPlacement.placeOrder({
        actor: this.state.actor || null,
        payload: {
          customer_name: this.state.customer_name,
          customer_phone: this.state.customer_phone,
          table_number: this.state.table_number,
          notes: this.state.notes,
          discount_amount: this.state.discount_amount,
          payment_type: this.state.payment_type,
          payment_method: this.state.payment_method,
          amount_paid: this.state.payment_type === 'paid_in_full' ? undefined : this.state.amount_paid,
          items: this.validatableLines().map((line) => ({ product_id: line.product_id, quantity: line.quantity })),
        },
        meta: {
          source: 'live:AppSalesCreate',
          component: 'AppSalesCreate',
        },
      });

      const order = result.order;
      this.state.lastOrderId = String(order?.id || order?.get?.('_id') || '');
      this.state.lastOrderNumber = String(order?.get?.('order_number') || order?.order_number || '');
      this.state.alertType = 'success';
      this.state.alertMessage = `Sale recorded successfully${this.state.lastOrderNumber ? ` (${this.state.lastOrderNumber})` : ''}.`;

      this.dispatchBrowserEvent('mav:order-created', {
        id: this.state.lastOrderId,
        order_number: this.state.lastOrderNumber,
        redirect: result.redirect,
      });
      this.dispatchBrowserEvent('mav:dashboard-refresh', {});

      this.state.lines = [normalizeLine()];
      this.state.discount_amount = 0;
      this.state.payment_type = 'paid_in_full';
      this.state.amount_paid = 0;
      await this.loadProducts();
      this.recalculate();
    } catch (err) {
      this.state.alertType = 'danger';
      this.state.alertMessage = err?.message || 'Could not record order.';
    }
  }
}