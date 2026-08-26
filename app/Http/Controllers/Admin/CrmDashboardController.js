// app/Http/Controllers/Admin/CrmDashboardController.js

import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';
import { User } from '#models/User.js';

const VALID_ORDER_STATUSES = new Set(['completed', 'open']);
const INVALID_ORDER_STATUSES = new Set(['voided', 'cancelled', 'refunded']);
const DEFAULT_CURRENCY = process.env.APP_CURRENCY || process.env.STORE_CURRENCY || 'RWF';
const CRM_WINDOW_MONTHS = Math.max(3, Number(process.env.CRM_WINDOW_MONTHS || 12));
const LOW_STOCK_THRESHOLD = Math.max(0, Number(process.env.CRM_LOW_STOCK_THRESHOLD || process.env.DASHBOARD_LOW_STOCK_THRESHOLD || 5));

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
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(date, amount) {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth() + amount, 1);
}

function dateValue(value, fallback = null) {
  if (!value) return fallback;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

function monthKey(value) {
  const d = dateValue(value, new Date());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(value) {
  const d = dateValue(value, new Date());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hourKey(value) {
  const d = dateValue(value, new Date());
  return String(d.getHours()).padStart(2, '0');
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

function normalizeText(value) {
  return String(value || '').trim();
}

function safeStatus(value) {
  return normalizeText(value).toLowerCase();
}

function isValidOrder(order) {
  const status = safeStatus(modelValue(order, 'status', 'completed')) || 'completed';
  if (INVALID_ORDER_STATUSES.has(status)) return false;
  return VALID_ORDER_STATUSES.has(status) || !status;
}

function orderDate(order) {
  return dateValue(modelValue(order, 'createdAt', null), new Date(0));
}

function inDateRange(order, start, end) {
  const d = orderDate(order);
  return d >= start && d < end;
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
  if (!cur && !prev) return 0;
  if (!prev) return 100;
  return Number((((cur - prev) / prev) * 100).toFixed(1));
}

function compactDate(value) {
  const d = dateValue(value, null);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-RW', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

async function tryGet(query, fallback = [], warnings = null, label = 'query') {
  try {
    const rows = await query.get();
    return Array.isArray(rows) ? rows : fallback;
  } catch (err) {
    warnings?.push?.({ area: label, message: err?.message || String(err) });
    return fallback;
  }
}

async function tryCount(query, fallback = 0, warnings = null, label = 'count') {
  try {
    return await query.count();
  } catch (err) {
    warnings?.push?.({ area: label, message: err?.message || String(err) });
    return fallback;
  }
}

function publicUserName(req) {
  const user = req?.authUser || req?.user || null;
  return user?.name || user?.fullName || user?.email || 'Team';
}

function sumOrders(orders) {
  return orders.reduce((acc, order) => {
    acc.orders += 1;
    acc.revenue += Number(modelValue(order, 'total', 0) || 0);
    acc.paid += Number(modelValue(order, 'amount_paid', 0) || 0);
    acc.balanceDue += Number(modelValue(order, 'balance_due', 0) || 0);
    acc.items += (modelValue(order, 'line_items', []) || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    return acc;
  }, { orders: 0, revenue: 0, paid: 0, balanceDue: 0, items: 0 });
}

function customerKey(order) {
  const phone = normalizeText(modelValue(order, 'customer_phone', ''));
  if (phone) return `phone:${phone.replace(/\s+/g, '')}`;

  const name = normalizeText(modelValue(order, 'customer_name', ''));
  if (name) return `name:${name.toLowerCase()}`;

  return '';
}

function customerName(order) {
  return normalizeText(modelValue(order, 'customer_name', '')) || 'Walk-in customer';
}

function customerPhone(order) {
  return normalizeText(modelValue(order, 'customer_phone', ''));
}

function customerBuckets(orders) {
  const map = new Map();

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const key = customerKey(order);
    if (!key) continue;

    const d = orderDate(order);
    const bucket = map.get(key) || {
      key,
      name: customerName(order),
      phone: customerPhone(order),
      orders: 0,
      revenue: 0,
      paid: 0,
      balanceDue: 0,
      firstSeen: d,
      lastSeen: d,
      lastOrderId: modelId(order),
      lastOrderNumber: modelValue(order, 'order_number', ''),
    };

    bucket.name = bucket.name === 'Walk-in customer' ? customerName(order) : bucket.name;
    bucket.phone = bucket.phone || customerPhone(order);
    bucket.orders += 1;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    bucket.paid += Number(modelValue(order, 'amount_paid', 0) || 0);
    bucket.balanceDue += Number(modelValue(order, 'balance_due', 0) || 0);

    if (d < bucket.firstSeen) bucket.firstSeen = d;
    if (d >= bucket.lastSeen) {
      bucket.lastSeen = d;
      bucket.lastOrderId = modelId(order);
      bucket.lastOrderNumber = modelValue(order, 'order_number', bucket.lastOrderNumber);
    }

    map.set(key, bucket);
  }

  return Array.from(map.values());
}

function customerRow(bucket) {
  return {
    key: bucket.key,
    name: bucket.name || 'Customer',
    phone: bucket.phone || '',
    orders: bucket.orders,
    revenue: bucket.revenue,
    paid: bucket.paid,
    balanceDue: bucket.balanceDue,
    displayRevenue: formatCurrency(bucket.revenue),
    displayBalanceDue: formatCurrency(bucket.balanceDue),
    firstSeen: bucket.firstSeen?.toISOString?.() || null,
    lastSeen: bucket.lastSeen?.toISOString?.() || null,
    displayLastSeen: compactDate(bucket.lastSeen),
    lastOrderNumber: bucket.lastOrderNumber || '',
    details_url: bucket.lastOrderId ? `/app-ecommerce-order-details?id=${encodeURIComponent(bucket.lastOrderId)}` : '/app-ecommerce-order-list',
  };
}

function staffBuckets(orders, users = []) {
  const map = new Map();

  for (const user of users) {
    const role = safeStatus(modelValue(user, 'role', 'customer'));
    if (role !== 'admin' && role !== 'staff') continue;
    const id = modelId(user);
    const name = modelValue(user, 'name', '') || modelValue(user, 'fullName', '') || modelValue(user, 'email', 'Team member');
    if (!id) continue;
    map.set(id, {
      id,
      name,
      role,
      orders: 0,
      revenue: 0,
      items: 0,
      lastSaleAt: null,
    });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const id = normalizeText(modelValue(order, 'employee_id', '')) || normalizeText(modelValue(order, 'employee_name', '')) || 'unknown';
    const name = normalizeText(modelValue(order, 'employee_name', '')) || (id === 'unknown' ? 'Unassigned' : id);
    const bucket = map.get(id) || { id, name, role: 'staff', orders: 0, revenue: 0, items: 0, lastSaleAt: null };
    const d = orderDate(order);
    bucket.name = bucket.name || name;
    bucket.orders += 1;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    bucket.items += (modelValue(order, 'line_items', []) || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    if (!bucket.lastSaleAt || d > bucket.lastSaleAt) bucket.lastSaleAt = d;
    map.set(id, bucket);
  }

  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((row) => ({
      ...row,
      displayRevenue: formatCurrency(row.revenue),
      displayLastSaleAt: row.lastSaleAt ? compactDate(row.lastSaleAt) : 'No sales yet',
    }));
}

function monthSeriesFromOrders(orders, months = CRM_WINDOW_MONTHS) {
  const start = addMonths(startOfMonth(new Date()), -(months - 1));
  const map = new Map();

  for (let i = 0; i < months; i++) {
    const d = addMonths(start, i);
    map.set(monthKey(d), {
      key: monthKey(d),
      label: new Intl.DateTimeFormat('en-RW', { month: 'short' }).format(d),
      revenue: 0,
      orders: 0,
      customers: new Set(),
    });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const key = monthKey(orderDate(order));
    const bucket = map.get(key);
    if (!bucket) continue;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
    bucket.orders += 1;
    const cKey = customerKey(order);
    if (cKey) bucket.customers.add(cKey);
  }

  return Array.from(map.values()).map((row) => ({
    key: row.key,
    label: row.label,
    revenue: row.revenue,
    orders: row.orders,
    customers: row.customers.size,
    displayRevenue: formatCurrency(row.revenue),
  }));
}

function daySeriesFromOrders(orders, days = 7) {
  const start = addDays(startOfDay(new Date()), -(days - 1));
  const map = new Map();

  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    map.set(dayKey(d), {
      key: dayKey(d),
      label: new Intl.DateTimeFormat('en-RW', { weekday: 'short' }).format(d),
      orders: 0,
      revenue: 0,
    });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const key = dayKey(orderDate(order));
    const bucket = map.get(key);
    if (!bucket) continue;
    bucket.orders += 1;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
  }

  return Array.from(map.values()).map((row) => ({
    ...row,
    displayRevenue: formatCurrency(row.revenue),
  }));
}

function hourlySeriesFromOrders(orders) {
  const map = new Map();
  for (let h = 0; h < 24; h++) {
    const key = String(h).padStart(2, '0');
    map.set(key, { hour: key, label: `${key}:00`, orders: 0, revenue: 0 });
  }

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const bucket = map.get(hourKey(orderDate(order)));
    if (!bucket) continue;
    bucket.orders += 1;
    bucket.revenue += Number(modelValue(order, 'total', 0) || 0);
  }

  return Array.from(map.values());
}

function paymentMethodSeries(orders) {
  const map = new Map();

  for (const order of orders) {
    if (!isValidOrder(order)) continue;
    const method = safeStatus(modelValue(order, 'payment_method', 'cash')) || 'cash';
    const row = map.get(method) || { method, label: method.toUpperCase(), count: 0, revenue: 0 };
    row.count += 1;
    row.revenue += Number(modelValue(order, 'total', 0) || 0);
    map.set(method, row);
  }

  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((row) => ({ ...row, displayRevenue: formatCurrency(row.revenue) }));
}

function customerSegmentSeries(customers, orders) {
  const walkInOrders = orders.filter((order) => isValidOrder(order) && !customerKey(order)).length;
  const repeatCustomers = customers.filter((row) => row.orders >= 2).length;
  const owingCustomers = customers.filter((row) => row.balanceDue > 0).length;
  const oneTimeCustomers = customers.filter((row) => row.orders === 1).length;

  return [
    { key: 'repeat', label: 'Repeat', count: repeatCustomers },
    { key: 'one_time', label: 'One-time', count: oneTimeCustomers },
    { key: 'owing', label: 'Balance due', count: owingCustomers },
    { key: 'walk_in', label: 'Walk-in orders', count: walkInOrders },
  ];
}

function recentOrderRow(order) {
  const id = modelId(order);
  return {
    id,
    order_number: modelValue(order, 'order_number', id),
    customer_name: customerName(order),
    customer_phone: customerPhone(order),
    employee_name: modelValue(order, 'employee_name', '') || 'Unassigned',
    table_number: modelValue(order, 'table_number', ''),
    total: Number(modelValue(order, 'total', 0) || 0),
    displayTotal: formatCurrency(modelValue(order, 'total', 0), modelValue(order, 'currency', DEFAULT_CURRENCY)),
    payment_method: modelValue(order, 'payment_method', 'cash'),
    payment_status: modelValue(order, 'payment_status', 'paid'),
    status: modelValue(order, 'status', 'completed'),
    displayDate: compactDate(modelValue(order, 'createdAt', null)),
    details_url: `/app-ecommerce-order-details?id=${encodeURIComponent(id)}`,
    receipt_url: `/admin/order-details/${encodeURIComponent(id)}/receipt`,
  };
}

function unpaidOrderRow(order) {
  const row = recentOrderRow(order);
  const balanceDue = Number(modelValue(order, 'balance_due', 0) || 0);
  return {
    ...row,
    balanceDue,
    displayBalanceDue: formatCurrency(balanceDue, modelValue(order, 'currency', DEFAULT_CURRENCY)),
  };
}

function userStats(users) {
  const total = users.length;
  const active = users.filter((u) => safeStatus(modelValue(u, 'status')) === 'active').length;
  const staff = users.filter((u) => ['admin', 'staff'].includes(safeStatus(modelValue(u, 'role')))).length;
  const pending = users.filter((u) => safeStatus(modelValue(u, 'status')) === 'pending').length;
  const unverified = users.filter((u) => !modelValue(u, 'email_verified_at', null)).length;
  return { total, active, staff, pending, unverified };
}

function productStats(products) {
  const active = products.filter((p) => safeStatus(modelValue(p, 'status')) === 'active').length;
  const lowStock = products.filter((p) => Number(modelValue(p, 'stock', 0) || 0) <= LOW_STOCK_THRESHOLD).length;
  const outOfStock = products.filter((p) => Number(modelValue(p, 'stock', 0) || 0) <= 0).length;
  return { total: products.length, active, lowStock, outOfStock };
}

export default class CrmDashboardController {
  async index(req, res) {
    const user = req.authUser || req.user || { name: 'Team' };
    return res.render('dashboards-crm', {
      user,
      crmUrl: '/admin/crm/summary',
    });
  }

  async summary(req, res) {
    const warnings = [];

    try {
      const now = new Date();
      const todayStart = startOfDay(now);
      const tomorrowStart = addDays(todayStart, 1);
      const yesterdayStart = addDays(todayStart, -1);
      const monthStart = startOfMonth(now);
      const nextMonthStart = addMonths(monthStart, 1);
      const previousMonthStart = addMonths(monthStart, -1);
      const windowStart = addMonths(monthStart, -(CRM_WINDOW_MONTHS - 1));

      const [ordersWindow, recentOrders, users, products, totalCategories, activeCategories] = await Promise.all([
        tryGet(Order.query().where('createdAt', '>=', windowStart).latest('createdAt').take(8000), [], warnings, 'ordersWindow'),
        tryGet(Order.query().latest('createdAt').take(12), [], warnings, 'recentOrders'),
        tryGet(User.query().latest('createdAt').take(5000), [], warnings, 'users'),
        tryGet(Product.query().latest('updatedAt').take(5000), [], warnings, 'products'),
        tryCount(Category.query(), 0, warnings, 'totalCategories'),
        tryCount(Category.query().where('active', true), 0, warnings, 'activeCategories'),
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
      const customers = customerBuckets(validOrders);
      const monthCustomers = customerBuckets(monthOrders);
      const previousMonthCustomers = customerBuckets(previousMonthOrders);
      const repeatCustomers = customers.filter((row) => row.orders >= 2);
      const owingCustomers = customers.filter((row) => row.balanceDue > 0);
      const newCustomersThisMonth = customers.filter((row) => row.firstSeen >= monthStart && row.firstSeen < nextMonthStart);
      const repeatRate = customers.length ? Number(((repeatCustomers.length / customers.length) * 100).toFixed(1)) : 0;
      const avgOrderValue = month.orders ? month.revenue / month.orders : 0;
      const userSummary = userStats(users);
      const productSummary = productStats(products);
      const staff = staffBuckets(monthOrders, users);
      const topCustomers = customers
        .slice()
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8)
        .map(customerRow);
      const recentCustomers = customers
        .slice()
        .sort((a, b) => b.lastSeen - a.lastSeen)
        .slice(0, 8)
        .map(customerRow);
      const unpaidOrders = validOrders
        .filter((order) => Number(modelValue(order, 'balance_due', 0) || 0) > 0)
        .sort((a, b) => orderDate(b) - orderDate(a))
        .slice(0, 8)
        .map(unpaidOrderRow);

      return res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        currency: DEFAULT_CURRENCY,
        user: { name: publicUserName(req) },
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
          customers: {
            total: customers.length,
            display: formatNumber(customers.length),
            month: monthCustomers.length,
            change: percentChange(monthCustomers.length, previousMonthCustomers.length),
          },
          repeatRate: {
            value: repeatRate,
            display: `${repeatRate}%`,
            repeatCustomers: repeatCustomers.length,
          },
          avgOrderValue: {
            value: avgOrderValue,
            display: formatCurrency(avgOrderValue),
            change: percentChange(month.orders ? month.revenue / month.orders : 0, previousMonth.orders ? previousMonth.revenue / previousMonth.orders : 0),
          },
          balanceDue: {
            value: allWindow.balanceDue,
            display: formatCurrency(allWindow.balanceDue),
            customers: owingCustomers.length,
          },
          users: {
            ...userSummary,
            display: formatNumber(userSummary.total),
          },
          products: {
            ...productSummary,
            display: formatNumber(productSummary.total),
          },
          categories: {
            total: totalCategories,
            active: activeCategories,
            display: formatNumber(totalCategories),
          },
          monthRevenue: {
            value: month.revenue,
            display: formatCurrency(month.revenue),
            orders: month.orders,
            change: percentChange(month.revenue, previousMonth.revenue),
          },
          newCustomers: {
            value: newCustomersThisMonth.length,
            display: formatNumber(newCustomersThisMonth.length),
          },
        },
        charts: {
          revenue: monthSeriesFromOrders(validOrders, CRM_WINDOW_MONTHS),
          daily: daySeriesFromOrders(validOrders, 7),
          hourly: hourlySeriesFromOrders(todayOrders),
          payments: paymentMethodSeries(monthOrders),
          segments: customerSegmentSeries(customers, validOrders),
        },
        lists: {
          topCustomers,
          recentCustomers,
          staffPerformance: staff.slice(0, 8),
          recentOrders: recentOrders.map(recentOrderRow),
          unpaidOrders,
        },
        links: {
          sell: '/app-sales-create',
          orders: '/app-ecommerce-order-list',
          users: '/app-user-list',
          products: '/app-ecommerce-product-list',
          categories: '/app-ecommerce-category-list',
        },
        warnings,
      });
    } catch (err) {
      console.error('[CrmDashboardController] summary failed:', err);
      return res.status(Number(err?.statusCode || err?.status) || 500).json({
        ok: false,
        message: err?.message || 'Could not load CRM dashboard summary.',
        warnings,
      });
    }
  }
}

export { CrmDashboardController };