// app/Http/Controllers/Admin/AnalyticsDashboardController.js

import { Order } from '#models/Order.js';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';
import { User } from '#models/User.js';

const DEFAULT_CURRENCY = process.env.APP_CURRENCY || process.env.DEFAULT_CURRENCY || 'RWF';
const LOW_STOCK_THRESHOLD = Number(process.env.ANALYTICS_LOW_STOCK_THRESHOLD || 10);
const MAX_ANALYTICS_ORDERS = Number(process.env.ANALYTICS_MAX_ORDERS || 10000);
const VALID_ORDER_EXCLUDED_STATUSES = new Set(['voided', 'cancelled', 'canceled', 'refunded', 'draft']);

function clean(value) {
  return String(value ?? '').trim();
}

function intValue(value, fallback = 0) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function numberValue(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function queryValue(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];

  if (typeof req?.input === 'function') {
    const value = req.input(key, undefined);
    if (value !== undefined) return value;
  }

  try {
    const rawUrl = req?.url || req?.originalUrl || '';
    if (rawUrl && rawUrl.includes('?')) {
      const parsed = new URL(rawUrl, 'http://rawnode.local');
      if (parsed.searchParams.has(key)) return parsed.searchParams.get(key);
    }
  } catch {
    // ignore
  }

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

function addMonths(date, amount) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + amount);
  return d;
}

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function monthKey(date) {
  return date.toISOString().slice(0, 7);
}

function hourKey(date) {
  return String(date.getHours()).padStart(2, '0') + ':00';
}

