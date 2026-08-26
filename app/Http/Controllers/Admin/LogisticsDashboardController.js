// app/Http/Controllers/Admin/LogisticsDashboardController.js

import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';

const DEFAULT_CURRENCY = process.env.APP_CURRENCY || process.env.DEFAULT_CURRENCY || 'RWF';
const LOW_STOCK_THRESHOLD = Number(process.env.LOGISTICS_LOW_STOCK_THRESHOLD || 10);
const LATE_ORDER_MINUTES = Number(process.env.LOGISTICS_LATE_ORDER_MINUTES || 20);
const MAX_ORDER_WINDOW = Number(process.env.LOGISTICS_MAX_ORDERS || 5000);
const EXCLUDED_REVENUE_STATUSES = new Set(['voided', 'cancelled', 'canceled', 'refunded', 'draft']);

function clean(value) {
  return String(value ?? '').trim();
}

function numberValue(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function intValue(value, fallback = 0) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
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

function toDate(value, fallback = null) {
  if (!value) return fallback;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? fallback : value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function addDays(date, amount) {
  const d = new Date(date);
  d.setDate(d.getDate() + amount);
  return d;
}

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function shortDateLabel(key) {
  const d = new Date(`${key}T00:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function money(value, currency = DEFAULT_CURRENCY) {
  const n = numberValue(value, 0);

  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString()}`;
  }
}

function percent(value, total) {
  const n = numberValue(value, 0);
  const t = numberValue(total, 0);
  if (t <= 0) return 0;
  return Math.round((n / t) * 1000) / 10;
}

function orderCreatedAt(order) {
  return toDate(modelValue(order, 'createdAt', modelValue(order, 'client_created_at', null)), new Date(0));
}

function orderStatus(order) {
  return clean(modelValue(order, 'status', 'completed')).toLowerCase() || 'completed';
}

function orderPaymentStatus(order) {
  return clean(modelValue(order, 'payment_status', 'paid')).toLowerCase() || 'paid';
}

function orderType(order) {
  const type = clean(modelValue(order, 'order_type', 'sale')).toLowerCase();
  if (type === 'delivery') return 'Delivery';
  if (type === 'takeaway') return 'Takeaway';
  if (type === 'table') return 'Table Service';
  return 'Bar / POS';
}

function orderTotal(order) {
  return numberValue(modelValue(order, 'total', 0), 0);
}

function orderBalance(order) {
  return Math.max(0, numberValue(modelValue(order, 'balance_due', 0), 0));
}

function lineItems(order) {
  const items = modelValue(order, 'line_items', modelValue(order, 'items', []));
  return Array.isArray(items) ? items : [];
}

function itemCount(order) {
  return lineItems(order).reduce((sum, item) => sum + Math.max(0, intValue(item.quantity, 0)), 0);
}

function firstItemName(order) {
  const items = lineItems(order);
  if (!items.length) return 'Order items';
  const first = items[0];
  const extra = items.length > 1 ? ` +${items.length - 1} more` : '';
  return `${clean(first.product_name || first.name || 'Product')}${extra}`;
}

function isRevenueOrder(order) {
  return !EXCLUDED_REVENUE_STATUSES.has(orderStatus(order));
}

function isOpenOrder(order) {
  const status = orderStatus(order);
  return status === 'open' || status === 'pending';
}

function isLateOrder(order, now = new Date()) {
  if (!isOpenOrder(order)) return false;
  const createdAt = orderCreatedAt(order);
  const ageMs = now.getTime() - createdAt.getTime();
  return ageMs > LATE_ORDER_MINUTES * 60 * 1000;
}

function paymentLabel(value) {
  const v = clean(value).toLowerCase();
  if (v === 'momo') return 'Mobile Money';
  if (v === 'card') return 'Card';
  if (v === 'bank') return 'Bank';
  if (v === 'other') return 'Other';
  return 'Cash';
}

function routeProgress(order, now = new Date()) {
  const status = orderStatus(order);
  const payment = orderPaymentStatus(order);

  if (status === 'voided' || status === 'cancelled' || status === 'canceled') return 0;
  if (status === 'completed' && payment === 'paid') return 100;
  if (status === 'completed') return 85;
  if (status === 'open' || status === 'pending') {
    const ageMinutes = Math.max(0, (now.getTime() - orderCreatedAt(order).getTime()) / 60000);
    return Math.max(20, Math.min(80, Math.round(20 + ageMinutes * 2)));
  }

  return 60;
}

function warningCode(order, now = new Date()) {
  const status = orderStatus(order);
  const payment = orderPaymentStatus(order);
  if (status === 'voided' || status === 'cancelled' || status === 'canceled') return 5;
  if (isLateOrder(order, now)) return 3;
  if (payment === 'unpaid' || payment === 'partial' || orderBalance(order) > 0) return 2;
  if (orderType(order) === 'Delivery') return 4;
  return 1;
}

function tableRow(order, now = new Date()) {
  const id = modelId(order);
  const orderNumber = clean(modelValue(order, 'order_number', id || 'ORDER')) || 'ORDER';
  const employee = clean(modelValue(order, 'employee_name', 'Employee')) || 'Employee';
  const customer = clean(modelValue(order, 'customer_name', 'Walk-in customer')) || 'Walk-in customer';
  const table = clean(modelValue(order, 'table_number', ''));
  const destination = table || customer || orderType(order);
  const status = orderStatus(order);
  const payment = orderPaymentStatus(order);
  const currency = clean(modelValue(order, 'currency', DEFAULT_CURRENCY)) || DEFAULT_CURRENCY;

  return {
    id,
    order_id: id,
    location: orderNumber,
    order_number: orderNumber,
    start_city: 'Mama Africa VIP',
    start_country: employee,
    end_city: destination,
    end_country: `${orderType(order)} · ${paymentLabel(modelValue(order, 'payment_method', 'cash'))}`,
    warnings: warningCode(order, now),
    progress: routeProgress(order, now),
    total: orderTotal(order),
    total_display: money(orderTotal(order), currency),
    item_count: itemCount(order),
    item_summary: firstItemName(order),
    status,
    payment_status: payment,
    details_url: `/app-ecommerce-order-details?id=${encodeURIComponent(id)}`,
    receipt_url: `/admin/orders/${encodeURIComponent(id)}/receipt`,
    createdAt: orderCreatedAt(order).toISOString(),
  };
}

function productRow(product) {
  const stock = numberValue(modelValue(product, 'stock', 0), 0);
  const price = numberValue(modelValue(product, 'price', 0), 0);
  const currency = clean(modelValue(product, 'currency', DEFAULT_CURRENCY)) || DEFAULT_CURRENCY;

  return {
    id: modelId(product),
    name: clean(modelValue(product, 'name', 'Untitled Product')) || 'Untitled Product',
    sku: clean(modelValue(product, 'sku', '')),
    stock,
    price,
    value: stock * price,
    value_display: money(stock * price, currency),
    status: clean(modelValue(product, 'status', 'draft')) || 'draft',
  };
}

function categoryName(category) {
  return clean(modelValue(category, 'name', 'Uncategorized')) || 'Uncategorized';
}

async function tryGet(query, fallback = [], warnings = null, label = 'query') {
  try {
    const rows = await query.get();
    return Array.isArray(rows) ? rows : fallback;
  } catch (err) {
    if (warnings) warnings.push({ area: label, message: err?.message || String(err) });
    return fallback;
  }
}

async function tryCount(query, fallback = 0, warnings = null, label = 'count') {
  try {
    return await query.count();
  } catch (err) {
    if (warnings) warnings.push({ area: label, message: err?.message || String(err) });
    return fallback;
  }
}

function buildDailySeries(orders, days = 10) {
  const today = startOfDay(new Date());
  const keys = [];
  const map = new Map();

  for (let i = days - 1; i >= 0; i -= 1) {
    const key = dayKey(addDays(today, -i));
    keys.push(key);
    map.set(key, { orders: 0, completed: 0, revenue: 0 });
  }

  for (const order of orders) {
    const createdAt = orderCreatedAt(order);
    const key = dayKey(createdAt);
    if (!map.has(key)) continue;

    const bucket = map.get(key);
    bucket.orders += 1;
    if (isRevenueOrder(order)) {
      bucket.completed += orderStatus(order) === 'completed' ? 1 : 0;
      bucket.revenue += orderTotal(order);
    }
  }

  return {
    categories: keys.map(shortDateLabel),
    orders: keys.map((key) => map.get(key).orders),
    completed: keys.map((key) => map.get(key).completed),
    revenue: keys.map((key) => Math.round(map.get(key).revenue)),
  };
}

function buildExceptionChart({ orders, lowStock, outOfStock, now }) {
  let unpaid = 0;
  let late = 0;
  let voided = 0;

  for (const order of orders) {
    const status = orderStatus(order);
    const payment = orderPaymentStatus(order);
    if (payment === 'unpaid' || payment === 'partial' || orderBalance(order) > 0) unpaid += 1;
    if (isLateOrder(order, now)) late += 1;
    if (status === 'voided' || status === 'cancelled' || status === 'canceled') voided += 1;
  }

  const series = [lowStock.length, outOfStock.length, unpaid, late, voided];
  return {
    labels: ['Low stock', 'Out of stock', 'Unpaid / Partial', 'Late open orders', 'Voided / Cancelled'],
    series,
  };
}

function buildOverview({ ordersToday, completedToday, openOrders, unpaidOrders }) {
  const total = Math.max(1, ordersToday.length);
  const completed = completedToday.length;
  const open = openOrders.length;
  const unpaid = unpaidOrders.length;
  const ready = Math.max(0, completed - unpaid);
  const waiting = Math.max(0, total - completed - open);

  return [
    { key: 'completed', label: 'Completed / paid', value: ready, percent: percent(ready, total), className: 'bg-primary' },
    { key: 'open', label: 'Open orders', value: open, percent: percent(open, total), className: 'bg-warning' },
    { key: 'unpaid', label: 'Payment follow-up', value: unpaid, percent: percent(unpaid, total), className: 'bg-danger' },
    { key: 'waiting', label: 'Other / waiting', value: waiting, percent: Math.max(0, 100 - percent(ready, total) - percent(open, total) - percent(unpaid, total)), className: 'bg-info' },
  ];
}

function buildOrderTypeSplit(orders) {
  const map = new Map();
  for (const order of orders) {
    const label = orderType(order);
    map.set(label, (map.get(label) || 0) + 1);
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }));
}

