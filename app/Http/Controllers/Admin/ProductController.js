// app/Http/Controllers/Admin/ProductController.js

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { ObjectId } from '#rawmongo';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const PRODUCT_UPLOAD_DISK = process.env.PRODUCT_UPLOAD_DISK || 'public';
const PRODUCT_UPLOAD_PREFIX = process.env.PRODUCT_UPLOAD_PREFIX || 'products';
const PRODUCT_UPLOAD_URL_PREFIX =
  process.env.PRODUCT_UPLOAD_URL_PREFIX ||
  process.env.FS_LINK_STORAGE_URL ||
  '/assets/images';
const PRODUCT_STORAGE_URL_PREFIX = process.env.PRODUCT_STORAGE_URL_PREFIX || '/storage';
const PRODUCT_UPLOAD_DIR = path.join(process.cwd(), 'public', 'storage', PRODUCT_UPLOAD_PREFIX);

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

function isAjax(req) {
  return req?.wantsJson?.() || String(req?.header?.('x-requested-with', '') || '').toLowerCase() === 'xmlhttprequest';
}

function numberOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function booleanValue(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'checked'].includes(String(value).trim().toLowerCase());
}

function normalizeStatus(value, fallback = 'draft') {
  const v = String(value || '').trim().toLowerCase();

  if (v === 'published' || v === 'publish' || v === 'active') return 'active';
  if (v === 'scheduled' || v === 'schedule' || v === 'draft') return 'draft';
  if (v === 'inactive' || v === 'archived' || v === 'archive') return 'archived';

  return fallback;
}

function normalizeTags(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === 'object' && 'value' in item) return item.value;
        return item;
      })
      .map((item) => String(item || '').trim())
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return normalizeTags(parsed);
    } catch {
      // normal comma-separated fallback below
    }

    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function getBodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function categoryLabel(category) {
  if (!category) return '';
  return category.get?.('name') ?? category.name ?? '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function buildCategoryOptionsHtml(categories) {
  return categories
    .map((category) => {
      const id = category.get?.('_id') ?? category._id ?? category.id;
      const name = categoryLabel(category);
      return `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`;
    })
    .join('\n');
}

function objectIdFrom(value) {
  if (!value) return null;
  if (value && typeof value === 'object' && value._bsontype === 'ObjectId') return value;

  const s = String(value).trim();
  if (!s) return null;

  return ObjectId.isValid(s) ? new ObjectId(s) : null;
}

function cleanObjectSegment(value, fallback = 'file') {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

function cleanObjectPath(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => cleanObjectSegment(part, ''))
    .filter(Boolean)
    .join('/');
}

function joinObjectPath(...segments) {
  return cleanObjectPath(segments.filter(Boolean).join('/'));
}

function buildStoredImageName(originalName) {
  const ext = path.extname(originalName || '').toLowerCase() || '.jpg';
  const base = cleanObjectSegment(path.basename(originalName || 'product-image', ext), 'product-image');
  return `${Date.now()}-${base}-${randomUUID()}${ext}`;
}

function buildPublicAssetUrl(objectPath, prefix = PRODUCT_UPLOAD_URL_PREFIX) {
  const clean = cleanObjectPath(objectPath);
  const base = String(prefix || '/assets/images').replace(/\/+$/, '');
  const encoded = clean.split('/').map(encodeURIComponent).join('/');
  return `${base}/${encoded}`;
}

function publicStorageUrl(objectPath) {
  // Browser URL after `node raw storage:link`:
  //   public/storage/products/a.jpg      -> public/assets/images/products/a.jpg
  //   browser URL                        -> /assets/images/products/a.jpg
  // This matches the template helper: asset('images/products/a.jpg').
  return buildPublicAssetUrl(objectPath, PRODUCT_UPLOAD_URL_PREFIX);
}

function internalStorageUrl(objectPath) {
  // Useful for diagnostics/backward compatibility only. This URL may not be
  // publicly served when the app exposes linked assets through /assets/images.
  return buildPublicAssetUrl(objectPath, PRODUCT_STORAGE_URL_PREFIX);
}

