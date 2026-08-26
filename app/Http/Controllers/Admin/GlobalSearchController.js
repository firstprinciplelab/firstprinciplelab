// app/Http/Controllers/Admin/GlobalSearchController.js

const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 12;

function clean(value) {
  return String(value ?? '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

function queryValue(req, key, fallback = '') {
  if (req?.query && req.query[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const value = req.input(key, undefined);
    if (value !== undefined) return value;
  }

  try {
    const raw = req?.url || req?.originalUrl || '';
    const parsed = new URL(raw, 'http://rawnode.local');
    if (parsed.searchParams.has(key)) return parsed.searchParams.get(key);
  } catch {}

  return fallback;
}

function header(req, name, fallback = '') {
  const lowerName = lower(name);
  return req?.header?.(lowerName) || req?.header?.(name) || req?.headers?.[lowerName] || fallback;
}

function wantsJson(req) {
  const accept = lower(header(req, 'accept'));
  const requestedWith = lower(header(req, 'x-requested-with'));
  return accept.includes('application/json') || requestedWith.includes('xmlhttprequest');
}

function number(value, fallback = 0) {
  const n = Number(value);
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

function idOf(model) {
  const id = modelValue(model, '_id', modelValue(model, 'id', null));
  if (id == null) return '';

  try {
    if (typeof id.toHexString === 'function') return id.toHexString();
  } catch {}

  try {
    return String(id);
  } catch {
    return '';
  }
}

function userRole(user) {
  return lower(user?.get?.('role') ?? user?.role ?? user?.profile?.role ?? '');
}

function currentUser(req) {
  return req?.user || req?.authUser || req?.session?.user || req?.auth?.user || null;
}

function isAdmin(user) {
  return ['admin', 'super-admin', 'owner', 'manager'].includes(userRole(user));
}

function isStaff(user) {
  return ['staff', 'employee', 'cashier', 'server', 'bartender', 'admin', 'super-admin', 'owner', 'manager'].includes(userRole(user));
}

function imageUrlFromProduct(product) {
  const images = modelValue(product, 'images', []);
  if (!Array.isArray(images) || images.length === 0) return '';
  const first = images.find((img) => img && (img.url || img.assetUrl || img.location || img.path));
  if (!first) return '';
  if (first.url) return first.url;
  if (first.assetUrl) return first.assetUrl;
  if (first.location) return first.location;
  const path = clean(first.path).replace(/^\/+/, '');
  return path ? `/assets/images/${path}` : '';
}

function route(path, params = {}) {
  let out = String(path || '/');
  for (const [key, value] of Object.entries(params)) {
    out = out.replace(`:${key}`, encodeURIComponent(String(value ?? '')));
  }
  return out;
}

function snippet(value, max = 96) {
  const text = clean(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function money(value, currency = 'RWF') {
  const amount = number(value, 0);
  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency: clean(currency || 'RWF').toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency || 'RWF'} ${amount.toLocaleString()}`;
  }
}

function result({ id, type, section, title, subtitle = '', url = '#', icon = 'tabler-search', badge = '', meta = '', image = '', keywords = [] }) {
  return {
    id: clean(id) || `${type}:${title}:${url}`,
    type: clean(type || 'result'),
    section: clean(section || 'Results'),
    title: clean(title || 'Untitled'),
    subtitle: clean(subtitle),
    url: clean(url || '#'),
    icon: clean(icon || 'tabler-search'),
    badge: clean(badge),
    meta: clean(meta),
    image: clean(image),
    keywords: Array.isArray(keywords) ? keywords.map(clean).filter(Boolean) : [],
  };
}

function dedupe(items) {
  const seen = new Set();
  const out = [];

  for (const item of items) {
    const key = `${item.type}:${item.id || item.url || item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
}

function matchesNavigation(item, q) {
  if (!q) return true;
  const haystack = [item.title, item.subtitle, item.section, ...(item.keywords || [])].join(' ').toLowerCase();
  return haystack.includes(q);
}

async function importMaybe(specifier, exportName) {
  try {
    const mod = await import(specifier);
    return exportName ? mod[exportName] : (mod.default || mod);
  } catch {
    return null;
  }
}

async function safeGet(label, fn, warnings = []) {
  try {
    const value = await fn();
    return Array.isArray(value) ? value : [];
  } catch (err) {
    warnings.push({ area: label, message: err?.message || String(err) });
    return [];
  }
}

function quickLinksFor(user) {
  const base = [
    result({ type: 'page', section: 'Quick Actions', title: 'Sell / Place Order', subtitle: 'Open the POS sales screen', url: '/app-sales-create', icon: 'tabler-cash-register', keywords: ['pos', 'sell', 'order', 'sale'] }),
    result({ type: 'page', section: 'Quick Actions', title: 'Orders', subtitle: 'View order history and receipts', url: '/app-ecommerce-order-list', icon: 'tabler-receipt', keywords: ['orders', 'receipts', 'sales'] }),
    result({ type: 'page', section: 'Quick Actions', title: 'Products', subtitle: 'Browse products and inventory', url: '/app-ecommerce-product-list', icon: 'tabler-packages', keywords: ['products', 'inventory', 'stock'] }),
    result({ type: 'page', section: 'Quick Actions', title: 'Kanban', subtitle: 'Operational tasks and team work', url: '/app-kanban', icon: 'tabler-layout-kanban', keywords: ['tasks', 'kanban', 'operations'] }),
    result({ type: 'page', section: 'Quick Actions', title: 'Calendar', subtitle: 'Events, reminders, and scheduling', url: '/app-calendar', icon: 'tabler-calendar', keywords: ['calendar', 'schedule', 'events'] }),
    result({ type: 'page', section: 'Quick Actions', title: 'FAQ / Help', subtitle: 'Staff help and operating instructions', url: '/pages-faq', icon: 'tabler-help-circle', keywords: ['faq', 'help', 'support'] }),
  ];

  if (!isAdmin(user)) return base;

  return base.concat([
    result({ type: 'page', section: 'Admin', title: 'Dashboard', subtitle: 'Mama Africa operational dashboard', url: '/app-ecommerce-dashboard', icon: 'tabler-dashboard', keywords: ['dashboard', 'overview'] }),
    result({ type: 'page', section: 'Admin', title: 'Analytics Dashboard', subtitle: 'Revenue, stock, and sales analytics', url: '/dashboards-analytics', icon: 'tabler-chart-bar', keywords: ['analytics', 'reports'] }),
    result({ type: 'page', section: 'Admin', title: 'CRM Dashboard', subtitle: 'Customers, repeat visits, and staff performance', url: '/dashboards-crm', icon: 'tabler-users', keywords: ['crm', 'customers'] }),
    result({ type: 'page', section: 'Admin', title: 'Logistics Dashboard', subtitle: 'Order flow, stock movement, and warnings', url: '/app-logistics-dashboard', icon: 'tabler-truck-delivery', keywords: ['logistics', 'operations'] }),
    result({ type: 'page', section: 'Admin', title: 'Categories', subtitle: 'Manage product categories', url: '/app-ecommerce-category-list', icon: 'tabler-category', keywords: ['categories'] }),
    result({ type: 'page', section: 'Admin', title: 'Users', subtitle: 'Manage employees and admins', url: '/app-user-list', icon: 'tabler-user-cog', keywords: ['users', 'staff', 'employees'] }),
    result({ type: 'page', section: 'Admin', title: 'Access Roles', subtitle: 'Manage roles and permission groups', url: '/app-access-roles', icon: 'tabler-shield-lock', keywords: ['roles', 'permissions', 'access'] }),
    result({ type: 'page', section: 'Admin', title: 'Access Permissions', subtitle: 'Manage granular permissions', url: '/app-access-permission', icon: 'tabler-key', keywords: ['permissions', 'access'] }),
  ]);
}

async function searchProducts(q, limit, warnings) {
  const Product = await importMaybe('#models/Product.js', 'Product');
  if (!Product || !q) return [];

  const rows = await safeGet('products', async () => {
    const byName = await Product.query().where('name', 'like', `%${q}%`).take(limit).get();
    const bySku = await Product.query().where('sku', 'like', `%${q}%`).take(limit).get();
    return dedupe([...byName, ...bySku].map((product) => {
      const id = idOf(product);
      const price = modelValue(product, 'price', 0);
      const currency = modelValue(product, 'currency', 'RWF');
      const stock = number(modelValue(product, 'stock', 0), 0);
      return result({
        id,
        type: 'product',
        section: 'Products',
        title: modelValue(product, 'name', 'Untitled Product'),
        subtitle: `SKU ${modelValue(product, 'sku', '—')} · ${money(price, currency)} · Stock ${stock}`,
        url: `/app-ecommerce-product-add?id=${encodeURIComponent(id)}`,
        icon: 'tabler-package',
        badge: modelValue(product, 'status', ''),
        meta: money(price, currency),
        image: imageUrlFromProduct(product),
        keywords: [modelValue(product, 'sku', ''), modelValue(product, 'description', '')],
      });
    }));
  }, warnings);

  return rows.slice(0, limit);
}

async function searchCategories(q, limit, warnings) {
  const Category = await importMaybe('#models/Category.js', 'Category');
  if (!Category || !q) return [];

  const rows = await safeGet('categories', async () => {
    const byName = await Category.query().where('name', 'like', `%${q}%`).take(limit).get();
    const bySlug = await Category.query().where('slug', 'like', `%${q}%`).take(limit).get();
    return dedupe([...byName, ...bySlug].map((category) => {
      const id = idOf(category);
      return result({
        id,
        type: 'category',
        section: 'Categories',
        title: modelValue(category, 'name', 'Untitled Category'),
        subtitle: snippet(modelValue(category, 'description', 'Product category')),
        url: `/app-ecommerce-category-list?category=${encodeURIComponent(id)}`,
        icon: 'tabler-category',
        badge: modelValue(category, 'active', true) ? 'active' : 'inactive',
        keywords: [modelValue(category, 'slug', '')],
      });
    }));
  }, warnings);

  return rows.slice(0, limit);
}

async function searchOrders(q, limit, warnings) {
  const Order = await importMaybe('#models/Order.js', 'Order');
  if (!Order || !q) return [];

  const rows = await safeGet('orders', async () => {
    const byNumber = await Order.query().where('order_number', 'like', `%${q}%`).latest('createdAt').take(limit).get();
    const byCustomer = await Order.query().where('customer_name', 'like', `%${q}%`).latest('createdAt').take(limit).get();
    const byPhone = await Order.query().where('customer_phone', 'like', `%${q}%`).latest('createdAt').take(limit).get();

    return dedupe([...byNumber, ...byCustomer, ...byPhone].map((order) => {
      const id = idOf(order);
      const total = modelValue(order, 'total', 0);
      const currency = modelValue(order, 'currency', 'RWF');
      return result({
        id,
        type: 'order',
        section: 'Orders',
        title: modelValue(order, 'order_number', `Order ${id.slice(-6)}`),
        subtitle: `${modelValue(order, 'customer_name', 'Walk-in customer')} · ${modelValue(order, 'payment_status', 'unknown')} · ${modelValue(order, 'status', '')}`,
        url: `/app-ecommerce-order-details?id=${encodeURIComponent(id)}`,
        icon: 'tabler-receipt',
        badge: modelValue(order, 'payment_status', ''),
        meta: money(total, currency),
        keywords: [modelValue(order, 'customer_phone', ''), modelValue(order, 'table_number', '')],
      });
    }));
  }, warnings);

  return rows.slice(0, limit);
}

async function searchUsers(q, limit, warnings) {
  const User = await importMaybe('#models/User.js', 'User');
  if (!User || !q) return [];

  const rows = await safeGet('users', async () => {
    const byName = await User.query().where('name', 'like', `%${q}%`).take(limit).get();
    const byEmail = await User.query().where('email', 'like', `%${q}%`).take(limit).get();
    const byUsername = await User.query().where('username', 'like', `%${q}%`).take(limit).get();

    return dedupe([...byName, ...byEmail, ...byUsername].map((user) => {
      const id = idOf(user);
      const name = modelValue(user, 'name', '') || [modelValue(user, 'first_name', ''), modelValue(user, 'last_name', '')].filter(Boolean).join(' ');
      return result({
        id,
        type: 'user',
        section: 'Users',
        title: name || modelValue(user, 'email', 'User'),
        subtitle: `${modelValue(user, 'email', '')} · ${modelValue(user, 'role', '')} · ${modelValue(user, 'status', '')}`,
        url: `/app-user-view-account?id=${encodeURIComponent(id)}`,
        icon: 'tabler-user',
        badge: modelValue(user, 'role', ''),
        keywords: [modelValue(user, 'phone', ''), modelValue(user, 'username', '')],
      });
    }));
  }, warnings);

  return rows.slice(0, limit);
}

async function searchKanban(q, limit, warnings) {
  const KanbanTask = await importMaybe('#models/KanbanTask.js', 'KanbanTask');
  const KanbanBoard = await importMaybe('#models/KanbanBoard.js', 'KanbanBoard');
  if (!q) return [];

  const taskRows = KanbanTask ? await safeGet('kanbanTasks', async () => {
    const byTitle = await KanbanTask.query().where('title', 'like', `%${q}%`).take(limit).get();
    return byTitle.map((task) => {
      const id = idOf(task);
      return result({
        id,
        type: 'kanban-task',
        section: 'Tasks',
        title: modelValue(task, 'title', 'Task'),
        subtitle: `${modelValue(task, 'status', 'todo')} · ${modelValue(task, 'priority', 'normal')} · ${modelValue(task, 'due_date', '') || 'No due date'}`,
        url: `/app-kanban?task=${encodeURIComponent(id)}`,
        icon: 'tabler-layout-kanban',
        badge: modelValue(task, 'priority', ''),
        keywords: [modelValue(task, 'description', '')],
      });
    });
  }, warnings) : [];

  const boardRows = KanbanBoard ? await safeGet('kanbanBoards', async () => {
    const byTitle = await KanbanBoard.query().where('title', 'like', `%${q}%`).take(limit).get();
    return byTitle.map((board) => {
      const id = idOf(board);
      return result({
        id,
        type: 'kanban-board',
        section: 'Boards',
        title: modelValue(board, 'title', 'Board'),
        subtitle: snippet(modelValue(board, 'description', 'Kanban board')),
        url: `/app-kanban?board=${encodeURIComponent(id)}`,
        icon: 'tabler-columns',
        badge: modelValue(board, 'visibility', ''),
      });
    });
  }, warnings) : [];

  return dedupe([...taskRows, ...boardRows]).slice(0, limit);
}

async function searchCalendar(q, limit, warnings) {
  const CalendarEvent = await importMaybe('#models/CalendarEvent.js', 'CalendarEvent');
  if (!CalendarEvent || !q) return [];

  const rows = await safeGet('calendarEvents', async () => {
    const byTitle = await CalendarEvent.query().where('title', 'like', `%${q}%`).take(limit).get();
    return byTitle.map((event) => {
      const id = idOf(event);
      return result({
        id,
        type: 'calendar-event',
        section: 'Calendar',
        title: modelValue(event, 'title', 'Calendar Event'),
        subtitle: `${modelValue(event, 'calendar', '')} · ${modelValue(event, 'start', '')}`,
        url: `/app-calendar?event=${encodeURIComponent(id)}`,
        icon: 'tabler-calendar-event',
        badge: modelValue(event, 'calendar', ''),
        keywords: [modelValue(event, 'location', ''), modelValue(event, 'description', '')],
      });
    });
  }, warnings);

  return rows.slice(0, limit);
}

async function searchFaq(q, limit, warnings) {
  const Faq = await importMaybe('#models/Faq.js', 'Faq');
  if (!Faq || !q) return [];

  const rows = await safeGet('faqs', async () => {
    const byQuestion = await Faq.query().where('question', 'like', `%${q}%`).take(limit).get();
    return byQuestion.map((faq) => {
      const id = idOf(faq);
      return result({
        id,
        type: 'faq',
        section: 'FAQ',
        title: modelValue(faq, 'question', 'FAQ'),
        subtitle: snippet(modelValue(faq, 'answer', '')),
        url: `/pages-faq?q=${encodeURIComponent(q)}`,
        icon: 'tabler-help-circle',
        badge: modelValue(faq, 'category_label', ''),
      });
    });
  }, warnings);

  return rows.slice(0, limit);
}

function groupResults(items) {
  const groups = Object.create(null);
  for (const item of items) {
    const section = item.section || 'Results';
    if (!groups[section]) groups[section] = [];
    groups[section].push(item);
  }
  return groups;
}

export default class GlobalSearchController {
  async search(req, res) {
    try {
      const user = currentUser(req);
      if (!user) {
        return res.status(401).json({ ok: false, message: 'Unauthenticated.' });
      }

      const q = lower(queryValue(req, 'q', queryValue(req, 'query', '')));
      const limit = Math.min(MAX_LIMIT, Math.max(1, number(queryValue(req, 'limit', DEFAULT_LIMIT), DEFAULT_LIMIT)));
      const warnings = [];

      const quick = quickLinksFor(user).filter((item) => matchesNavigation(item, q)).slice(0, limit);

      if (!q) {
        return res.json({
          ok: true,
          query: '',
          suggestions: quick,
          data: quick,
          groups: groupResults(quick),
          meta: { count: quick.length, mode: 'suggestions' },
        });
      }

      const searches = [
        Promise.resolve(quick),
        searchProducts(q, limit, warnings),
        searchOrders(q, limit, warnings),
        searchKanban(q, limit, warnings),
        searchCalendar(q, limit, warnings),
        searchFaq(q, limit, warnings),
      ];

      if (isAdmin(user)) {
        searches.push(searchCategories(q, limit, warnings));
        searches.push(searchUsers(q, limit, warnings));
      }

      const chunks = await Promise.all(searches);
      const data = dedupe(chunks.flat()).slice(0, limit * 8);

      return res.json({
        ok: true,
        query: q,
        data,
        suggestions: quick,
        groups: groupResults(data),
        warnings,
        meta: {
          count: data.length,
          admin: isAdmin(user),
          staff: isStaff(user),
        },
      });
    } catch (err) {
      const status = Number(err?.status || err?.statusCode || 500);
      const payload = {
        ok: false,
        message: err?.message || 'Could not search Mama Africa VIP.',
      };

      if (wantsJson(req)) return res.status(status >= 400 && status <= 599 ? status : 500).json(payload);
      return res.status(500).send(payload.message);
    }
  }
}

export { GlobalSearchController };