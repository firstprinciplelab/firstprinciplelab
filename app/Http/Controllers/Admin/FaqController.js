// app/Http/Controllers/Admin/FaqController.js

import { Faq } from '#models/Faq.js';

const DEFAULT_FAQ_GROUPS = Object.freeze([
  {
    key: 'sales-pos',
    label: 'Sales / POS',
    description: 'Selling products, quantities, totals, and receipts.',
    icon: 'tabler-cash-register',
    sort: 10,
    items: [
      {
        question: 'How does an employee place an order?',
        answer: 'Open Sell / Place Order, choose the product, enter the quantity, confirm the total, keep Pay in full selected by default, then save the order. The order is recorded and product stock is reduced.',
        tags: ['sell', 'order', 'pos', 'employee'],
      },
      {
        question: 'Can the employee change the price on the selling form?',
        answer: 'No. The page shows prices for convenience, but the server recalculates every order from the product prices saved in the database. This prevents accidental or unauthorized price changes.',
        tags: ['price', 'security', 'total'],
      },
      {
        question: 'What does Pay in full mean?',
        answer: 'Pay in full means the customer pays the entire order total immediately. The payment status becomes paid and the balance due is zero.',
        tags: ['payment', 'paid', 'full'],
      },
    ],
  },
  {
    key: 'products-stock',
    label: 'Products & Stock',
    description: 'Managing products, prices, categories, and inventory.',
    icon: 'tabler-package',
    sort: 20,
    items: [
      {
        question: 'When does product stock go down?',
        answer: 'Stock goes down only after an order is saved successfully. If an order is voided and stock restore is enabled, the product quantities are added back.',
        tags: ['stock', 'inventory', 'products'],
      },
      {
        question: 'Can a product be sold when stock is zero?',
        answer: 'The sales endpoint checks available stock before saving the order. Products with no stock should not be sold until inventory is updated.',
        tags: ['stock', 'out of stock'],
      },
      {
        question: 'How do I edit a product?',
        answer: 'Open the product list, choose the product, then use the edit action. The add-product page also supports edit mode when opened with a product id in the URL.',
        tags: ['edit', 'product', 'update'],
      },
    ],
  },
  {
    key: 'orders-receipts',
    label: 'Orders & Receipts',
    description: 'Viewing orders, order details, and printing receipts.',
    icon: 'tabler-receipt',
    sort: 30,
    items: [
      {
        question: 'Where can I see all sales?',
        answer: 'Open the order list page. It shows recorded orders, totals, payment status, employee, customer or table details, and actions like view, receipt, or void.',
        tags: ['orders', 'sales', 'list'],
      },
      {
        question: 'Can I print a receipt?',
        answer: 'Yes. Open an order from the order list or order details page and click Print Receipt. The receipt includes line items, totals, payment method, employee, and table/customer information.',
        tags: ['receipt', 'print', 'order details'],
      },
      {
        question: 'Should we delete orders?',
        answer: 'For audit safety, orders should usually be voided instead of hard deleted. Voiding keeps the sales history visible and can optionally restore stock.',
        tags: ['void', 'delete', 'audit'],
      },
    ],
  },
  {
    key: 'users-access',
    label: 'Users & Access',
    description: 'Accounts, employee access, login, and email verification.',
    icon: 'tabler-users',
    sort: 40,
    items: [
      {
        question: 'Why can an employee not log in?',
        answer: 'Check that the account exists, is active, and the email is verified if verification is required. If the password was forgotten, use the password reset flow.',
        tags: ['login', 'employee', 'access'],
      },
      {
        question: 'What happens when a user is deleted from the user list?',
        answer: 'The safer default is to disable the account instead of hard deleting it. This protects order history and employee attribution.',
        tags: ['user', 'disabled', 'delete'],
      },
      {
        question: 'Can an admin manually verify an email?',
        answer: 'Yes. The user list has a manual email verification action for admins when needed.',
        tags: ['email', 'verify', 'admin'],
      },
    ],
  },
  {
    key: 'payments',
    label: 'Payments',
    description: 'Cash, mobile money, card, and partial-payment rules.',
    icon: 'tabler-credit-card',
    sort: 50,
    items: [
      {
        question: 'Which payment methods can be recorded?',
        answer: 'The order form can record cash, card, mobile money, bank transfer, or other payment methods. The current default is cash with Pay in full.',
        tags: ['cash', 'momo', 'card', 'payment'],
      },
      {
        question: 'Can partial payments be supported?',
        answer: 'Yes. The order model already stores amount paid and balance due. The current employee form defaults to Pay in full, but partial-payment behavior can be enabled later.',
        tags: ['partial', 'balance', 'payment'],
      },
    ],
  },
  {
    key: 'troubleshooting',
    label: 'Troubleshooting',
    description: 'Common problems and quick checks.',
    icon: 'tabler-tool',
    sort: 60,
    items: [
      {
        question: 'A table page is empty. What should I check first?',
        answer: 'Open the matching JSON endpoint in the browser or with curl, then check MongoDB counts in the mama_africa_vip database. Also hard-refresh the browser to clear cached JavaScript.',
        tags: ['empty', 'datatable', 'debug'],
      },
      {
        question: 'Why does a button do nothing?',
        answer: 'Open the browser console and Network tab. Most button issues are caused by cached JavaScript, a missing route, a validation error, or a library swallowing the submit event.',
        tags: ['button', 'javascript', 'network'],
      },
    ],
  },
]);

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
    // ignore malformed URL fallback
  }

  return fallback;
}