function streamFromBuffer(buffer) {
  return Readable.from([buffer]);
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function requestUserId(req) {
  return String(req?.user?.id || req?.user?._id || req?.authUser?.id || req?.authUser?._id || 'admin');
}

function normalizeVariants(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      option: String(item?.option || item?.name || '').trim().toLowerCase(),
      value: String(item?.value || '').trim(),
    }))
    .filter((item) => item.option && item.value)
    .slice(0, 50);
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
        fail(Object.assign(new Error('Image upload is too large.'), { statusCode: 413 }));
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

    if (part.length >= 2 && part[0] === 45 && part[1] === 45) break; // --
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
      contentType: String(headers['content-type'] || 'application/octet-stream').toLowerCase(),
      buffer: content,
    };
  }

  return null;
}

function queryParam(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];

  try {
    const rawUrl = req?.url || req?.raw?.url || '';
    const url = new URL(rawUrl, 'http://rawnode.local');
    const value = url.searchParams.get(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.raw?.params?.[key] ?? req?.param?.(key);
}

function plainModel(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  return model;
}

function modelValue(model, key, fallback = null) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }
  const value = model[key];
  return value === undefined ? fallback : value;
}

function modelId(model) {
  const id = modelValue(model, '_id', modelValue(model, 'id', null));
  return id == null ? '' : String(id);
}