function buildProductMovement(orders) {
  const map = new Map();
  for (const order of orders) {
    if (!isRevenueOrder(order)) continue;
    for (const item of lineItems(order)) {
      const name = clean(item.product_name || item.name || 'Product') || 'Product';
      const current = map.get(name) || { name, quantity: 0, revenue: 0 };
      current.quantity += numberValue(item.quantity, 0);
      current.revenue += numberValue(item.line_total, numberValue(item.quantity, 0) * numberValue(item.unit_price, 0));
      map.set(name, current);
    }
  }
  return [...map.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 8);
}

function timelineItems({ recentOrders, lowStockProducts }) {
  const items = [];

  for (const order of recentOrders.slice(0, 4)) {
    items.push({
      tone: orderStatus(order) === 'completed' ? 'success' : 'warning',
      icon: orderStatus(order) === 'completed' ? 'tabler-circle-check' : 'tabler-clock',
      label: orderStatus(order) === 'completed' ? 'Order completed' : 'Order in progress',
      title: modelValue(order, 'order_number', 'Order'),
      text: `${firstItemName(order)} · ${money(orderTotal(order), modelValue(order, 'currency', DEFAULT_CURRENCY))}`,
    });
  }

  for (const product of lowStockProducts.slice(0, 3)) {
    items.push({
      tone: 'danger',
      icon: 'tabler-alert-triangle',
      label: 'Low stock alert',
      title: modelValue(product, 'name', 'Product'),
      text: `${numberValue(modelValue(product, 'stock', 0), 0)} left in stock`,
    });
  }

  return items.slice(0, 6);
}

