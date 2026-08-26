// app/Http/Controllers/Admin/DashboardController.js

import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';
import { User } from '#models/User.js';

const VALID_ORDER_STATUSES = ['completed', 'open'];
const INVALID_ORDER_STATUSES = ['voided', 'cancelled', 'refunded'];
const DEFAULT_CURRENCY = process.env.APP_CURRENCY || process.env.STORE_CURRENCY || 'RWF';
const LOW_STOCK_THRESHOLD = Number(process.env.DASHBOARD_LOW_STOCK_THRESHOLD || 5);

function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, amount) {
  const d = new Date(date);
  d.setDate(d.getDate() + amount);
  return d;
}

function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function monthKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function compactDate(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  return new Intl.DateTimeFormat('en-RW', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatCurrency(value, currency = DEFAULT_CURRENCY) {
  const n = Number(value || 0);

  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
  }
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function percentChange(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (!prev && !cur) return 0;
  if (!prev) return 100;
  return Number((((cur - prev) / prev) * 100).toFixed(1));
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

function publicUserName(req) {
  const user = req?.authUser || req?.user || null;
  return user?.name || user?.fullName || user?.email || 'Team';
}

function safeStatus(status) {
  return String(status || 'completed').trim().toLowerCase();
}

function isValidOrder(order) {
  const status = safeStatus(modelValue(order, 'status', 'completed'));
  return !INVALID_ORDER_STATUSES.includes(status);
}

function sumOrders(orders) {
  const out = {
    orders: 0,
    revenue: 0,
    paid: 0,
    balanceDue: 0,
    itemQuantity: 0,
  };

  for (const order of orders) {
    if (!isValidOrder(order)) continue;

    out.orders++;
    out.revenue += Number(modelValue(order, 'total', 0) || 0);
    out.paid += Number(modelValue(order, 'amount_paid', 0) || 0);
    out.balanceDue += Number(modelValue(order, 'balance_due', 0) || 0);

    const items = modelValue(order, 'line_items', []) || [];
    for (const item of items) out.itemQuantity += Number(item.quantity || 0);
  }

  return out;
}

function inDateRange(model, start, end) {
  const raw = modelValue(model, 'createdAt', null);
  const date = raw ? new Date(raw) : null;
  if (!date || Number.isNaN(date.getTime())) return false;
  return date >= start && date < end;
}

async function tryCount(query, fallback = 0) {
  try {
    return await query.count();
  } catch {
    return fallback;
  }
}

function revenueSeriesFromOrders(orders, months = 12) {
  const start = startOfMonth(addMonths(new Date(), -(months - 1)));
  const buckets = new Map();

  for (let i = 0; i < months; i++) {
    const d = addMonths(start, i);
    buckets.set(monthKey(d), {
      key: monthKey(d),
      label: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d),
      revenue: 0,
      orders: 0,
    });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const date = modelValue(order, 'createdAt', null);
    if (!date) continue;
    const key = monthKey(date);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    bucket.orders++;
  }

  return Array.from(buckets.values());
}

function dailySeriesFromOrders(orders, days = 7) {
  const start = startOfDay(addDays(new Date(), -(days - 1)));
  const buckets = new Map();

  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    buckets.set(dayKey(d), {
      key: dayKey(d),
      label: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d),
      revenue: 0,
      orders: 0,
    });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const date = modelValue(order, 'createdAt', null);
    if (!date) continue;
    const key = dayKey(date);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    bucket.orders++;
  }

  return Array.from(buckets.values());
}

function paymentMethodSeries(orders) {
  const map = new Map();

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const method = String(modelValue(order, 'payment_method', 'cash') || 'cash').toLowerCase();
    const bucket = map.get(method) || { method, label: method.toUpperCase(), revenue: 0, orders: 0 };
    bucket.orders++;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    map.set(method, bucket);
  }

  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
}

