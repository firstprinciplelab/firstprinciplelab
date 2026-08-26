// app/Http/Controllers/Admin/CategoryController.js

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ObjectId } from '#rawmongo';
import { Category } from '#models/Category.js';
import { Product } from '#models/Product.js';
import { Order } from '#models/Order.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CATEGORY_UPLOAD_DIR = path.join(process.cwd(), 'public', 'assets', 'uploads', 'categories');
const CATEGORY_UPLOAD_URL_PREFIX = process.env.CATEGORY_UPLOAD_URL_PREFIX || '/assets/uploads/categories';

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

function header(req, name, fallback = '') {
  const lower = String(name).toLowerCase();
  return req?.header?.(lower) || req?.header?.(name) || req?.headers?.[lower] || fallback;
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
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
    // ignore malformed URL fallback
  }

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
  const id = modelValue(model, '_id', modelValue(model, 'id', null));
  return id == null ? '' : String(id);
}

function plainModel(model) {
  if (!model) return {};
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function clean(value) {
  return String(value ?? '').trim();
}

function objectIdFrom(value) {
  if (!value) return null;
  if (value && typeof value === 'object' && value._bsontype === 'ObjectId') return value;

  const s = clean(value);
  if (!s) return null;

  return ObjectId.isValid(s) ? new ObjectId(s) : null;
}

function booleanValue(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;

  const text = clean(value).toLowerCase();
  if (['1', 'true', 'yes', 'on', 'active', 'publish', 'published'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', 'inactive', 'disabled', 'archived', 'scheduled'].includes(text)) return false;

  return fallback;
}

function normalizeStatus(value, active) {
  const raw = clean(value).toLowerCase();
  if (raw === 'publish' || raw === 'published' || raw === 'active') return 'active';
  if (raw === 'inactive' || raw === 'archived' || raw === 'disabled') return 'inactive';
  if (raw === 'scheduled' || raw === 'draft') return 'scheduled';
  return active ? 'active' : 'inactive';
}

function formatMoney(value, currency = 'RWF') {
  const n = Number(value || 0);
  const c = clean(currency || 'RWF').toUpperCase();

  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency: c,
      maximumFractionDigits: c === 'RWF' ? 0 : 2,
    }).format(Number.isFinite(n) ? n : 0);
  } catch {
    return `${c} ${(Number.isFinite(n) ? n : 0).toLocaleString()}`;
  }
}

function categoryName(category) {
  return clean(modelValue(category, 'name', 'Untitled Category')) || 'Untitled Category';
}

function categoryDescription(category) {
  return clean(modelValue(category, 'description', '')) || 'No description yet.';
}

function categoryImage(category) {
  return clean(modelValue(category, 'image', '')) || clean(modelValue(category, 'metadata', {})?.image || '');
}

function productCategoryId(product) {
  const id = modelValue(product, 'category_id', null);
  return id ? String(id) : '';
}

function productId(product) {
  return modelId(product);
}

function productPrice(product) {
  const n = Number(modelValue(product, 'price', 0));
  return Number.isFinite(n) ? n : 0;
}

function productStock(product) {
  const n = Number(modelValue(product, 'stock', 0));
  return Number.isFinite(n) ? n : 0;
}

function productCurrency(product) {
  return clean(modelValue(product, 'currency', 'RWF') || 'RWF').toUpperCase();
}

async function getProductsIncludingTrashed() {
  let query = Product.query();
  if (typeof query.withTrashed === 'function') query = query.withTrashed();
  return query.get();
}

async function getCompletedOrders() {
  try {
    return await Order.query().where('status', 'completed').get();
  } catch {
    return [];
  }
}

async function categoryStats() {
  const products = await getProductsIncludingTrashed();
  const productToCategory = new Map();
  const stats = new Map();

  for (const product of products) {
    const categoryId = productCategoryId(product);
    if (!categoryId) continue;

    productToCategory.set(productId(product), categoryId);

    const current = stats.get(categoryId) || {
      productCount: 0,
      activeProductCount: 0,
      stock: 0,
      inventoryValue: 0,
      revenue: 0,
      currency: productCurrency(product),
    };

    const stock = productStock(product);
    const price = productPrice(product);
    const status = clean(modelValue(product, 'status', '')).toLowerCase();

    current.productCount += 1;
    if (status === 'active') current.activeProductCount += 1;
    current.stock += stock;
    current.inventoryValue += price * stock;
    current.currency = current.currency || productCurrency(product);

    stats.set(categoryId, current);
  }

  const orders = await getCompletedOrders();
  for (const order of orders) {
    const lineItems = modelValue(order, 'line_items', []) || modelValue(order, 'items', []) || [];
    for (const item of lineItems) {
      const productIdValue = item?.product_id ? String(item.product_id) : '';
      const categoryId = productToCategory.get(productIdValue) || String(item?.product_snapshot?.category_id || '');
      if (!categoryId) continue;

      const current = stats.get(categoryId) || {
        productCount: 0,
        activeProductCount: 0,
        stock: 0,
        inventoryValue: 0,
        revenue: 0,
        currency: clean(item?.currency || modelValue(order, 'currency', 'RWF')).toUpperCase(),
      };

      current.revenue += Number(item?.line_total || 0) || 0;
      current.currency = current.currency || clean(item?.currency || modelValue(order, 'currency', 'RWF')).toUpperCase();
      stats.set(categoryId, current);
    }
  }

  return stats;
}