function shortDateLabel(key) {
  const d = new Date(`${key}T00:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function money(value, currency = DEFAULT_CURRENCY) {
  const n = numberValue(value, 0);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: clean(currency || DEFAULT_CURRENCY).toUpperCase(),
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(n);
  } catch {
    return `${clean(currency || DEFAULT_CURRENCY)} ${Math.round(n).toLocaleString('en-US')}`;
  }
}

function percent(value) {
  const n = numberValue(value, 0);
  return `${n.toFixed(n >= 10 ? 0 : 1)}%`;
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

function orderStatus(order) {
  return clean(modelValue(order, 'status', 'completed')).toLowerCase() || 'completed';
}

function isOperationalOrder(order) {
  return !VALID_ORDER_EXCLUDED_STATUSES.has(orderStatus(order));
}

function orderDate(order) {
  return toDate(modelValue(order, 'createdAt', modelValue(order, 'client_created_at', null)), new Date(0));
}

function orderTotal(order) {
  return numberValue(modelValue(order, 'total', modelValue(order, 'grand_total', 0)), 0);
}

function orderBalance(order) {
  return Math.max(0, numberValue(modelValue(order, 'balance_due', 0), 0));
}

function orderPaid(order) {
  const amountPaid = numberValue(modelValue(order, 'amount_paid', 0), 0);
  if (amountPaid > 0) return amountPaid;
  return orderBalance(order) <= 0 ? orderTotal(order) : Math.max(0, orderTotal(order) - orderBalance(order));
}

function orderLineItems(order) {
  const lineItems = modelValue(order, 'line_items', modelValue(order, 'items', []));
  return Array.isArray(lineItems) ? lineItems : [];
}

function itemValue(item, key, fallback = undefined) {
  if (!item) return fallback;
  return item[key] === undefined ? fallback : item[key];
}

function itemProductId(item) {
  const id = itemValue(item, 'product_id', itemValue(item, 'productId', itemValue(item, '_id', null)));
  return id == null ? '' : String(id);
}

function itemQuantity(item) {
  return Math.max(0, numberValue(itemValue(item, 'quantity', itemValue(item, 'qty', 0)), 0));
}

function itemLineTotal(item) {
  const total = numberValue(itemValue(item, 'line_total', itemValue(item, 'total', NaN)), NaN);
  if (Number.isFinite(total)) return total;
  return itemQuantity(item) * numberValue(itemValue(item, 'unit_price', itemValue(item, 'price', 0)), 0);
}

function productName(product) {
  return clean(modelValue(product, 'name', 'Untitled Product')) || 'Untitled Product';
}

function categoryName(category) {
  return clean(modelValue(category, 'name', 'Uncategorized')) || 'Uncategorized';
}

function employeeName(order) {
  return clean(modelValue(order, 'employee_name', modelValue(order, 'cashier_name', 'Unassigned'))) || 'Unassigned';
}

function customerKey(order) {
  const phone = clean(modelValue(order, 'customer_phone', ''));
  if (phone) return `phone:${phone}`;
  const name = clean(modelValue(order, 'customer_name', ''));
  if (name) return `name:${name.toLowerCase()}`;
  return '';
}

function buildMapById(models) {
  const map = new Map();
  for (const model of models || []) {
    const id = modelId(model);
    if (id) map.set(id, model);
  }
  return map;
}

function sortedValues(map, limit = 10) {
  return [...map.values()].sort((a, b) => (b.revenue || 0) - (a.revenue || 0)).slice(0, limit);
}

function trend(current, previous) {
  if (!previous && !current) return { value: 0, display: '0%', direction: 'flat' };
  if (!previous) return { value: 100, display: '+100%', direction: 'up' };
  const value = ((current - previous) / Math.abs(previous)) * 100;
  return {
    value,
    display: `${value >= 0 ? '+' : ''}${value.toFixed(Math.abs(value) >= 10 ? 0 : 1)}%`,
    direction: value > 0 ? 'up' : value < 0 ? 'down' : 'flat',
  };
}

function makeCard(value, display, previous = null, meta = {}) {
  return {
    value,
    display,
    previous,
    trend: previous === null ? null : trend(numberValue(value), numberValue(previous)),
    ...meta,
  };
}

function productRow(product) {
  const stock = numberValue(modelValue(product, 'stock', 0), 0);
  const price = numberValue(modelValue(product, 'price', 0), 0);
  const currency = clean(modelValue(product, 'currency', DEFAULT_CURRENCY)) || DEFAULT_CURRENCY;
  return {
    id: modelId(product),
    name: productName(product),
    sku: modelValue(product, 'sku', ''),
    status: modelValue(product, 'status', 'draft'),
    stock,
    price,
    priceDisplay: money(price, currency),
    inventoryValue: stock * price,
    inventoryValueDisplay: money(stock * price, currency),
  };
}

function recentOrderRow(order) {
  const currency = clean(modelValue(order, 'currency', DEFAULT_CURRENCY)) || DEFAULT_CURRENCY;
  const d = orderDate(order);
  return {
    id: modelId(order),
    order_number: modelValue(order, 'order_number', modelId(order)),
    customer: modelValue(order, 'customer_name', '') || 'Walk-in',
    employee: employeeName(order),
    total: orderTotal(order),
    totalDisplay: money(orderTotal(order), currency),
    status: orderStatus(order),
    payment_status: modelValue(order, 'payment_status', 'paid'),
    payment_method: modelValue(order, 'payment_method', 'cash'),
    createdAt: d.toISOString(),
    createdLabel: d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    details_url: `/app-ecommerce-order-details?id=${encodeURIComponent(modelId(order))}`,
  };
}

export default class AnalyticsDashboardController {
  async index(req, res) {
    return res.render('dashboards-analytics', {
      analyticsUrl: '/admin/analytics/summary',
    });
  }

  async summary(req, res) {
    const warnings = [];

    try {
      const now = new Date();
      const days = clamp(intValue(queryValue(req, 'days', 30), 30), 7, 365);
      const periodStart = startOfDay(addDays(now, -(days - 1)));
      const previousPeriodStart = startOfDay(addDays(periodStart, -days));
      const todayStart = startOfDay(now);
      const yesterdayStart = startOfDay(addDays(now, -1));
      const tomorrowStart = startOfDay(addDays(now, 1));
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const currency = clean(queryValue(req, 'currency', DEFAULT_CURRENCY)) || DEFAULT_CURRENCY;

      const [ordersWindow, recentOrdersRaw, products, categories, users] = await Promise.all([
        tryGet(
          Order.query().where('createdAt', '>=', previousPeriodStart).latest('createdAt').take(MAX_ANALYTICS_ORDERS),
          [],
          warnings,
          'ordersWindow'
        ),
        tryGet(Order.query().latest('createdAt').take(12), [], warnings, 'recentOrders'),
        tryGet(Product.query().take(5000), [], warnings, 'products'),
        tryGet(Category.query().take(1000), [], warnings, 'categories'),
        tryGet(User.query().take(2000), [], warnings, 'users'),
      ]);

      const operationalOrders = ordersWindow.filter(isOperationalOrder);
      const currentOrders = operationalOrders.filter((order) => orderDate(order) >= periodStart);
      const previousOrders = operationalOrders.filter((order) => orderDate(order) >= previousPeriodStart && orderDate(order) < periodStart);
      const todayOrders = operationalOrders.filter((order) => orderDate(order) >= todayStart && orderDate(order) < tomorrowStart);
      const yesterdayOrders = operationalOrders.filter((order) => orderDate(order) >= yesterdayStart && orderDate(order) < todayStart);
      const monthOrders = operationalOrders.filter((order) => orderDate(order) >= monthStart);

      const productMap = buildMapById(products);
      const categoryMap = buildMapById(categories);

      const revenue = currentOrders.reduce((sum, order) => sum + orderPaid(order), 0);
      const previousRevenue = previousOrders.reduce((sum, order) => sum + orderPaid(order), 0);
      const todayRevenue = todayOrders.reduce((sum, order) => sum + orderPaid(order), 0);
      const yesterdayRevenue = yesterdayOrders.reduce((sum, order) => sum + orderPaid(order), 0);
      const monthRevenue = monthOrders.reduce((sum, order) => sum + orderPaid(order), 0);
      const outstandingBalance = currentOrders.reduce((sum, order) => sum + orderBalance(order), 0);
      const unitsSold = currentOrders.reduce((sum, order) => sum + orderLineItems(order).reduce((s, item) => s + itemQuantity(item), 0), 0);
      const previousUnitsSold = previousOrders.reduce((sum, order) => sum + orderLineItems(order).reduce((s, item) => s + itemQuantity(item), 0), 0);
      const averageOrderValue = currentOrders.length ? revenue / currentOrders.length : 0;
      const previousAverageOrderValue = previousOrders.length ? previousRevenue / previousOrders.length : 0;

      const knownCustomers = new Set(currentOrders.map(customerKey).filter(Boolean));
      const previousKnownCustomers = new Set(previousOrders.map(customerKey).filter(Boolean));
      const customerOrderCounts = new Map();
      for (const order of currentOrders) {
        const key = customerKey(order);
        if (!key) continue;
        customerOrderCounts.set(key, (customerOrderCounts.get(key) || 0) + 1);
      }
      const repeatCustomers = [...customerOrderCounts.values()].filter((count) => count > 1).length;
      const repeatRate = knownCustomers.size ? (repeatCustomers / knownCustomers.size) * 100 : 0;

      const activeProducts = products.filter((product) => clean(modelValue(product, 'status', '')).toLowerCase() === 'active');
      const lowStockProducts = products.filter((product) => numberValue(modelValue(product, 'stock', 0), 0) <= LOW_STOCK_THRESHOLD);
      const inventoryValue = products.reduce((sum, product) => {
        return sum + numberValue(modelValue(product, 'stock', 0), 0) * numberValue(modelValue(product, 'price', 0), 0);
      }, 0);

      const dailyMap = new Map();
      for (let i = 0; i < days; i++) {
        const d = addDays(periodStart, i);
        const key = dayKey(d);
        dailyMap.set(key, { key, label: shortDateLabel(key), revenue: 0, orders: 0, units: 0, averageOrderValue: 0 });
      }

      const hourlyMap = new Map();
      for (let i = 0; i < 24; i++) {
        const key = String(i).padStart(2, '0') + ':00';
        hourlyMap.set(key, { key, label: key, revenue: 0, orders: 0, units: 0 });
      }

      const monthMap = new Map();
      const firstMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      for (let i = 11; i >= 0; i--) {
        const d = addMonths(firstMonth, -i);
        const key = monthKey(d);
        monthMap.set(key, {
          key,
          label: d.toLocaleDateString('en-US', { month: 'short' }),
          revenue: 0,
          orders: 0,
          units: 0,
        });
      }

      const productStats = new Map();
      const categoryStats = new Map();
      const paymentStats = new Map();
      const employeeStats = new Map();
      const statusStats = new Map();

      for (const order of currentOrders) {
        const d = orderDate(order);
        const total = orderPaid(order);
        const orderUnits = orderLineItems(order).reduce((s, item) => s + itemQuantity(item), 0);
        const day = dailyMap.get(dayKey(d));
        if (day) {
          day.revenue += total;
          day.orders += 1;
          day.units += orderUnits;
        }

        const hour = hourlyMap.get(hourKey(d));
        if (hour) {
          hour.revenue += total;
          hour.orders += 1;
          hour.units += orderUnits;
        }

        const payment = clean(modelValue(order, 'payment_method', 'cash')).toLowerCase() || 'cash';
        const paymentRow = paymentStats.get(payment) || { key: payment, label: payment.toUpperCase(), revenue: 0, orders: 0 };
        paymentRow.revenue += total;
        paymentRow.orders += 1;
        paymentStats.set(payment, paymentRow);

        const employee = employeeName(order);
        const employeeRow = employeeStats.get(employee) || { key: employee, name: employee, revenue: 0, orders: 0, units: 0 };
        employeeRow.revenue += total;
        employeeRow.orders += 1;
        employeeRow.units += orderUnits;
        employeeStats.set(employee, employeeRow);

        const status = orderStatus(order);
        const statusRow = statusStats.get(status) || { key: status, label: status, revenue: 0, orders: 0 };
        statusRow.revenue += total;
        statusRow.orders += 1;
        statusStats.set(status, statusRow);

        for (const item of orderLineItems(order)) {
          const productId = itemProductId(item);
          const product = productMap.get(productId);
          const productLabel = clean(itemValue(item, 'product_name', itemValue(item, 'name', ''))) || (product ? productName(product) : 'Unknown Product');
          const qty = itemQuantity(item);
          const lineRevenue = itemLineTotal(item);

          const productRowStats = productStats.get(productId || productLabel) || {
            id: productId,
            name: productLabel,
            sku: product ? modelValue(product, 'sku', '') : itemValue(item, 'sku', ''),
            revenue: 0,
            units: 0,
            orders: 0,
          };
          productRowStats.revenue += lineRevenue;
          productRowStats.units += qty;
          productRowStats.orders += 1;
          productStats.set(productId || productLabel, productRowStats);

          let categoryId = clean(itemValue(item, 'category_id', ''));
          if (!categoryId && product) categoryId = clean(modelValue(product, 'category_id', ''));
          const category = categoryId ? categoryMap.get(categoryId) : null;
          const categoryLabel = category ? categoryName(category) : clean(itemValue(item, 'category', 'Uncategorized')) || 'Uncategorized';

          const categoryRow = categoryStats.get(categoryId || categoryLabel) || {
            id: categoryId,
            name: categoryLabel,
            revenue: 0,
            units: 0,
            orders: 0,
          };
          categoryRow.revenue += lineRevenue;
          categoryRow.units += qty;
          categoryRow.orders += 1;
          categoryStats.set(categoryId || categoryLabel, categoryRow);
        }
      }

      for (const order of operationalOrders) {
        const d = orderDate(order);
        const row = monthMap.get(monthKey(d));
        if (!row) continue;
        row.revenue += orderPaid(order);
        row.orders += 1;
        row.units += orderLineItems(order).reduce((s, item) => s + itemQuantity(item), 0);
      }

      for (const row of dailyMap.values()) {
        row.averageOrderValue = row.orders ? row.revenue / row.orders : 0;
      }

      const daysWithRevenue = [...dailyMap.values()].filter((row) => row.revenue > 0);
      const peakDay = daysWithRevenue.sort((a, b) => b.revenue - a.revenue)[0] || null;
      const peakHour = [...hourlyMap.values()].sort((a, b) => b.revenue - a.revenue)[0] || null;
      const topProduct = sortedValues(productStats, 1)[0] || null;
      const topCategory = sortedValues(categoryStats, 1)[0] || null;
      const topEmployee = sortedValues(employeeStats, 1)[0] || null;

      const [totalUsers, activeUsers] = await Promise.all([
        tryCount(User.query(), users.length, warnings, 'totalUsers'),
        tryCount(User.query().where('status', 'active'), users.filter((user) => modelValue(user, 'status', '') === 'active').length, warnings, 'activeUsers'),
      ]);

      return res.json({
        ok: true,
        generatedAt: now.toISOString(),
        period: {
          days,
          start: periodStart.toISOString(),
          end: endOfDay(now).toISOString(),
        },
        currency,
        cards: {
          totalRevenue: makeCard(revenue, money(revenue, currency), previousRevenue, { label: 'Revenue' }),
          totalOrders: makeCard(currentOrders.length, currentOrders.length.toLocaleString('en-US'), previousOrders.length, { label: 'Orders' }),
          averageOrderValue: makeCard(averageOrderValue, money(averageOrderValue, currency), previousAverageOrderValue, { label: 'Avg. Order Value' }),
          unitsSold: makeCard(unitsSold, unitsSold.toLocaleString('en-US'), previousUnitsSold, { label: 'Units Sold' }),
          todayRevenue: makeCard(todayRevenue, money(todayRevenue, currency), yesterdayRevenue, { label: 'Today Revenue' }),
          todayOrders: makeCard(todayOrders.length, todayOrders.length.toLocaleString('en-US'), yesterdayOrders.length, { label: 'Today Orders' }),
          monthRevenue: makeCard(monthRevenue, money(monthRevenue, currency), null, { label: 'Month Revenue' }),
          outstandingBalance: makeCard(outstandingBalance, money(outstandingBalance, currency), null, { label: 'Balance Due' }),
          repeatCustomerRate: makeCard(repeatRate, percent(repeatRate), null, { label: 'Repeat Customer Rate' }),
          activeProducts: makeCard(activeProducts.length, activeProducts.length.toLocaleString('en-US'), null, { label: 'Active Products' }),
          lowStockProducts: makeCard(lowStockProducts.length, lowStockProducts.length.toLocaleString('en-US'), null, { label: 'Low Stock Products' }),
          inventoryValue: makeCard(inventoryValue, money(inventoryValue, currency), null, { label: 'Inventory Value' }),
          totalUsers: makeCard(totalUsers, totalUsers.toLocaleString('en-US'), null, { label: 'Users' }),
          activeUsers: makeCard(activeUsers, activeUsers.toLocaleString('en-US'), null, { label: 'Active Users' }),
        },
        highlights: {
          peakDay,
          peakHour,
          topProduct: topProduct ? { ...topProduct, revenueDisplay: money(topProduct.revenue, currency) } : null,
          topCategory: topCategory ? { ...topCategory, revenueDisplay: money(topCategory.revenue, currency) } : null,
          topEmployee: topEmployee ? { ...topEmployee, revenueDisplay: money(topEmployee.revenue, currency) } : null,
          knownCustomers: knownCustomers.size,
          previousKnownCustomers: previousKnownCustomers.size,
        },
        charts: {
          daily: [...dailyMap.values()].map((row) => ({
            ...row,
            revenueDisplay: money(row.revenue, currency),
            averageOrderValueDisplay: money(row.averageOrderValue, currency),
          })),
          monthly: [...monthMap.values()].map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          hourly: [...hourlyMap.values()].map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          paymentMethods: sortedValues(paymentStats, 10).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          orderStatus: sortedValues(statusStats, 10).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          categorySales: sortedValues(categoryStats, 12).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
        },
        lists: {
          topProducts: sortedValues(productStats, 10).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          topCategories: sortedValues(categoryStats, 10).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          employeePerformance: sortedValues(employeeStats, 10).map((row) => ({ ...row, revenueDisplay: money(row.revenue, currency) })),
          lowStockProducts: lowStockProducts
            .sort((a, b) => numberValue(modelValue(a, 'stock', 0), 0) - numberValue(modelValue(b, 'stock', 0), 0))
            .slice(0, 10)
            .map(productRow),
          recentOrders: recentOrdersRaw.filter(isOperationalOrder).map(recentOrderRow),
        },
        totals: {
          ordersInWindow: ordersWindow.length,
          operationalOrders: operationalOrders.length,
          products: products.length,
          categories: categories.length,
          users: users.length,
        },
        links: {
          sell: '/app-sales-create',
          orders: '/app-ecommerce-order-list',
          products: '/app-ecommerce-product-list',
          categories: '/app-ecommerce-category-list',
        },
        warnings,
      });
    } catch (err) {
      console.error('[AnalyticsDashboardController] summary failed:', err);
      return res.status(Number(err?.statusCode || err?.status || 500)).json({
        ok: false,
        message: err?.message || 'Could not load analytics dashboard data.',
        warnings,
      });
    }
  }
}

export { AnalyticsDashboardController };