function topProductsFromOrders(orders, limit = 6) {
  const map = new Map();

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const items = modelValue(order, 'line_items', []) || [];

    for (const item of items) {
      const key = String(item.product_id || item.product_name || item.sku || Math.random());
      const bucket = map.get(key) || {
        product_id: item.product_id ? String(item.product_id) : '',
        name: item.product_name || 'Unknown product',
        sku: item.sku || '',
        quantity: 0,
        revenue: 0,
      };

      bucket.quantity += Number(item.quantity || 0);
      bucket.revenue += Number(item.line_total ?? Number(item.quantity || 0) * Number(item.unit_price || 0));
      map.set(key, bucket);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit)
    .map((row) => ({
      ...row,
      displayRevenue: formatCurrency(row.revenue),
    }));
}

function recentOrderRow(order) {
  const id = modelId(order);
  const total = Number(modelValue(order, 'total', 0) || 0);
  const currency = modelValue(order, 'currency', DEFAULT_CURRENCY);
  const status = safeStatus(modelValue(order, 'status', 'completed'));
  const paymentStatus = safeStatus(modelValue(order, 'payment_status', 'paid'));

  return {
    id,
    order_number: modelValue(order, 'order_number', id),
    customer_name: modelValue(order, 'customer_name', '') || 'Walk-in customer',
    table_number: modelValue(order, 'table_number', ''),
    employee_name: modelValue(order, 'employee_name', ''),
    total,
    displayTotal: formatCurrency(total, currency),
    status,
    payment_status: paymentStatus,
    payment_method: modelValue(order, 'payment_method', 'cash'),
    date: modelValue(order, 'createdAt', null),
    displayDate: compactDate(modelValue(order, 'createdAt', null)),
    details_url: `/app-ecommerce-order-details?id=${encodeURIComponent(id)}`,
    receipt_url: `/admin/order-details/${encodeURIComponent(id)}/receipt`,
  };
}

function productRow(product) {
  const id = modelId(product);
  const stock = Number(modelValue(product, 'stock', 0) || 0);
  const price = Number(modelValue(product, 'price', 0) || 0);
  const currency = modelValue(product, 'currency', DEFAULT_CURRENCY);

  return {
    id,
    name: modelValue(product, 'name', 'Untitled product'),
    sku: modelValue(product, 'sku', ''),
    stock,
    status: modelValue(product, 'status', 'draft'),
    price,
    displayPrice: formatCurrency(price, currency),
    edit_url: `/app-ecommerce-product-add?id=${encodeURIComponent(id)}`,
  };
}

export default class DashboardController {

   static properties = ['auth'];

  constructor(auth = null) {
    this.auth = auth;
  }
  async index(req, res) {
    const user = req.authUser || req.user || { name: 'Team' };

    if(user.role === 'staff') {
      return res.redirect('/app-sales-create');
    }
    return res.render('app-ecommerce-dashboard', {
      user,
      dashboardUrl: '/admin/dashboard/summary',
    });
  }