function categoryRow(category, statsMap) {
  const id = modelId(category);
  const doc = plainModel(category);
  const stats = statsMap.get(id) || {
    productCount: 0,
    activeProductCount: 0,
    stock: 0,
    inventoryValue: 0,
    revenue: 0,
    currency: 'RWF',
  };

  const active = booleanValue(modelValue(category, 'active', true), true);
  const status = normalizeStatus(modelValue(category, 'metadata', {})?.status, active);
  const description = categoryDescription(category);
  const image = categoryImage(category);

  return {
    ...doc,
    id,
    categories: categoryName(category),
    name: categoryName(category),
    slug: clean(modelValue(category, 'slug', '')),
    category_detail: description,
    description,
    cat_image: image,
    image,
    parent_category_id: modelValue(category, 'parent_category_id', null) ? String(modelValue(category, 'parent_category_id')) : '',
    active,
    status,
    status_label: status === 'active' ? 'Published' : (status === 'scheduled' ? 'Scheduled' : 'Inactive'),
    total_products: stats.productCount,
    active_products: stats.activeProductCount,
    total_stock: stats.stock,
    inventory_value: stats.inventoryValue,
    inventory_value_label: formatMoney(stats.inventoryValue, stats.currency),
    total_earnings_value: stats.revenue,
    total_earnings: formatMoney(stats.revenue, stats.currency),
    currency: stats.currency || 'RWF',
  };
}

function summaryForRows(rows) {
  return rows.reduce(
    (summary, row) => {
      summary.total += 1;
      if (row.active) summary.active += 1;
      if (!row.active) summary.inactive += 1;
      summary.products += Number(row.total_products || 0);
      summary.revenue += Number(row.total_earnings_value || 0);
      summary.inventoryValue += Number(row.inventory_value || 0);
      return summary;
    },
    { total: 0, active: 0, inactive: 0, products: 0, revenue: 0, inventoryValue: 0 }
  );
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

async function categoriesForList(warnings = []) {
  try {
    return await Category.query().latest('createdAt').get();
  } catch (err) {
    warnings.push({ area: 'categories.latest', message: err?.message || String(err) });

    try {
      return await Category.query().get();
    } catch (fallbackErr) {
      warnings.push({ area: 'categories.get', message: fallbackErr?.message || String(fallbackErr) });
      throw fallbackErr;
    }
  }
}

async function safeCategoryStats(warnings = []) {
  try {
    return await categoryStats();
  } catch (err) {
    warnings.push({ area: 'categoryStats', message: err?.message || String(err) });

    // Showing categories is more important than blocking the table because
    // product/order stat aggregation failed.
    return new Map();
  }
}

async function readRequestBuffer(raw, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;

    const fail = (err) => {
      if (done) return;
      done = true;
      reject(err);
    };

    raw.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(Object.assign(new Error('Category image is too large.'), { statusCode: 413 }));
        raw.destroy();
        return;
      }
      chunks.push(chunk);
    });

    raw.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks, total));
    });

    raw.on('error', fail);
  });
}

function multipartBoundary(contentType) {
  const match = /boundary=(?:(?:"([^"]+)")|([^;]+))/i.exec(contentType || '');
  return match ? (match[1] || match[2] || '').trim() : '';
}

function parseContentDisposition(value) {
  const out = Object.create(null);
  const parts = String(value || '').split(';');

  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (!rawKey || rest.length === 0) continue;
    const key = rawKey.trim().toLowerCase();
    let val = rest.join('=').trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    out[key] = val;
  }

  return out;
}

