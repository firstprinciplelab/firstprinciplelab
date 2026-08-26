// app/Http/Controllers/Admin/OrderDetailsController.js

import { ObjectId } from '#rawmongo';
import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';

function clean(value) {
  return String(value ?? '').trim();
}

function paramValue(req, key, fallback = undefined) {
  return req?.params?.[key] ?? req?.param?.(key) ?? fallback;
}

function queryValue(req, key, fallback = undefined) {
  return req?.query?.[key] ?? req?.input?.(key) ?? fallback;
}

function bodyValue(req, key, fallback = undefined) {
  return req?.body?.[key] ?? fallback;
}

function boolValue(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;

  const text = clean(value).toLowerCase();
  if (['1', 'true', 'yes', 'on', 'checked'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', 'unchecked'].includes(text)) return false;

  return fallback;
}

function modelValue(model, key, fallback = undefined) {
  if (!model) return fallback;

  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }

  return model[key] === undefined ? fallback : model[key];
}

function modelId(model) {
  const id = modelValue(model, '_id', modelValue(model, 'id', null));
  return id == null ? '' : String(id);
}

function plainModel(model) {
  if (!model) return {};
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function responseStatus(err, fallback = 500) {
  const status = Number(err?.statusCode ?? err?.status ?? err?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateTime(value) {
  const d = asDate(value);
  if (!d) return { date: '', time: '', text: '', iso: '' };

  const date = d.toLocaleDateString('en-RW', { year: 'numeric', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-RW', { hour: '2-digit', minute: '2-digit' });

  return { date, time, text: `${date}, ${time}`, iso: d.toISOString() };
}

function formatMoney(value, currency = 'RWF') {
  const amount = Number(value || 0);
  const code = clean(currency || 'RWF').toUpperCase();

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

function paymentMethodLabel(value) {
  const labels = {
    cash: 'Cash',
    momo: 'Mobile Money',
    card: 'Card',
    bank: 'Bank',
    other: 'Other',
  };

  return labels[clean(value || 'cash').toLowerCase()] || 'Cash';
}

function paymentStatusLabel(value) {
  const labels = {
    paid: 'Paid',
    partial: 'Partial',
    unpaid: 'Unpaid',
  };

  return labels[clean(value || 'paid').toLowerCase()] || 'Paid';
}

function paymentClass(value) {
  const status = clean(value || '').toLowerCase();
  if (status === 'paid') return 'bg-label-success';
  if (status === 'partial') return 'bg-label-warning';
  if (status === 'unpaid') return 'bg-label-danger';
  return 'bg-label-secondary';
}

function paymentTextClass(value) {
  const status = clean(value || '').toLowerCase();
  if (status === 'paid') return 'text-success';
  if (status === 'partial') return 'text-warning';
  if (status === 'unpaid') return 'text-danger';
  return 'text-secondary';
}

function orderStatusLabel(value) {
  const labels = {
    completed: 'Completed',
    open: 'Open',
    cancelled: 'Cancelled',
    voided: 'Voided',
    refunded: 'Refunded',
  };

  return labels[clean(value || 'completed').toLowerCase()] || 'Completed';
}

function statusClass(value) {
  const status = clean(value || '').toLowerCase();
  if (status === 'completed') return 'bg-label-success';
  if (status === 'open') return 'bg-label-warning';
  if (status === 'voided' || status === 'cancelled') return 'bg-label-secondary';
  if (status === 'refunded') return 'bg-label-info';
  return 'bg-label-primary';
}

function lineItems(order) {
  const items = modelValue(order, 'line_items', []);
  return Array.isArray(items) ? items : [];
}

function itemImage(item) {
  const snapshot = item?.product_snapshot || {};
  const images = snapshot.images || item.images || [];
  if (!Array.isArray(images)) return '';

  const first = images.find((image) => image && (image.url || image.location || image.path));
  if (!first) return '';

  if (first.url || first.location) return clean(first.url || first.location);

  const path = clean(first.path).replace(/^\/+/, '');
  return path ? `/storage/${path}` : '';
}

function itemRows(order) {
  const currency = clean(modelValue(order, 'currency', 'RWF')).toUpperCase() || 'RWF';

  return lineItems(order).map((item, index) => {
    const quantity = Number(item.quantity || 0);
    const unitPrice = Number(item.unit_price || 0);
    const lineTotal = Number(item.line_total ?? quantity * unitPrice);
    const itemCurrency = clean(item.currency || currency).toUpperCase() || currency;

    return {
      id: `${modelId(order)}-${index}`,
      index,
      product_id: item.product_id ? String(item.product_id) : '',
      product_name: item.product_name || 'Item',
      product_info: item.sku || item.product_snapshot?.category || '',
      sku: item.sku || '',
      image: itemImage(item),
      price: unitPrice,
      unit_price: unitPrice,
      display_price: formatMoney(unitPrice, itemCurrency),
      qty: quantity,
      quantity,
      total: lineTotal,
      line_total: lineTotal,
      display_total: formatMoney(lineTotal, itemCurrency),
      currency: itemCurrency,
      product_snapshot: item.product_snapshot || {},
    };
  });
}

function customerLabel(order) {
  const customer = clean(modelValue(order, 'customer_name', '')) || 'Walk-in customer';
  const table = clean(modelValue(order, 'table_number', ''));
  return table ? `${customer} · ${table}` : customer;
}

function employeeLabel(order) {
  const direct = clean(modelValue(order, 'employee_name', ''));
  if (direct) return direct;

  const metadata = modelValue(order, 'metadata', {}) || {};
  const createdBy = metadata.createdBy || metadata.employee || {};
  return clean(createdBy.name || createdBy.email || '') || 'Employee';
}

function orderDetails(order) {
  const currency = clean(modelValue(order, 'currency', 'RWF')).toUpperCase() || 'RWF';
  const created = formatDateTime(modelValue(order, 'createdAt', modelValue(order, 'created_at', null)));
  const updated = formatDateTime(modelValue(order, 'updatedAt', modelValue(order, 'updated_at', null)));
  const status = clean(modelValue(order, 'status', 'completed')).toLowerCase() || 'completed';
  const paymentStatus = clean(modelValue(order, 'payment_status', 'paid')).toLowerCase() || 'paid';
  const method = clean(modelValue(order, 'payment_method', 'cash')).toLowerCase() || 'cash';
  const items = itemRows(order);
  const metadata = modelValue(order, 'metadata', {}) || {};

  return {
    id: modelId(order),
    order_number: modelValue(order, 'order_number', ''),
    source: modelValue(order, 'source', 'pos'),
    order_type: modelValue(order, 'order_type', 'sale'),
    status,
    status_label: orderStatusLabel(status),
    status_class: statusClass(status),
    payment_type: modelValue(order, 'payment_type', 'paid_in_full'),
    payment_status: paymentStatus,
    payment_status_label: paymentStatusLabel(paymentStatus),
    payment_class: paymentClass(paymentStatus),
    payment_text_class: paymentTextClass(paymentStatus),
    payment_method: method,
    payment_method_label: paymentMethodLabel(method),
    payment_type_label: clean(modelValue(order, 'payment_type', 'paid_in_full')).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    employee_id: modelValue(order, 'employee_id', ''),
    employee_name: employeeLabel(order),
    customer_name: modelValue(order, 'customer_name', '') || 'Walk-in customer',
    customer_phone: modelValue(order, 'customer_phone', ''),
    table_number: modelValue(order, 'table_number', ''),
    customer_label: customerLabel(order),
    currency,
    items,
    line_items: items,
    item_count: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    subtotal: Number(modelValue(order, 'subtotal', 0) || 0),
    discount_amount: Number(modelValue(order, 'discount_amount', 0) || 0),
    tax_amount: Number(modelValue(order, 'tax_amount', 0) || 0),
    total: Number(modelValue(order, 'total', 0) || 0),
    amount_paid: Number(modelValue(order, 'amount_paid', 0) || 0),
    balance_due: Number(modelValue(order, 'balance_due', 0) || 0),
    display_subtotal: formatMoney(modelValue(order, 'subtotal', 0), currency),
    display_discount: formatMoney(modelValue(order, 'discount_amount', 0), currency),
    display_tax: formatMoney(modelValue(order, 'tax_amount', 0), currency),
    display_total: modelValue(order, 'displayTotal', null) || formatMoney(modelValue(order, 'total', 0), currency),
    display_amount_paid: formatMoney(modelValue(order, 'amount_paid', 0), currency),
    display_balance_due: formatMoney(modelValue(order, 'balance_due', 0), currency),
    subtotal_display: formatMoney(modelValue(order, 'subtotal', 0), currency),
    discount_display: formatMoney(modelValue(order, 'discount_amount', 0), currency),
    tax_display: formatMoney(modelValue(order, 'tax_amount', 0), currency),
    total_display: modelValue(order, 'displayTotal', null) || formatMoney(modelValue(order, 'total', 0), currency),
    amount_paid_display: formatMoney(modelValue(order, 'amount_paid', 0), currency),
    balance_due_display: formatMoney(modelValue(order, 'balance_due', 0), currency),
    status_badge_class: statusClass(status),
    payment_badge_class: paymentClass(paymentStatus),
    notes: modelValue(order, 'notes', ''),
    metadata,
    created_at: created.iso,
    created_at_text: created.text,
    created_at_display: created.text,
    updated_at: updated.iso,
    updated_at_text: updated.text,
    updated_at_display: updated.text,
    payments: Array.isArray(modelValue(order, 'payments', [])) ? modelValue(order, 'payments', []) : [],
    urls: {
      details: `/app-ecommerce-order-details?id=${encodeURIComponent(modelId(order))}`,
      json: `/admin/order-details/${encodeURIComponent(modelId(order))}`,
      items: `/admin/order-details/${encodeURIComponent(modelId(order))}/items`,
      receipt: `/admin/order-details/${encodeURIComponent(modelId(order))}/receipt`,
      void: `/admin/order-details/${encodeURIComponent(modelId(order))}/void`,
      markPaid: `/admin/order-details/${encodeURIComponent(modelId(order))}/paid`,
    },
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function receiptHtml(order) {
  const details = orderDetails(order);
  const rows = details.items.map((item) => `
    <tr>
      <td>${escapeHtml(item.product_name)}<br><small>${escapeHtml(item.sku)}</small></td>
      <td style="text-align:right;">${escapeHtml(item.quantity)}</td>
      <td style="text-align:right;">${escapeHtml(item.display_price)}</td>
      <td style="text-align:right;">${escapeHtml(item.display_total)}</td>
    </tr>`).join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt ${escapeHtml(details.order_number)}</title>
  <style>
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 24px; color: #222; }
    .receipt { max-width: 420px; margin: 0 auto; }
    h1, h2, p { margin: 0; }
    h1 { font-size: 20px; }
    h2 { font-size: 16px; margin-top: 4px; }
    .muted { color: #666; font-size: 12px; }
    .hr { border-top: 1px dashed #aaa; margin: 14px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; border-bottom: 1px solid #ddd; padding: 6px 0; }
    td { padding: 6px 0; vertical-align: top; }
    .totals td { padding: 3px 0; }
    .total { font-weight: 700; font-size: 16px; }
    .print { margin: 16px 0; text-align: center; }
    @media print { .print { display: none; } body { margin: 0; } }
  </style>
</head>
<body>
  <div class="receipt">
    <div style="text-align:center;">
      <h1>Mama Africa VIP</h1>
      <p class="muted">Kigali, Rwanda</p>
      <h2>Sales Receipt</h2>
    </div>
    <div class="hr"></div>
    <p><strong>Order:</strong> ${escapeHtml(details.order_number)}</p>
    <p><strong>Date:</strong> ${escapeHtml(details.created_at_text)}</p>
    <p><strong>Customer:</strong> ${escapeHtml(details.customer_label)}</p>
    <p><strong>Employee:</strong> ${escapeHtml(details.employee_name)}</p>
    <div class="hr"></div>
    <table>
      <thead><tr><th>Item</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Price</th><th style="text-align:right;">Total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="hr"></div>
    <table class="totals">
      <tr><td>Subtotal</td><td style="text-align:right;">${escapeHtml(details.display_subtotal)}</td></tr>
      <tr><td>Discount</td><td style="text-align:right;">-${escapeHtml(details.display_discount)}</td></tr>
      <tr><td>Tax</td><td style="text-align:right;">${escapeHtml(details.display_tax)}</td></tr>
      <tr class="total"><td>Total</td><td style="text-align:right;">${escapeHtml(details.display_total)}</td></tr>
      <tr><td>Paid</td><td style="text-align:right;">${escapeHtml(details.display_amount_paid)}</td></tr>
      <tr><td>Balance</td><td style="text-align:right;">${escapeHtml(details.display_balance_due)}</td></tr>
      <tr><td>Method</td><td style="text-align:right;">${escapeHtml(details.payment_method_label)}</td></tr>
    </table>
    <div class="hr"></div>
    <p class="muted" style="text-align:center;">Thank you.</p>
    <div class="print"><button onclick="window.print()">Print receipt</button></div>
  </div>
</body>
</html>`;
}

async function restoreStockForOrder(order) {
  const restored = [];
  const errors = [];

  for (const item of lineItems(order)) {
    const rawId = item.product_id;
    if (!rawId || !ObjectId.isValid(String(rawId))) continue;

    try {
      const product = await Product.find(String(rawId));
      if (!product) continue;

      if (typeof product.adjustStock === 'function') product.adjustStock(Number(item.quantity || 0));
      else product.set('stock', Number(modelValue(product, 'stock', 0) || 0) + Number(item.quantity || 0));

      await product.save();
      restored.push({ product_id: String(rawId), quantity: Number(item.quantity || 0) });
    } catch (err) {
      errors.push({ product_id: String(rawId), message: err?.message || String(err) });
    }
  }

  return { restored, errors };
}

export default class OrderDetailsController {
  async index(req, res) {
    const orderId = clean(paramValue(req, 'id', queryValue(req, 'id', queryValue(req, 'order', ''))));

    return res.render('app-ecommerce-order-details', {
      orderId,
    });
  }

  async show(req, res) {
    try {
      const order = await this.findOrder(req);
      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

      const details = orderDetails(order);

      return res.json({
        ok: true,
        order: details,
        details,
        raw: plainModel(order),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load order.' });
    }
  }

  async details(req, res) {
    return this.show(req, res);
  }

  async items(req, res) {
    try {
      const order = await this.findOrder(req);
      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.', data: [] });

      return res.json({
        ok: true,
        data: itemRows(order),
        recordsTotal: itemRows(order).length,
        recordsFiltered: itemRows(order).length,
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load order items.', data: [] });
    }
  }

  async receipt(req, res) {
    try {
      const order = await this.findOrder(req);
      if (!order) return res.status(404).send('Order not found.');

      return res.header('Content-Type', 'text/html; charset=utf-8').send(receiptHtml(order));
    } catch (err) {
      return res.status(responseStatus(err)).send(err?.message || 'Could not render receipt.');
    }
  }

  async markPaid(req, res) {
    try {
      const order = await this.findOrder(req);
      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

      const method = clean(bodyValue(req, 'payment_method', modelValue(order, 'payment_method', 'cash'))) || 'cash';
      const amount = Number(bodyValue(req, 'amount_paid', modelValue(order, 'total', 0)) || 0);

      if (typeof order.markPaid === 'function') order.markPaid(method, amount);
      else {
        const total = Number(modelValue(order, 'total', 0) || 0);
        order
          .set('payment_type', amount >= total ? 'paid_in_full' : 'partial')
          .set('payment_status', amount >= total ? 'paid' : (amount > 0 ? 'partial' : 'unpaid'))
          .set('payment_method', method)
          .set('amount_paid', amount)
          .set('balance_due', Math.max(0, total - amount));
      }

      await order.save();

      return res.json({ ok: true, message: 'Payment updated.', order: plainModel(order), details: orderDetails(order) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update payment.' });
    }
  }

  async void(req, res) {
    try {
      const order = await this.findOrder(req);
      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

      const status = clean(modelValue(order, 'status', '')).toLowerCase();
      if (status === 'voided' || status === 'cancelled') {
        return res.json({ ok: true, message: 'Order is already voided/cancelled.', order: plainModel(order), details: orderDetails(order) });
      }

      const restoreStock = boolValue(bodyValue(req, 'restore_stock', true), true);
      const reason = clean(bodyValue(req, 'reason', 'Voided from order details')) || 'Voided from order details';
      const stock = restoreStock ? await restoreStockForOrder(order) : { restored: [], errors: [] };

      if (typeof order.void === 'function') order.void(reason);
      else order.set('status', 'voided');

      order.set('metadata', {
        ...(modelValue(order, 'metadata', {}) || {}),
        stockRestored: restoreStock,
        stockRestoreResult: stock,
        voidedFrom: 'order-details',
      });

      await order.save();

      return res.json({
        ok: true,
        message: restoreStock ? 'Order voided and stock restored.' : 'Order voided.',
        order: orderDetails(order),
        details: orderDetails(order),
        raw: plainModel(order),
        stock,
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not void order.' });
    }
  }

  async findOrder(req) {
    const id = clean(paramValue(req, 'id', queryValue(req, 'id', queryValue(req, 'order', ''))));
    if (!id) return null;

    if (ObjectId.isValid(id)) {
      const byId = await Order.find(id);
      if (byId) return byId;
    }

    return Order.byNumber(id);
  }
}

export { OrderDetailsController };