function boolValue(value, fallback = false) {
  if (value === true || value === false) return value;
  const text = String(value ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'active'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', 'inactive'].includes(text)) return false;
  return fallback;
}

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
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
  const id = modelValue(model, '_id', modelValue(model, 'id', ''));
  return id == null ? '' : String(id);
}

function faqToJson(faq) {
  return {
    id: modelId(faq),
    category_key: modelValue(faq, 'category_key', ''),
    category_label: modelValue(faq, 'category_label', ''),
    category_description: modelValue(faq, 'category_description', ''),
    category_icon: modelValue(faq, 'category_icon', 'tabler-help-circle'),
    category_sort: Number(modelValue(faq, 'category_sort', 100) || 100),
    question: modelValue(faq, 'question', ''),
    answer: modelValue(faq, 'answer', ''),
    tags: Array.isArray(modelValue(faq, 'tags', [])) ? modelValue(faq, 'tags', []) : [],
    audience: modelValue(faq, 'audience', 'employee'),
    sort_order: Number(modelValue(faq, 'sort_order', 100) || 100),
    active: modelValue(faq, 'active', true) !== false,
    source: 'database',
  };
}

function flattenDefaults() {
  const out = [];

  for (const group of DEFAULT_FAQ_GROUPS) {
    group.items.forEach((item, index) => {
      out.push({
        id: `${group.key}-${index + 1}`,
        category_key: group.key,
        category_label: group.label,
        category_description: group.description,
        category_icon: group.icon,
        category_sort: group.sort,
        question: item.question,
        answer: item.answer,
        tags: item.tags || [],
        audience: 'employee',
        sort_order: (index + 1) * 10,
        active: true,
        source: 'default',
      });
    });
  }

  return out;
}

function groupFaqs(rows) {
  const map = new Map();

  for (const row of rows) {
    const key = row.category_key || 'general';

    if (!map.has(key)) {
      map.set(key, {
        key,
        label: row.category_label || 'General',
        description: row.category_description || '',
        icon: row.category_icon || 'tabler-help-circle',
        sort: Number(row.category_sort || 100),
        items: [],
      });
    }

    map.get(key).items.push({
      id: row.id,
      question: row.question,
      answer: row.answer,
      tags: row.tags || [],
      audience: row.audience || 'employee',
      sort: Number(row.sort_order || 100),
      source: row.source || 'database',
    });
  }

  return [...map.values()]
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => a.sort - b.sort || a.question.localeCompare(b.question)),
    }))
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
}