function parseSingleMultipartFile(buffer, boundary, fieldName = 'file') {
  const marker = Buffer.from(`--${boundary}`);
  let cursor = 0;

  while (cursor < buffer.length) {
    const start = buffer.indexOf(marker, cursor);
    if (start === -1) break;

    const partStart = start + marker.length;
    const next = buffer.indexOf(marker, partStart);
    if (next === -1) break;

    let part = buffer.subarray(partStart, next);
    cursor = next;

    if (part.length >= 2 && part[0] === 45 && part[1] === 45) break;
    if (part.length >= 2 && part[0] === 13 && part[1] === 10) part = part.subarray(2);
    if (part.length >= 2 && part[part.length - 2] === 13 && part[part.length - 1] === 10) {
      part = part.subarray(0, part.length - 2);
    }

    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;

    const headerText = part.subarray(0, headerEnd).toString('latin1');
    const content = part.subarray(headerEnd + 4);
    const headers = Object.create(null);

    for (const line of headerText.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }

    const disposition = parseContentDisposition(headers['content-disposition']);
    if (disposition.name !== fieldName || !disposition.filename) continue;

    return {
      filename: path.basename(disposition.filename),
      contentType: clean(headers['content-type'] || 'application/octet-stream').toLowerCase(),
      buffer: content,
    };
  }

  return null;
}