  async summary(req, res) {
    try {
      const now = new Date();
      const todayStart = startOfDay(now);
      const tomorrowStart = addDays(todayStart, 1);
      const yesterdayStart = addDays(todayStart, -1);
      const monthStart = startOfMonth(now);
      const nextMonthStart = addMonths(monthStart, 1);
      const previousMonthStart = addMonths(monthStart, -1);

      // Pull a bounded operational window for JS-side metrics. For a bar/POS this is
      // fast and predictable; move to Mongo aggregation once the data grows large.
      const orderWindowStart = addMonths(monthStart, -11);
      const [ordersWindow, recentOrders, lowStockProducts] = await Promise.all([
        Order.query().where('createdAt', '>=', orderWindowStart).latest('createdAt').take(5000).get(),
        Order.query().latest('createdAt').take(10).get(),
        Product.query().where('stock', '<=', LOW_STOCK_THRESHOLD).latest('updatedAt').take(8).get(),
      ]);

      const [totalProducts, activeProducts, totalCategories, activeCategories, totalUsers, activeUsers, staffUsers] = await Promise.all([
        tryCount(Product.query()),
        tryCount(Product.query().where('status', 'active')),
        tryCount(Category.query()),
        tryCount(Category.query().where('active', true)),
        tryCount(User.query()),
        tryCount(User.query().where('status', 'active')),
        tryCount(User.query().whereIn('role', ['admin', 'staff'])),
      ]);

      const validOrders = ordersWindow.filter(isValidOrder);
      const todayOrders = validOrders.filter((order) => inDateRange(order, todayStart, tomorrowStart));
      const yesterdayOrders = validOrders.filter((order) => inDateRange(order, yesterdayStart, todayStart));
      const monthOrders = validOrders.filter((order) => inDateRange(order, monthStart, nextMonthStart));
      const previousMonthOrders = validOrders.filter((order) => inDateRange(order, previousMonthStart, monthStart));

      const today = sumOrders(todayOrders);
      const yesterday = sumOrders(yesterdayOrders);
      const month = sumOrders(monthOrders);
      const previousMonth = sumOrders(previousMonthOrders);
      const allWindow = sumOrders(validOrders);
      const revenueSeries = revenueSeriesFromOrders(validOrders, 12);
      const dailySeries = dailySeriesFromOrders(validOrders, 7);
      const paymentMethods = paymentMethodSeries(monthOrders);
      const topProducts = topProductsFromOrders(monthOrders, 6);
      const voidedOrders = ordersWindow.filter((order) => safeStatus(modelValue(order, 'status')) === 'voided').length;
      const unpaidOrders = validOrders.filter((order) => Number(modelValue(order, 'balance_due', 0) || 0) > 0).length;

      const bestSeller = topProducts[0] || null;

      return res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        currency: DEFAULT_CURRENCY,
        lowStockThreshold: LOW_STOCK_THRESHOLD,
        user: {
          name: publicUserName(req),
        },
        cards: {
          todayRevenue: {
            value: today.revenue,
            display: formatCurrency(today.revenue),
            change: percentChange(today.revenue, yesterday.revenue),
          },
          todayOrders: {
            value: today.orders,
            display: formatNumber(today.orders),
            change: percentChange(today.orders, yesterday.orders),
          },
          monthRevenue: {
            value: month.revenue,
            display: formatCurrency(month.revenue),
            change: percentChange(month.revenue, previousMonth.revenue),
          },
          monthOrders: {
            value: month.orders,
            display: formatNumber(month.orders),
            change: percentChange(month.orders, previousMonth.orders),
          },
          products: {
            total: totalProducts,
            active: activeProducts,
            display: formatNumber(totalProducts),
          },
          categories: {
            total: totalCategories,
            active: activeCategories,
            display: formatNumber(totalCategories),
          },
          users: {
            total: totalUsers,
            active: activeUsers,
            staff: staffUsers,
            display: formatNumber(totalUsers),
          },
          balanceDue: {
            value: allWindow.balanceDue,
            display: formatCurrency(allWindow.balanceDue),
            unpaidOrders,
          },
          voidedOrders,
        },
        bestSeller,
        charts: {
          revenue: revenueSeries,
          daily: dailySeries,
          paymentMethods,
          orderStatus: [
            { status: 'completed/open', label: 'Valid orders', count: validOrders.length },
            { status: 'voided', label: 'Voided', count: voidedOrders },
            { status: 'unpaid', label: 'With balance', count: unpaidOrders },
          ],
        },
        lists: {
          recentOrders: recentOrders.map(recentOrderRow),
          topProducts,
          lowStockProducts: lowStockProducts.map(productRow),
        },
        links: {
          sell: '/app-sales-create',
          products: '/app-ecommerce-product-list',
          orders: '/app-ecommerce-order-list',
          users: '/app-user-list',
          categories: '/app-ecommerce-category-list',
        },
      });
    } catch (err) {
      console.error('[DashboardController] summary failed:', err);
      return res.status(Number(err?.statusCode || err?.status) || 500).json({
        ok: false,
        message: err?.message || 'Could not load dashboard summary.',
      });
    }
  }
}

export { DashboardController };