function formatMoneyValue(value, currency = 'USD') {
  const amount = Number(value || 0);

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: String(currency || 'USD').toUpperCase(),
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function statusLabel(status) {
  switch (String(status || '').toLowerCase()) {
    case 'active':
      return 'Published';
    case 'archived':
      return 'Inactive';
    case 'draft':
    default:
      return 'Scheduled';
  }
}

function firstImageUrl(product) {
  const images = modelValue(product, 'images', []);
  if (!Array.isArray(images) || !images.length) return '';

  const first = images.find((image) => image && (image.url || image.location || image.path));
  if (!first) return '';

  const direct = first.url || first.location;
  if (direct) return String(direct);

  const pathValue = String(first.path || '').replace(/^\/+/, '');
  return pathValue ? `/storage/${pathValue}` : '';
}

async function productSummary() {
  const [total, active, draft, archived, outOfStock] = await Promise.all([
    Product.query().count(),
    Product.query().where('status', 'active').count(),
    Product.query().where('status', 'draft').count(),
    Product.query().where('status', 'archived').count(),
    Product.query().where('stock', '<=', 0).count(),
  ]);

  return { total, active, draft, archived, outOfStock };
}

async function categoryMapForProducts(products) {
  const ids = [];
  const seen = new Set();

  for (const product of products) {
    const categoryId = modelValue(product, 'category_id', null);
    if (!categoryId) continue;

    const key = String(categoryId);
    if (seen.has(key)) continue;

    seen.add(key);
    ids.push(categoryId);
  }

  if (!ids.length) return new Map();

  const categories = await Category.query().whereIn('_id', ids).get();
  const map = new Map();

  for (const category of categories) {
    map.set(modelId(category), categoryLabel(category) || 'Uncategorized');
  }

  return map;
}

function productDatatableRow(product, categoryMap) {
  const doc = plainModel(product) || {};
  const id = modelId(product);
  const categoryId = modelValue(product, 'category_id', null);
  const categoryName = categoryId ? categoryMap.get(String(categoryId)) : '';
  const quantity = Number(modelValue(product, 'stock', 0) || 0);
  const currency = modelValue(product, 'currency', 'USD');
  const metadata = modelValue(product, 'metadata', {}) || {};
  const status = String(modelValue(product, 'status', 'draft') || 'draft').toLowerCase();
  const inStock = quantity > 0;

  return {
    ...doc,
    id,
    product_name: modelValue(product, 'name', 'Untitled Product'),
    product_brand: metadata.vendor || categoryName || 'Mama Africa VIP',
    image: firstImageUrl(product),
    image_url: firstImageUrl(product),
    category: categoryName || metadata.collection || 'Uncategorized',
    category_id: categoryId ? String(categoryId) : '',
    stock: inStock ? 'in_stock' : 'out_of_stock',
    stock_label: inStock ? 'In Stock' : 'Out of Stock',
    in_stock: inStock,
    sku: modelValue(product, 'sku', ''),
    price: modelValue(product, 'displayPrice', null) || formatMoneyValue(modelValue(product, 'price', 0), currency),
    price_value: Number(modelValue(product, 'price', 0) || 0),
    qty: quantity,
    quantity,
    status,
    status_label: statusLabel(status),
    createdAt: modelValue(product, 'createdAt', null),
    updatedAt: modelValue(product, 'updatedAt', null),
  };
}

function productEditPayload(product) {
  if (!product) return null;

  const doc = plainModel(product) || {};
  const metadata = doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {};
  const price = Number(doc.price ?? 0);
  const compareAtPrice = doc.compareAtPrice === null || doc.compareAtPrice === undefined
    ? null
    : Number(doc.compareAtPrice);

  const hasDiscount = Number.isFinite(compareAtPrice) && compareAtPrice > price;

  return {
    ...doc,
    id: String(doc._id || doc.id || product.id || ''),
    _id: doc._id,
    name: doc.name || '',
    sku: doc.sku || '',
    barcode: metadata.barcode || doc.barcode || '',
    description: doc.description || '',
    price: Number.isFinite(price) ? price : 0,
    basePrice: hasDiscount ? compareAtPrice : price,
    discountedPrice: hasDiscount ? price : null,
    compareAtPrice: Number.isFinite(compareAtPrice) ? compareAtPrice : null,
    currency: doc.currency || 'USD',
    stock: Number(doc.stock || 0),
    status: doc.status || 'draft',
    category_id: doc.category_id ? String(doc.category_id) : '',
    vendor: metadata.vendor || '',
    collection: metadata.collection || '',
    chargeTax: metadata.chargeTax !== undefined ? !!metadata.chargeTax : true,
    productDate: metadata.productDate || '',
    productIdType: metadata.productIdType || '',
    productId: metadata.productId || '',
    variants: Array.isArray(metadata.variants) ? metadata.variants : [],
    identifiers: metadata.identifiers || {},
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    images: Array.isArray(doc.images) ? doc.images : [],
    metadata,
  };
}

function safeJsonForHtml(value) {
  return JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sameId(a, b) {
  if (a === undefined || a === null || b === undefined || b === null) return false;
  return String(a) === String(b);
}

function productIdFromRequest(req) {
  return (
    paramValue(req, 'id') ||
    req?.input?.('id', null) ||
    req?.input?.('productId', null) ||
    queryParam(req, 'id', null) ||
    queryParam(req, 'productId', null) ||
    null
  );
}

function existingProductId(product) {
  return product?.get?.('_id') ?? product?._id ?? product?.id ?? null;
}

function productPayloadFromBody(body, currentProduct = null) {
  const name = String(getBodyValue(body, 'name', 'productTitle') || '').trim();
  const sku = String(getBodyValue(body, 'sku', 'productSku') || '').trim();
  const basePrice = numberOrNull(getBodyValue(body, 'basePrice', 'productPrice', 'price'));
  const discountedPrice = numberOrNull(getBodyValue(body, 'discountedPrice', 'productDiscountedPrice'));

  const finalPrice = discountedPrice !== null ? discountedPrice : basePrice;
  const compareAtPrice = discountedPrice !== null ? basePrice : null;
  const currentMetadata = currentProduct?.get?.('metadata') || {};

  return {
    name,
    sku,
    basePrice,
    discountedPrice,
    finalPrice,
    compareAtPrice,
    data: {
      name,
      sku,
      description: String(getBodyValue(body, 'description', 'productDescription') || '').trim(),
      price: finalPrice,
      compareAtPrice,
      currency: String(getBodyValue(body, 'currency') || currentProduct?.get?.('currency') || 'USD').trim().toUpperCase(),
      stock: numberOrNull(getBodyValue(body, 'stock', 'quantity')) ?? 0,
      status: normalizeStatus(getBodyValue(body, 'status', 'productStatus'), 'draft'),
      featured: booleanValue(getBodyValue(body, 'featured'), currentProduct?.get?.('featured') || false),
      tags: normalizeTags(getBodyValue(body, 'tags', 'productTags', 'ecommerce-product-tags')),
      images: Array.isArray(body.images) ? body.images : (currentProduct?.get?.('images') || []),
      metadata: {
        ...currentMetadata,
        barcode: String(getBodyValue(body, 'barcode', 'productBarcode') || '').trim(),
        vendor: String(getBodyValue(body, 'vendor') || '').trim(),
        collection: String(getBodyValue(body, 'collection') || '').trim(),
        chargeTax: booleanValue(getBodyValue(body, 'chargeTax', 'taxable'), true),
        productDate: String(getBodyValue(body, 'productDate') || '').trim(),
        productIdType: String(getBodyValue(body, 'productIdType') || '').trim(),
        productId: String(getBodyValue(body, 'productId') || '').trim(),
        variants: normalizeVariants(getBodyValue(body, 'variants') || body?.metadata?.variants),
        identifiers: {
          ...(currentMetadata.identifiers || {}),
          ...(body?.identifiers || body?.metadata?.identifiers || {}),
        },
        source: currentProduct ? 'admin-product-edit-view' : 'admin-product-add-view',
      },
    },
  };
}

export class ProductController {
  static properties = ['storage', 'fs', 'app'];

  constructor(storage = null, fsEngine = null, app = null) {
    // Supports both DI styles: (storage, fs, app) and older (app).
    if (storage && typeof storage.resolve === 'function' && !app) {
      this.app = storage;
      this.storage = null;
      this.fs = null;
    } else {
      this.storage = storage;
      this.fs = fsEngine;
      this.app = app;
    }
  }

  resolveStorage() {
    if (this.storage && typeof this.storage.disk === 'function') return this.storage;

    try {
      const storage = this.app?.resolve?.('storage');
      if (storage && typeof storage.disk === 'function') return storage;
    } catch {}

    return null;
  }

  async writeProductImage(file, req) {
    const storedName = buildStoredImageName(file.filename);
    const objectPath = joinObjectPath(PRODUCT_UPLOAD_PREFIX, storedName);
    const publicUrl = publicStorageUrl(objectPath);
    const storageUrl = internalStorageUrl(objectPath);
    const metadata = {
      originalName: file.filename,
      storedName,
      kind: 'product-image',
      source: 'admin-products-create-edit',
    };

    const storage = this.resolveStorage();

    if (storage) {
      const disk = storage.disk(PRODUCT_UPLOAD_DISK);
      const uri = typeof disk.uri === 'function' ? disk.uri(objectPath) : `${PRODUCT_UPLOAD_DISK}://${objectPath}`;
      const result = await disk.put(
        objectPath,
        streamFromBuffer(file.buffer),
        {
          contentType: file.contentType,
          maxBytes: MAX_IMAGE_BYTES,
          metadata,
          attrs: { area: 'admin', kind: 'product-image' },
          authContext: { userId: requestUserId(req), role: req?.user?.role || 'admin' },
        }
      );

      return { storedName, objectPath, publicUrl, storageUrl, uri, result };
    }

    // Fallback: direct local write into public/storage/products.
    await fs.mkdir(PRODUCT_UPLOAD_DIR, { recursive: true });
    const diskPath = path.join(PRODUCT_UPLOAD_DIR, storedName);
    await fs.writeFile(diskPath, file.buffer);

    return {
      storedName,
      objectPath,
      publicUrl,
      storageUrl,
      uri: `local://${PRODUCT_UPLOAD_DISK}/${objectPath}`,
      result: { size: file.buffer.length, metadata },
    };
  }


  async index(req, res) {
    return res.render('app-ecommerce-product-list');
  }

  async datatable(req, res) {
    try {
      const status = String(queryParam(req, 'status', '') || '').trim().toLowerCase();
      const category = String(queryParam(req, 'category', '') || '').trim();
      const stock = String(queryParam(req, 'stock', '') || '').trim().toLowerCase();
      const search = String(queryParam(req, 'search', '') || '').trim();

      let query = Product.query().latest('createdAt');

      if (status) query = query.where('status', normalizeStatus(status, status));
      if (stock === 'in_stock' || stock === 'in-stock') query = query.where('stock', '>', 0);
      if (stock === 'out_of_stock' || stock === 'out-of-stock') query = query.where('stock', '<=', 0);
      if (search) query = query.where('name', 'like', `%${search}%`);

      const products = await query.get();
      const categoryMap = await categoryMapForProducts(products);
      let rows = products.map((product) => productDatatableRow(product, categoryMap));

      if (category) {
        const needle = category.toLowerCase();
        rows = rows.filter((row) => String(row.category || '').toLowerCase() === needle);
      }

      const summary = await productSummary();

      return res.json({
        data: rows,
        recordsTotal: rows.length,
        recordsFiltered: rows.length,
        summary,
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not load products.',
      });
    }
  }

  async destroy(req, res) {
    try {
      const id = paramValue(req, 'id');
      const product = await Product.find(id);

      if (!product) {
        return res.status(404).json({ ok: false, message: 'Product not found.' });
      }

      await product.delete();

      return res.json({
        ok: true,
        deleted: true,
        soft: true,
        id,
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not delete product.',
      });
    }
  }

  async toggleStock(req, res) {
    try {
      const id = paramValue(req, 'id');
      const body = req.body || Object.create(null);
      const inStock = booleanValue(body.inStock ?? body.in_stock ?? body.stock, true);
      const product = await Product.find(id);

      if (!product) {
        return res.status(404).json({ ok: false, message: 'Product not found.' });
      }

      const currentStock = Number(product.get('stock') || 0);
      product.set('stock', inStock ? Math.max(currentStock, 1) : 0);

      await product.save();

      return res.json({
        ok: true,
        product: product.toJSON(),
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not update product stock.',
      });
    }
  }

  async create(req, res) {
    const categories = await Category
      .active()
      .select('name slug')
      .orderBy('name', 'asc')
      .get();

    const id = productIdFromRequest(req);
    let product = null;
    let productPayload = null;

    if (id) {
      product = await Product.find(id);

      if (!product) {
        return res.status(404).render('error', {
          message: 'Product not found',
        });
      }

      productPayload = productEditPayload(product);
    }

    return res.render('app-ecommerce-product-add', {
      categories,
      categoryOptionsHtml: buildCategoryOptionsHtml(categories),
      product: productPayload || {},
      productId: productPayload?.id || null,
      productJson: safeJsonForHtml(productPayload),
      productMode: productPayload ? 'edit' : 'create',
    });
  }

  async store(req, res) {
    try {
      const body = req.body || Object.create(null);
      const payload = productPayloadFromBody(body);
      const { name, sku, basePrice, data } = payload;

      if (!name) return res.status(422).json({ ok: false, message: 'Product name is required.', errors: { name: 'Product name is required.' } });
      if (!sku) return res.status(422).json({ ok: false, message: 'Product SKU is required.', errors: { sku: 'SKU is required.' } });
      if (basePrice === null) return res.status(422).json({ ok: false, message: 'Base price is required.', errors: { price: 'Base price is required.' } });

      const existing = await Product.bySku(sku);
      if (existing) {
        return res.status(409).json({
          ok: false,
          message: `A product with SKU '${sku}' already exists.`,
          errors: { sku: 'SKU already exists.' },
        });
      }

      data.category_id = await this.resolveCategoryId(getBodyValue(body, 'category_id', 'categoryId', 'category'));

      const product = await Product.create(data);

      return res.status(201).json({
        ok: true,
        mode: 'create',
        message: 'Product created successfully.',
        product: product.toJSON(),
        redirect: `/app-ecommerce-product-add?id=${product.id}`,
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not create product.',
      });
    }
  }

  async show(req, res) {
    try {
      const id = productIdFromRequest(req);
      const product = await Product.find(id);

      if (!product) {
        return res.status(404).json({ ok: false, message: 'Product not found.' });
      }

      return res.json({
        ok: true,
        product: productEditPayload(product),
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not load product.',
      });
    }
  }

  async update(req, res) {
    try {
      const id = productIdFromRequest(req);
      const product = await Product.find(id);

      if (!product) {
        return res.status(404).json({ ok: false, message: 'Product not found.' });
      }

      const body = req.body || Object.create(null);
      const payload = productPayloadFromBody(body, product);
      const { name, sku, basePrice, data } = payload;

      if (!name) return res.status(422).json({ ok: false, message: 'Product name is required.', errors: { name: 'Product name is required.' } });
      if (!sku) return res.status(422).json({ ok: false, message: 'SKU is required.', errors: { sku: 'SKU is required.' } });
      if (basePrice === null) return res.status(422).json({ ok: false, message: 'Base price is required.', errors: { price: 'Base price is required.' } });

      const existing = await Product.bySku(sku);
      if (existing && !sameId(existingProductId(existing), existingProductId(product))) {
        return res.status(409).json({
          ok: false,
          message: `A different product already uses SKU '${sku}'.`,
          errors: { sku: 'SKU already exists.' },
        });
      }

      data.category_id = await this.resolveCategoryId(getBodyValue(body, 'category_id', 'categoryId', 'category'));

      product.fill(data);
      await product.save();

      return res.json({
        ok: true,
        mode: 'edit',
        message: 'Product updated successfully.',
        product: product.toJSON(),
        redirect: `/app-ecommerce-product-add?id=${product.id}`,
      });
    } catch (err) {
      return res.status(err?.statusCode || 500).json({
        ok: false,
        message: err?.message || 'Could not update product.',
      });
    }
  }

  async storeMedia(req, res) {
    try {
      const raw = req.raw || req;
      const contentType = String(req.header?.('content-type', '') || raw.headers?.['content-type'] || '');
      const boundary = multipartBoundary(contentType);

      if (!boundary) {
        return res.status(400).json({ ok: false, message: 'Invalid multipart upload: missing boundary.' });
      }

      const body = await readRequestBuffer(raw, MAX_IMAGE_BYTES);
      const file = parseSingleMultipartFile(body, boundary, 'file');

      if (!file) return res.status(422).json({ ok: false, message: 'No image file was uploaded.' });
      if (!ALLOWED_IMAGE_TYPES.has(file.contentType)) {
        return res.status(415).json({ ok: false, message: 'Only JPG, PNG, GIF, and WEBP images are allowed.' });
      }

      const ext = path.extname(file.filename).toLowerCase() || '.jpg';
      if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
        return res.status(415).json({ ok: false, message: 'Unsupported image extension.' });
      }

      const written = await this.writeProductImage(file, req);
      const size = Number(written?.result?.metadata?.size ?? written?.result?.size ?? file.buffer.length) || file.buffer.length;
      const upload = {
        ok: true,
        uploaded: true,
        message: 'Image uploaded successfully.',
        filename: written.storedName,
        originalName: file.filename,
        disk: PRODUCT_UPLOAD_DISK,
        path: written.objectPath,
        uri: written.uri,
        url: written.publicUrl,
        location: written.publicUrl,
        publicUrl: written.publicUrl,
        assetUrl: written.publicUrl,
        storageUrl: written.storageUrl,
        size,
        contentType: file.contentType,
      };

      res.header?.('Location', written.publicUrl);
      res.header?.('X-File-Url', written.publicUrl);

      return res.status(201).json({
        ...upload,
        data: upload,
        file: upload,
        image: upload,
        files: [upload],
      });
    } catch (err) {
      return res.status(responseStatus(err)).json({
        ok: false,
        message: err?.message || 'Image upload failed.',
        code: err?.code || undefined,
      });
    }
  }

  async resolveCategoryId(value) {
    if (!value) return null;

    const asObjectId = objectIdFrom(value);
    if (asObjectId) return asObjectId;

    const name = String(value || '').trim();
    if (!name) return null;

    const slug = Category.slugify(name);
    let category = await Category.bySlug(slug);

    if (!category) {
      category = await Category.create({
        name,
        slug,
        description: '',
        active: true,
      });
    }

    return category.get('_id');
  }
}