function safeFileBase(originalName) {
  const ext = path.extname(originalName || '').toLowerCase() || '.jpg';
  const base = path.basename(originalName || 'category', ext)
    .replace(/[^a-zA-Z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'category';
  return `${Date.now()}-${base}-${randomUUID()}${ext}`;
}

export default class CategoryController {
  async index(req, res) {
    return res.render('app-ecommerce-category-list');
  }

  async datatable(req, res) {
    const warnings = [];

    try {
      const search = clean(queryValue(req, 'search', ''));
      const status = clean(queryValue(req, 'status', '')).toLowerCase();

      const categories = await categoriesForList(warnings);
      const statsMap = await safeCategoryStats(warnings);
      let rows = categories.map((category) => categoryRow(category, statsMap));

      const recordsTotal = rows.length;

      if (status === 'active') rows = rows.filter((row) => row.active);
      if (status === 'inactive') rows = rows.filter((row) => !row.active);
      if (search) {
        const q = search.toLowerCase();
        rows = rows.filter((row) =>
          [row.name, row.slug, row.description].some((value) => clean(value).toLowerCase().includes(q))
        );
      }

      const summary = summaryForRows(rows);

      return res.json({
        ok: true,
        data: rows,
        categories: rows,
        recordsTotal,
        recordsFiltered: rows.length,
        summary,
        warnings,
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Could not load categories.',
        warnings,
      });
    }
  }

  async store(req, res) {
    try {
      const body = req.body || Object.create(null);
      const name = clean(bodyValue(body, 'name', 'categoryTitle', 'title', 'categories'));
      const slug = Category.slugify(bodyValue(body, 'slug') || name);

      if (!name) {
        return res.status(422).json({ ok: false, message: 'Category name is required.', errors: { name: 'Category name is required.' } });
      }

      if (!slug) {
        return res.status(422).json({ ok: false, message: 'Category slug is required.', errors: { slug: 'Category slug is required.' } });
      }

      const existing = await Category.bySlug(slug);
      if (existing) {
        return res.status(409).json({ ok: false, message: `Category '${slug}' already exists.`, errors: { slug: 'Slug already exists.' } });
      }

      const active = booleanValue(bodyValue(body, 'active', 'status'), true);
      const parent = objectIdFrom(bodyValue(body, 'parent_category_id', 'parentCategoryId', 'parentCategory'));
      const image = clean(bodyValue(body, 'image', 'image_url', 'imageUrl', 'cat_image'));
      const metadata = {
        status: normalizeStatus(bodyValue(body, 'status'), active),
        image,
      };

      const category = await Category.create({
        name,
        slug,
        description: clean(bodyValue(body, 'description', 'categoryDetail', 'category_detail')),
        active,
        parent_category_id: parent,
        image,
        metadata,
      });

      const statsMap = await categoryStats();
      return res.status(201).json({
        ok: true,
        message: 'Category created successfully.',
        category: category.toJSON(),
        row: categoryRow(category, statsMap),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Could not create category.',
      });
    }
  }

  async show(req, res) {
    try {
      const category = await Category.find(paramValue(req, 'id'));
      if (!category) return res.status(404).json({ ok: false, message: 'Category not found.' });

      const statsMap = await categoryStats();
      return res.json({ ok: true, category: category.toJSON(), row: categoryRow(category, statsMap) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load category.' });
    }
  }

  async update(req, res) {
    try {
      const category = await Category.find(paramValue(req, 'id'));
      if (!category) return res.status(404).json({ ok: false, message: 'Category not found.' });

      const body = req.body || Object.create(null);
      const nextName = clean(bodyValue(body, 'name', 'categoryTitle', 'title', 'categories'));
      const nextSlug = Category.slugify(bodyValue(body, 'slug') || nextName || category.get('slug'));

      if (nextName) category.set('name', nextName);
      if (nextSlug && nextSlug !== category.get('slug')) {
        const existing = await Category.bySlug(nextSlug);
        if (existing && modelId(existing) !== modelId(category)) {
          return res.status(409).json({ ok: false, message: `Category '${nextSlug}' already exists.`, errors: { slug: 'Slug already exists.' } });
        }
        category.set('slug', nextSlug);
      }

      if (bodyValue(body, 'description', 'categoryDetail', 'category_detail') !== undefined) {
        category.set('description', clean(bodyValue(body, 'description', 'categoryDetail', 'category_detail')));
      }

      if (bodyValue(body, 'active', 'status') !== undefined) {
        category.set('active', booleanValue(bodyValue(body, 'active', 'status'), category.get('active')));
      }

      if (bodyValue(body, 'parent_category_id', 'parentCategoryId', 'parentCategory') !== undefined) {
        category.set('parent_category_id', objectIdFrom(bodyValue(body, 'parent_category_id', 'parentCategoryId', 'parentCategory')));
      }

      if (bodyValue(body, 'image', 'image_url', 'imageUrl', 'cat_image') !== undefined) {
        category.set('image', clean(bodyValue(body, 'image', 'image_url', 'imageUrl', 'cat_image')));
      }

      category.set('metadata', {
        ...(category.get('metadata') || {}),
        status: normalizeStatus(bodyValue(body, 'status'), category.get('active')),
        image: category.get('image') || '',
      });

      await category.save();

      const statsMap = await categoryStats();
      return res.json({
        ok: true,
        message: 'Category updated successfully.',
        category: category.toJSON(),
        row: categoryRow(category, statsMap),
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update category.' });
    }
  }

  async updateStatus(req, res) {
    try {
      const category = await Category.find(paramValue(req, 'id'));
      if (!category) return res.status(404).json({ ok: false, message: 'Category not found.' });

      const body = req.body || Object.create(null);
      const active = body.active === undefined ? !booleanValue(category.get('active'), true) : booleanValue(body.active, true);

      category.set('active', active).set('metadata', {
        ...(category.get('metadata') || {}),
        status: active ? 'active' : 'inactive',
      });

      await category.save();
      const statsMap = await categoryStats();

      return res.json({ ok: true, category: category.toJSON(), row: categoryRow(category, statsMap) });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update category status.' });
    }
  }

  async destroy(req, res) {
    try {
      const id = paramValue(req, 'id');
      const category = await Category.find(id);
      if (!category) return res.status(404).json({ ok: false, message: 'Category not found.' });

      const products = await Product.forCategory(category).get();
      const body = req.body || Object.create(null);
      const force = booleanValue(queryValue(req, 'force', bodyValue(body, 'force', false)), false);

      if (force && products.length > 0) {
        return res.status(409).json({
          ok: false,
          message: 'Cannot permanently delete a category that still has products. Move or archive the products first.',
          productCount: products.length,
        });
      }

      if (force && typeof category.delete === 'function') {
        await category.delete();
        return res.json({ ok: true, deleted: true, hard: true, id });
      }

      category.set('active', false).set('metadata', {
        ...(category.get('metadata') || {}),
        status: 'inactive',
        disabledAt: new Date(),
      });
      await category.save();

      return res.json({ ok: true, deleted: true, hard: false, id, message: 'Category disabled.' });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not delete category.' });
    }
  }

  async storeMedia(req, res) {
    try {
      const raw = req.raw || req;
      const contentType = clean(header(req, 'content-type', raw.headers?.['content-type'] || ''));
      const boundary = multipartBoundary(contentType);

      if (!boundary) return res.status(400).json({ ok: false, message: 'Invalid multipart upload: missing boundary.' });

      const body = await readRequestBuffer(raw, MAX_IMAGE_BYTES);
      const file = parseSingleMultipartFile(body, boundary, 'file');

      if (!file) return res.status(422).json({ ok: false, message: 'No image file was uploaded.' });
      if (!ALLOWED_IMAGE_TYPES.has(file.contentType)) return res.status(415).json({ ok: false, message: 'Only JPG, PNG, GIF, and WEBP images are allowed.' });

      const ext = path.extname(file.filename).toLowerCase() || '.jpg';
      if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) return res.status(415).json({ ok: false, message: 'Unsupported image extension.' });

      await fs.mkdir(CATEGORY_UPLOAD_DIR, { recursive: true });
      const storedName = safeFileBase(file.filename);
      const diskPath = path.join(CATEGORY_UPLOAD_DIR, storedName);
      await fs.writeFile(diskPath, file.buffer);

      const publicUrl = `${CATEGORY_UPLOAD_URL_PREFIX.replace(/\/+$/, '')}/${encodeURIComponent(storedName)}`;
      return res.status(201).json({
        ok: true,
        uploaded: true,
        filename: storedName,
        url: publicUrl,
        location: publicUrl,
        size: file.buffer.length,
        contentType: file.contentType,
        data: { url: publicUrl, filename: storedName },
        file: { url: publicUrl, filename: storedName },
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Category image upload failed.' });
    }
  }
}

export { CategoryController };