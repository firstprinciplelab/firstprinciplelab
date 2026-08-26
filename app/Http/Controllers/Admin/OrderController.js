// app/Http/Controllers/Admin/OrderController.js

import { ObjectId } from '#rawmongo';
import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';

function clean(value) {
  return String(value ?? '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
}

function queryValue(req, key, fallback = undefined) {
  return req?.query?.[key] ?? fallback;
}

function bodyValue(req, key, fallback = undefined) {
  return req?.body?.[key] ?? fallback;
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

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function isObjectIdLike(value) {
  const s = clean(value);
  if (!s) return false;
  try {
    return ObjectId.isValid(s);
  } catch {
    return /^[a-f0-9]{24}$/i.test(s);
  }
}

function orderLookupValue(req) {
  return clean(
    paramValue(req, 'id') ||
    queryValue(req, 'id') ||
    queryValue(req, 'order') ||
    queryValue(req, 'order_number') ||
    ''
  );
}

async function findOrder(value) {
  const ref = clean(value);
  if (!ref) return null;

  if (isObjectIdLike(ref)) {
    const byId = await Order.find(ref);
    if (byId) return byId;
  }

  return Order.byNumber(ref);
}

function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function currencyOf(orderOrDoc) {
  return clean(modelValue(orderOrDoc, 'currency', orderOrDoc?.currency || 'RWF')).toUpperCase() || 'RWF';
}

function formatMoney(value, currency = 'RWF') {
  const n = number(value, 0);
  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString()}`;
  }
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return clean(value);
  return new Intl.DateTimeFormat('en-RW', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function badgeClass(kind, value) {
  const v = lower(value);
  if (kind === 'payment') {
    if (v === 'paid') return 'bg-label-success';
    if (v === 'partial') return 'bg-label-warning';
    return 'bg-label-danger';
  }

  if (v === 'completed') return 'bg-label-success';
  if (v === 'open') return 'bg-label-info';
  if (v === 'voided' || v === 'cancelled' || v === 'refunded') return 'bg-label-secondary';
  return 'bg-label-primary';
}

function titleCase(value) {
  return clean(value)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function firstImageFromSnapshot(snapshot) {
  const images = snapshot?.images || snapshot?.product_snapshot?.images || [];
  if (!Array.isArray(images) || images.length === 0) return '';
  const first = images.find((image) => image && (image.url || image.location || image.path));
  if (!first) return '';
  if (first.url || first.location) return String(first.url || first.location);
  const p = String(first.path || '').replace(/^\/+/, '');
  return p ? `/storage/${p}` : '';
}

function lineItemRows(order) {
  const currency = currencyOf(order);
  const items = Array.isArray(modelValue(order, 'line_items', [])) ? modelValue(order, 'line_items', []) : [];

  return items.map((item, index) => {
    const quantity = number(item.quantity, 1);
    const unitPrice = number(item.unit_price, 0);
    const lineTotal = number(item.line_total, quantity * unitPrice);
    const snapshot = item.product_snapshot || {};

    return {
      id: String(item.product_id || index + 1),
      product_id: String(item.product_id || ''),
      product_name: clean(item.product_name || snapshot.name || 'Product'),
      product_info: clean(item.sku || snapshot.sku || ''),
      sku: clean(item.sku || snapshot.sku || ''),
      image: firstImageFromSnapshot(snapshot),
      price: unitPrice,
      unit_price: unitPrice,
      display_price: formatMoney(unitPrice, item.currency || currency),
      qty: quantity,
      quantity,
      total: lineTotal,
      line_total: lineTotal,
      display_total: formatMoney(lineTotal, item.currency || currency),
      currency: item.currency || currency,
      product_snapshot: snapshot,
    };
  });
}

function serializeOrder(order) {
  const doc = plainModel(order);
  const currency = currencyOf(order);
  const id = modelId(order);
  const createdAt = modelValue(order, 'createdAt', doc.createdAt || null);
  const updatedAt = modelValue(order, 'updatedAt', doc.updatedAt || null);
  const customerName = clean(modelValue(order, 'customer_name', doc.customer_name || '')) || 'Walk-in customer';
  const customerPhone = clean(modelValue(order, 'customer_phone', doc.customer_phone || ''));
  const status = lower(modelValue(order, 'status', doc.status || 'completed')) || 'completed';
  const paymentStatus = lower(modelValue(order, 'payment_status', doc.payment_status || 'paid')) || 'paid';
  const paymentMethod = lower(modelValue(order, 'payment_method', doc.payment_method || 'cash')) || 'cash';
  const rows = lineItemRows(order);

  return {
    ...doc,
    id,
    order_number: clean(modelValue(order, 'order_number', doc.order_number || '')),
    customer_display: customerPhone ? `${customerName} · ${customerPhone}` : customerName,
    customer_name: customerName,
    customer_phone: customerPhone,
    employee_name: clean(modelValue(order, 'employee_name', doc.employee_name || '')) || 'Employee',
    table_number: clean(modelValue(order, 'table_number', doc.table_number || '')),
    currency,
    line_items: rows,
    item_count: rows.reduce((sum, item) => sum + number(item.quantity, 0), 0),
    subtotal: number(modelValue(order, 'subtotal', doc.subtotal), 0),
    discount_amount: number(modelValue(order, 'discount_amount', doc.discount_amount), 0),
    tax_amount: number(modelValue(order, 'tax_amount', doc.tax_amount), 0),
    total: number(modelValue(order, 'total', doc.total), 0),
    amount_paid: number(modelValue(order, 'amount_paid', doc.amount_paid), 0),
    balance_due: number(modelValue(order, 'balance_due', doc.balance_due), 0),
    displaySubtotal: formatMoney(modelValue(order, 'subtotal', doc.subtotal), currency),
    displayDiscount: formatMoney(modelValue(order, 'discount_amount', doc.discount_amount), currency),
    displayTax: formatMoney(modelValue(order, 'tax_amount', doc.tax_amount), currency),
    displayTotal: modelValue(order, 'displayTotal', doc.displayTotal) || formatMoney(modelValue(order, 'total', doc.total), currency),
    displayPaid: formatMoney(modelValue(order, 'amount_paid', doc.amount_paid), currency),
    displayBalance: formatMoney(modelValue(order, 'balance_due', doc.balance_due), currency),
    payment_type: lower(modelValue(order, 'payment_type', doc.payment_type || 'paid_in_full')) || 'paid_in_full',
    payment_status: paymentStatus,
    payment_status_label: titleCase(paymentStatus),
    payment_status_class: badgeClass('payment', paymentStatus),
    payment_method: paymentMethod,
    payment_method_label: titleCase(paymentMethod),
    status,
    status_label: titleCase(status),
    status_class: badgeClass('status', status),
    createdAt,
    updatedAt,
    created_at_label: formatDate(createdAt),
    updated_at_label: formatDate(updatedAt),
    payments: Array.isArray(modelValue(order, 'payments', doc.payments || [])) ? modelValue(order, 'payments', doc.payments || []) : [],
    notes: clean(modelValue(order, 'notes', doc.notes || '')),
    metadata: modelValue(order, 'metadata', doc.metadata || {}) || {},
  };
}

function summarizeOrders(orders) {
  let revenue = 0;
  let balanceDue = 0;
  let paidOrders = 0;
  let voidedOrders = 0;

  for (const order of orders) {
    const status = lower(modelValue(order, 'status', 'completed'));
    const payment = lower(modelValue(order, 'payment_status', 'paid'));

    if (status === 'voided' || status === 'cancelled') {
      voidedOrders++;
      continue;
    }

    revenue += number(modelValue(order, 'total', 0), 0);
    balanceDue += number(modelValue(order, 'balance_due', 0), 0);
    if (payment === 'paid') paidOrders++;
  }

  return { totalOrders: orders.length, revenue, balanceDue, paidOrders, voidedOrders };
}

function orderListRow(order) {
  const o = serializeOrder(order);
  return {
    id: o.id,
    order: o.order_number,
    order_number: o.order_number,
    date: o.createdAt,
    date_label: o.created_at_label,
    customer: o.customer_name,
    customer_phone: o.customer_phone,
    payment: o.payment_status,
    payment_label: o.payment_status_label,
    status: o.status,
    status_label: o.status_label,
    method: o.payment_method,
    method_label: o.payment_method_label,
    employee: o.employee_name,
    total: o.total,
    displayTotal: o.displayTotal,
    item_count: o.item_count,
    details_url: `/app-ecommerce-order-details?id=${encodeURIComponent(o.id)}`,
  };
}

function receiptHtml(order) {
  const o = serializeOrder(order);
  const rows = o.line_items.map((item) => `
    <tr>
      <td>${escapeHtml(item.product_name)}<br><small>${escapeHtml(item.sku || '')}</small></td>
      <td style="text-align:right">${escapeHtml(item.quantity)}</td>
      <td style="text-align:right">${escapeHtml(item.display_price)}</td>
      <td style="text-align:right">${escapeHtml(item.display_total)}</td>
    </tr>
  `).join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt ${escapeHtml(o.order_number)}</title>
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:24px;color:#111827}
    .receipt{max-width:420px;margin:auto}.center{text-align:center}.muted{color:#6b7280}
    table{width:100%;border-collapse:collapse;margin-top:18px}td,th{padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px}
    .totals td{border-bottom:0}.total{font-size:20px;font-weight:700}.actions{margin-top:24px;text-align:center}@media print{.actions{display:none}body{margin:0}}
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <h2>Mama Africa VIP</h2>
      <div class="muted">Kigali, Rwanda</div>
      <h3>Receipt</h3>
      <div><strong>${escapeHtml(o.order_number)}</strong></div>
      <div class="muted">${escapeHtml(o.created_at_label)}</div>
    </div>

    <p>
      <strong>Customer:</strong> ${escapeHtml(o.customer_name)}<br>
      <strong>Employee:</strong> ${escapeHtml(o.employee_name)}<br>
      ${o.table_number ? `<strong>Table:</strong> ${escapeHtml(o.table_number)}<br>` : ''}
      <strong>Payment:</strong> ${escapeHtml(o.payment_method_label)} · ${escapeHtml(o.payment_status_label)}
    </p>

    <table>
      <thead><tr><th style="text-align:left">Item</th><th style="text-align:right">Qty</th><th style="text-align:right">Price</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

    <table class="totals">
      <tr><td>Subtotal</td><td style="text-align:right">${escapeHtml(o.displaySubtotal)}</td></tr>
      <tr><td>Discount</td><td style="text-align:right">${escapeHtml(o.displayDiscount)}</td></tr>
      <tr><td>Tax</td><td style="text-align:right">${escapeHtml(o.displayTax)}</td></tr>
      <tr class="total"><td>Total</td><td style="text-align:right">${escapeHtml(o.displayTotal)}</td></tr>
      <tr><td>Paid</td><td style="text-align:right">${escapeHtml(o.displayPaid)}</td></tr>
      <tr><td>Balance</td><td style="text-align:right">${escapeHtml(o.displayBalance)}</td></tr>
    </table>

    <p class="center muted">Murakoze / Thank you!</p>
    <div class="actions"><button onclick="window.print()">Print receipt</button></div>
  </div>
</body>
</html>`;
}

export default class OrderController {
  async index(req, res) {
    return res.render('app-ecommerce-order-list');
  }

  async details(req, res) {
    return res.render('app-ecommerce-order-details');
  }

  async datatable(req, res) {
    try {
      const status = lower(queryValue(req, 'status', ''));
      const payment = lower(queryValue(req, 'payment', ''));
      const method = lower(queryValue(req, 'method', ''));
      const search = lower(queryValue(req, 'search', ''));

      let query = Order.query().latest('createdAt');
      if (status) query = query.where('status', status);
      if (payment) query = query.where('payment_status', payment);
      if (method) query = query.where('payment_method', method);

      const orders = await query.get();
      let rows = orders;

      if (search) {
        rows = rows.filter((order) => {
          const o = serializeOrder(order);
          return [o.order_number, o.customer_name, o.customer_phone, o.employee_name, o.table_number]
            .some((value) => lower(value).includes(search));
        });
      }

      return res.json({
        ok: true,
        data: rows.map(orderListRow),
        recordsTotal: rows.length,
        recordsFiltered: rows.length,
        summary: summarizeOrders(rows),
      });
    } catch (err) {
      return res.status(Number(err?.statusCode || err?.status || 500)).json({
        ok: false,
        message: err?.message || 'Could not load orders.',
      });
    }
  }

  async show(req, res) {
    return this.detailsJson(req, res);
  }

  async detailsJson(req, res) {
    try {
      const ref = orderLookupValue(req);
      const order = await findOrder(ref);

      if (!order) {
        return res.status(404).json({ ok: false, message: 'Order not found.' });
      }

      const payload = serializeOrder(order);
      return res.json({
        ok: true,
        order: payload,
        data: payload.line_items,
      });
    } catch (err) {
      return res.status(Number(err?.statusCode || err?.status || 500)).json({
        ok: false,
        message: err?.message || 'Could not load order details.',
      });
    }
  }

  async receipt(req, res) {
    try {
      const order = await findOrder(orderLookupValue(req));
      if (!order) return res.status(404).send('Order not found.');

      res.header?.('Content-Type', 'text/html; charset=utf-8');
      return res.send(receiptHtml(order));
    } catch (err) {
      return res.status(Number(err?.statusCode || err?.status || 500)).send(err?.message || 'Could not render receipt.');
    }
  }

  async void(req, res) {
    try {
      const order = await findOrder(orderLookupValue(req));
      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

      const currentStatus = lower(modelValue(order, 'status', ''));
      if (currentStatus === 'voided') {
        return res.json({ ok: true, message: 'Order is already voided.', order: serializeOrder(order) });
      }

      const restoreStock = bodyValue(req, 'restoreStock', bodyValue(req, 'restore_stock', false));
      const shouldRestoreStock = restoreStock === true || ['1', 'true', 'yes', 'on'].includes(lower(restoreStock));

      if (shouldRestoreStock) {
        for (const item of lineItemRows(order)) {
          if (!item.product_id || !isObjectIdLike(item.product_id)) continue;
          try {
            const product = await Product.find(item.product_id);
            if (!product) continue;
            product.set('stock', number(product.get('stock'), 0) + number(item.quantity, 0));
            await product.save();
          } catch (err) {
            console.warn('[OrderController] Could not restore stock for item:', item.product_id, err?.message || err);
          }
        }
      }

      order.void?.(clean(bodyValue(req, 'reason', 'Voided from order details page')));
      if (!order.void) {
        order.set('status', 'voided');
        order.set('metadata', {
          ...(order.get('metadata') || {}),
          voidedAt: new Date(),
          voidReason: clean(bodyValue(req, 'reason', 'Voided from order details page')),
        });
      }

      await order.save();

      return res.json({
        ok: true,
        message: 'Order voided successfully.',
        restoredStock: shouldRestoreStock,
        order: serializeOrder(order),
      });
    } catch (err) {
      return res.status(Number(err?.statusCode || err?.status || 500)).json({
        ok: false,
        message: err?.message || 'Could not void order.',
      });
    }
  }

  async cancel(req, res) {
    return this.void(req, res);
  }

  async destroy(req, res) {
    return this.void(req, res);
  }
}

export { OrderController };