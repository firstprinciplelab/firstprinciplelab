// app/Services/POS/OrderPlacementService.js

import { ObjectId } from '#rawmongo';
import { Product } from '#models/Product.js';
import { Order } from '#models/Order.js';

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function money(value) {
  return Math.round((toNumber(value, 0) + Number.EPSILON) * 100) / 100;
}

function clean(value) {
  return String(value ?? '').trim();
}

function bodyValue(body, ...keys) {
  for (const key of keys) {
    if (body && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function objectIdFrom(value) {
  if (!value) return null;
  if (value && typeof value === 'object' && value._bsontype === 'ObjectId') return value;

  const s = String(value).trim();
  if (!s) return null;

  return ObjectId.isValid(s) ? new ObjectId(s) : null;
}

function productId(product) {
  const id = product?.get?.('_id') ?? product?._id ?? product?.id;
  return id == null ? '' : String(id);
}

function modelValue(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }
  return model[key] === undefined ? fallback : model[key];
}

function normalizeImageUrl(value) {
  const raw = clean(value);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/assets/images/')) return raw;
  if (raw.startsWith('/storage/')) return `/assets/images/${raw.slice('/storage/'.length)}`;
  const cleanPath = raw.replace(/^\/+/, '');
  if (cleanPath.startsWith('storage/')) return `/assets/images/${cleanPath.slice('storage/'.length)}`;
  if (cleanPath.startsWith('assets/images/')) return `/${cleanPath}`;
  return raw.startsWith('/') ? raw : `/assets/images/${cleanPath}`;
}

function firstImageUrl(product) {
  const images = modelValue(product, 'images', []);
  if (!Array.isArray(images) || images.length === 0) return '';

  const first = images.find((image) => image && (image.url || image.location || image.assetUrl || image.path));
  if (!first) return '';

  if (first.url || first.location || first.assetUrl) {
    return normalizeImageUrl(first.url || first.location || first.assetUrl);
  }

  const path = String(first.path || '').replace(/^\/+/, '');
  return path ? `/assets/images/${path}` : '';
}

function compactOrderItems(rawItems) {
  const items = Array.isArray(rawItems) ? rawItems : [];
  const map = new Map();

  for (const raw of items) {
    const id = objectIdFrom(raw?.product_id ?? raw?.productId ?? raw?.id);
    const quantity = Math.floor(toNumber(raw?.quantity ?? raw?.qty, 0));

    if (!id || quantity <= 0) continue;

    const key = String(id);
    const existing = map.get(key) || { productId: id, quantity: 0 };
    existing.quantity += quantity;
    map.set(key, existing);
  }

  return [...map.values()];
}

function normalizePaymentType(value) {
  const v = String(value || 'paid_in_full').trim().toLowerCase();
  if (v === 'full' || v === 'paid' || v === 'paid_in_full') return 'paid_in_full';
  if (v === 'partial') return 'partial';
  if (v === 'unpaid' || v === 'credit') return 'unpaid';
  return 'paid_in_full';
}

function normalizePaymentMethod(value) {
  const v = String(value || 'cash').trim().toLowerCase();
  if (['cash', 'momo', 'card', 'bank', 'other'].includes(v)) return v;
  return 'cash';
}

function actorId(actor = null, req = null) {
  return clean(
    actor?.id ||
    actor?._id ||
    actor?.sub ||
    req?.user?.id ||
    req?.user?._id ||
    req?.authUser?.id ||
    req?.authUser?._id ||
    req?.session?.get?.('user_id') ||
    req?.session?.get?.('auth.user_id') ||
    req?.session?.user_id ||
    ''
  );
}

function actorName(actor = null, req = null) {
  const user = actor || req?.user || req?.authUser || null;
  const direct = user?.name || user?.fullName || user?.full_name;
  if (direct) return clean(direct);

  const first = user?.first_name || user?.firstName || '';
  const last = user?.last_name || user?.lastName || '';
  const full = `${first} ${last}`.trim();

  return full || user?.email || actorId(actor, req) || 'Employee';
}

function requestMeta(req = null, extra = {}) {
  return {
    userAgent: req?.headers?.['user-agent'] || extra.userAgent || '',
    ip: req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || extra.ip || '',
    recordedAt: new Date(),
    ...extra,
  };
}

function paymentStatusFor(paymentType, amountPaid, total) {
  if (paymentType === 'unpaid') return 'unpaid';
  if (amountPaid >= total) return 'paid';
  if (amountPaid > 0) return 'partial';
  return 'unpaid';
}

function statusCode(err, fallback = 500) {
  const code = Number(err?.statusCode || err?.status);
  return Number.isInteger(code) && code >= 400 && code <= 599 ? code : fallback;
}

export class OrderPlacementService {
  static statusCode(error, fallback = 500) {
    return statusCode(error, fallback);
  }

  static productOption(product) {
    const price = toNumber(modelValue(product, 'price', 0), 0);
    const currency = String(modelValue(product, 'currency', 'RWF') || 'RWF').toUpperCase();

    return {
      id: productId(product),
      name: modelValue(product, 'name', 'Untitled Product'),
      sku: modelValue(product, 'sku', ''),
      price,
      currency,
      stock: toNumber(modelValue(product, 'stock', 0), 0),
      status: modelValue(product, 'status', 'draft'),
      image: firstImageUrl(product),
    };
  }

  async loadProducts({ search = '', includeOutOfStock = false, limit = 500 } = {}) {
    let query = Product.active().latest('createdAt');
    if (!includeOutOfStock) query = query.where('stock', '>', 0);
    if (search) query = query.where('name', 'like', `%${clean(search)}%`);

    const products = await query.take(limit).get();
    return products.map(OrderPlacementService.productOption);
  }

  async placeOrder({ payload = {}, req = null, actor = null, meta = {} } = {}) {
    const decremented = [];

    try {
      const rawItems = bodyValue(payload, 'items', 'line_items', 'products');
      const items = compactOrderItems(rawItems);

      if (!items.length) {
        throw Object.assign(new Error('Select at least one product and quantity.'), {
          statusCode: 422,
          errors: { items: 'Select at least one product.' },
        });
      }

      const productMap = new Map();
      for (const item of items) {
        const product = await Product.find(item.productId);
        if (!product) {
          throw Object.assign(new Error(`Product ${item.productId} was not found.`), { statusCode: 422 });
        }

        productMap.set(String(item.productId), product);
      }

      const currencies = new Set();
      const lineItems = [];

      for (const item of items) {
        const product = productMap.get(String(item.productId));
        const status = String(modelValue(product, 'status', 'draft')).toLowerCase();
        const available = toNumber(modelValue(product, 'stock', 0), 0);

        if (status !== 'active') {
          throw Object.assign(new Error(`${modelValue(product, 'name', 'Product')} is not available for sale.`), {
            statusCode: 422,
          });
        }

        if (available < item.quantity) {
          throw Object.assign(new Error(`${modelValue(product, 'name', 'Product')} has only ${available} in stock.`), {
            statusCode: 409,
            code: 'INSUFFICIENT_STOCK',
            product_id: String(item.productId),
            available,
            requested: item.quantity,
          });
        }

        const unitPrice = money(modelValue(product, 'price', 0));
        const currency = String(modelValue(product, 'currency', 'RWF') || 'RWF').toUpperCase();
        currencies.add(currency);

        lineItems.push({
          product_id: item.productId,
          product_name: modelValue(product, 'name', 'Untitled Product'),
          sku: modelValue(product, 'sku', ''),
          quantity: item.quantity,
          unit_price: unitPrice,
          line_total: money(unitPrice * item.quantity),
          currency,
          product_snapshot: {
            id: String(item.productId),
            name: modelValue(product, 'name', ''),
            sku: modelValue(product, 'sku', ''),
            price: unitPrice,
            currency,
            image: firstImageUrl(product),
          },
        });
      }

      if (currencies.size > 1) {
        throw Object.assign(new Error('All products in one order must use the same currency.'), {
          statusCode: 422,
          currencies: [...currencies],
        });
      }

      const currency = [...currencies][0] || 'RWF';
      const subtotal = money(lineItems.reduce((sum, item) => sum + item.line_total, 0));
      const discountAmount = Math.min(subtotal, Math.max(0, money(bodyValue(payload, 'discount_amount', 'discount') || 0)));
      const taxAmount = Math.max(0, money(bodyValue(payload, 'tax_amount', 'tax') || 0));
      const total = money(subtotal - discountAmount + taxAmount);
      const paymentType = normalizePaymentType(bodyValue(payload, 'payment_type', 'paymentType'));
      const paymentMethod = normalizePaymentMethod(bodyValue(payload, 'payment_method', 'paymentMethod'));
      const amountPaid = paymentType === 'paid_in_full'
        ? total
        : Math.min(total, Math.max(0, money(bodyValue(payload, 'amount_paid', 'amountPaid') || 0)));

      for (const item of lineItems) {
        const result = await Product.updateOne(
          { _id: item.product_id, stock: { $gte: item.quantity }, status: 'active' },
          {
            $inc: { stock: -item.quantity },
            $set: { updatedAt: new Date() },
          }
        );

        if (!result?.matchedCount) {
          throw Object.assign(new Error(`${item.product_name} stock changed while placing the order. Try again.`), {
            statusCode: 409,
            code: 'STOCK_CHANGED',
          });
        }

        decremented.push({ product_id: item.product_id, quantity: item.quantity });
      }

      const order = await Order.create({
        order_number: Order.nextNumber('MAV'),
        source: clean(bodyValue(payload, 'source')) || 'pos',
        order_type: String(bodyValue(payload, 'order_type', 'orderType') || 'sale').toLowerCase(),
        status: 'completed',
        employee_id: actorId(actor, req),
        employee_name: actorName(actor, req),
        customer_name: clean(bodyValue(payload, 'customer_name', 'customerName')),
        customer_phone: clean(bodyValue(payload, 'customer_phone', 'customerPhone')),
        table_number: clean(bodyValue(payload, 'table_number', 'tableNumber')),
        currency,
        line_items: lineItems,
        subtotal,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total,
        payment_type: paymentType,
        payment_status: paymentStatusFor(paymentType, amountPaid, total),
        payment_method: paymentMethod,
        amount_paid: amountPaid,
        balance_due: Math.max(0, money(total - amountPaid)),
        notes: clean(bodyValue(payload, 'notes')),
        metadata: requestMeta(req, meta),
      });

      return {
        ok: true,
        message: 'Order recorded successfully.',
        order,
        redirect: `/app-ecommerce-order-list?created=${encodeURIComponent(order.id || String(order.get('_id')))}`,
      };
    } catch (err) {
      if (decremented.length) {
        await Promise.allSettled(
          decremented.map((item) =>
            Product.updateOne(
              { _id: item.product_id },
              { $inc: { stock: item.quantity }, $set: { updatedAt: new Date() } }
            )
          )
        );
      }

      throw err;
    }
  }
}

export default OrderPlacementService;