export default class LogisticsDashboardController {
  async index(req, res) {
    return res.render('app-logistics-dashboard', {
      logisticsUrl: '/admin/logistics/summary',
    });
  }

  async summary(req, res) {
    const warnings = [];
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const windowStart = startOfDay(addDays(now, -9));

    try {
      const [ordersWindow, recentOrders, lowStockProducts, outOfStockProducts, activeProducts, categories] = await Promise.all([
        tryGet(Order.query().where('createdAt', '>=', windowStart).latest('createdAt').take(MAX_ORDER_WINDOW), [], warnings, 'ordersWindow'),
        tryGet(Order.query().latest('createdAt').take(20), [], warnings, 'recentOrders'),
        tryGet(Product.query().where('stock', '<=', LOW_STOCK_THRESHOLD).latest('updatedAt').take(12), [], warnings, 'lowStockProducts'),
        tryGet(Product.query().where('stock', '<=', 0).latest('updatedAt').take(12), [], warnings, 'outOfStockProducts'),
        tryGet(Product.query().where('status', 'active').latest('updatedAt').take(2000), [], warnings, 'activeProducts'),
        tryGet(Category.query().where('active', true).orderBy('name', 'asc').take(500), [], warnings, 'categories'),
      ]);

      const ordersToday = ordersWindow.filter((order) => {
        const d = orderCreatedAt(order);
        return d >= todayStart && d <= todayEnd;
      });
      const completedToday = ordersToday.filter((order) => orderStatus(order) === 'completed' && isRevenueOrder(order));
      const openOrders = ordersWindow.filter((order) => isOpenOrder(order));
      const lateOrders = ordersWindow.filter((order) => isLateOrder(order, now));
      const unpaidOrders = ordersWindow.filter((order) => orderPaymentStatus(order) !== 'paid' || orderBalance(order) > 0);
      const voidedOrders = ordersWindow.filter((order) => ['voided', 'cancelled', 'canceled'].includes(orderStatus(order)));
      const todayRevenue = completedToday.reduce((sum, order) => sum + orderTotal(order), 0);
      const balanceDue = unpaidOrders.reduce((sum, order) => sum + orderBalance(order), 0);
      const inventoryValue = activeProducts.reduce((sum, product) => {
        const stock = numberValue(modelValue(product, 'stock', 0), 0);
        const price = numberValue(modelValue(product, 'price', 0), 0);
        return sum + stock * price;
      }, 0);

      const totalProducts = await tryCount(Product.query(), activeProducts.length, warnings, 'totalProducts');
      const totalOrders = await tryCount(Order.query(), recentOrders.length, warnings, 'totalOrders');

      const daily = buildDailySeries(ordersWindow, 10);
      const overview = buildOverview({ ordersToday, completedToday, openOrders, unpaidOrders });
      const exceptions = buildExceptionChart({ orders: ordersWindow, lowStock: lowStockProducts, outOfStock: outOfStockProducts, now });
      const typeSplit = buildOrderTypeSplit(ordersWindow);
      const movements = buildProductMovement(ordersWindow);
      const categoryMap = new Map(categories.map((category) => [modelId(category), categoryName(category)]));
      const lowStockRows = lowStockProducts.map((product) => ({
        ...productRow(product),
        category: categoryMap.get(String(modelValue(product, 'category_id', ''))) || 'Uncategorized',
      }));

      const tableRows = recentOrders.map((order) => tableRow(order, now));

      return res.json({
        ok: true,
        currency: DEFAULT_CURRENCY,
        generatedAt: now.toISOString(),
        cards: {
          onRoute: {
            value: ordersToday.length,
            label: 'Today orders in flow',
            trend: `${completedToday.length} completed`,
          },
          exceptions: {
            value: lowStockProducts.length + unpaidOrders.length + lateOrders.length + voidedOrders.length,
            label: 'Operational warnings',
            trend: `${lowStockProducts.length} low stock · ${unpaidOrders.length} payment follow-up`,
          },
          deviated: {
            value: lowStockProducts.length,
            label: 'Low-stock products',
            trend: `${outOfStockProducts.length} out of stock`,
          },
          late: {
            value: lateOrders.length,
            label: 'Late open orders',
            trend: `${LATE_ORDER_MINUTES}+ min open`,
          },
          todayRevenue: {
            value: todayRevenue,
            display: money(todayRevenue, DEFAULT_CURRENCY),
            label: 'Today revenue',
          },
          inventoryValue: {
            value: inventoryValue,
            display: money(inventoryValue, DEFAULT_CURRENCY),
            label: 'Inventory value',
          },
          balanceDue: {
            value: balanceDue,
            display: money(balanceDue, DEFAULT_CURRENCY),
            label: 'Balance due',
          },
          totalOrders: { value: totalOrders, label: 'All orders' },
          totalProducts: { value: totalProducts, label: 'Products' },
        },
        overview,
        charts: {
          shipment: daily,
          exceptions,
          typeSplit,
        },
        lists: {
          tableRows,
          recentOrders: tableRows.slice(0, 8),
          lowStockProducts: lowStockRows,
          productMovements: movements,
          timeline: timelineItems({ recentOrders, lowStockProducts }),
        },
        warnings,
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        message: err?.message || 'Could not load logistics dashboard data.',
        warnings,
      });
    }
  }
}

export { LogisticsDashboardController };