function filterRows(rows, search) {
  const q = String(search || '').trim().toLowerCase();
  if (!q) return rows;

  return rows.filter((row) => {
    const haystack = [
      row.category_label,
      row.category_description,
      row.question,
      row.answer,
      ...(row.tags || []),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

export default class FaqController {
  async index(req, res) {
    return res.render('pages-faq');
  }

  async data(req, res) {
    try {
      const search = queryValue(req, 'q', '');
      let rows = [];
      let source = 'database';

      try {
        const faqs = await Faq
          .active()
          .orderBy('category_sort', 'asc')
          .orderBy('sort_order', 'asc')
          .get();

        rows = faqs.map(faqToJson);
      } catch (err) {
        console.warn('[FaqController] FAQ database read failed, using defaults:', err?.message || err);
      }

      if (!rows.length) {
        rows = flattenDefaults();
        source = 'default';
      }

      const filtered = filterRows(rows, search);
      const groups = groupFaqs(filtered);

      return res.json({
        ok: true,
        source,
        query: String(search || ''),
        total: rows.length,
        filtered: filtered.length,
        groups,
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Could not load FAQs.',
      });
    }
  }

  async store(req, res) {
    try {
      const body = req.body || Object.create(null);
      const categoryLabel = String(bodyValue(body, 'category_label', 'categoryLabel') || '').trim();
      const question = String(bodyValue(body, 'question') || '').trim();
      const answer = String(bodyValue(body, 'answer') || '').trim();

      if (!categoryLabel) return res.status(422).json({ ok: false, message: 'Category label is required.' });
      if (!question) return res.status(422).json({ ok: false, message: 'Question is required.' });
      if (!answer) return res.status(422).json({ ok: false, message: 'Answer is required.' });

      const faq = await Faq.create({
        category_key: bodyValue(body, 'category_key', 'categoryKey') || Faq.slugify(categoryLabel),
        category_label: categoryLabel,
        category_description: String(bodyValue(body, 'category_description', 'categoryDescription') || '').trim(),
        category_icon: String(bodyValue(body, 'category_icon', 'categoryIcon') || 'tabler-help-circle').trim(),
        category_sort: Number(bodyValue(body, 'category_sort', 'categorySort') || 100),
        question,
        answer,
        tags: Array.isArray(body.tags) ? body.tags : [],
        audience: String(bodyValue(body, 'audience') || 'employee').trim(),
        sort_order: Number(bodyValue(body, 'sort_order', 'sortOrder') || 100),
        active: boolValue(bodyValue(body, 'active'), true),
      });

      return res.status(201).json({
        ok: true,
        message: 'FAQ created successfully.',
        faq: faqToJson(faq),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not create FAQ.' });
    }
  }

  async update(req, res) {
    try {
      const id = req?.params?.id || req?.input?.('id');
      const faq = await Faq.find(id);
      if (!faq) return res.status(404).json({ ok: false, message: 'FAQ not found.' });

      const body = req.body || Object.create(null);
      const fields = {
        category_key: bodyValue(body, 'category_key', 'categoryKey'),
        category_label: bodyValue(body, 'category_label', 'categoryLabel'),
        category_description: bodyValue(body, 'category_description', 'categoryDescription'),
        category_icon: bodyValue(body, 'category_icon', 'categoryIcon'),
        category_sort: bodyValue(body, 'category_sort', 'categorySort'),
        question: bodyValue(body, 'question'),
        answer: bodyValue(body, 'answer'),
        tags: bodyValue(body, 'tags'),
        audience: bodyValue(body, 'audience'),
        sort_order: bodyValue(body, 'sort_order', 'sortOrder'),
        active: bodyValue(body, 'active'),
      };

      for (const [key, value] of Object.entries(fields)) {
        if (value === undefined) continue;
        if (key === 'active') faq.set(key, boolValue(value, true));
        else if (key.endsWith('_sort') || key === 'sort_order') faq.set(key, Number(value || 100));
        else faq.set(key, value);
      }

      await faq.save();

      return res.json({ ok: true, message: 'FAQ updated successfully.', faq: faqToJson(faq) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update FAQ.' });
    }
  }

  async destroy(req, res) {
    try {
      const id = req?.params?.id || req?.input?.('id');
      const faq = await Faq.find(id);
      if (!faq) return res.status(404).json({ ok: false, message: 'FAQ not found.' });

      faq.disable();
      await faq.save();

      return res.json({ ok: true, message: 'FAQ disabled successfully.' });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not disable FAQ.' });
    }
  }
}

export { FaqController, DEFAULT_FAQ_GROUPS };