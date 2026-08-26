// app/Http/Controllers/Admin/SalesController.js

import { Order } from '#models/Order.js';
import { OrderPlacementService } from '../../../Services/POS/OrderPlacementService.js';

function clean(value) {
  return String(value ?? '').trim();
}

function paramValue(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
}

function queryParam(req, key, fallback = undefined) {
  return req?.query?.[key] ?? fallback;
}

function modelValue(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }
  return model[key] === undefined ? fallback : model[key];
}

function currentUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

function statusCode(err, fallback = 500) {
  return OrderPlacementService.statusCode(err, fallback);
}

export class SalesController {
  constructor(orderPlacement = null) {
    this.orderPlacement = orderPlacement || new OrderPlacementService();
  }

  async create(req, res) {
    return res.render('app-sales-create', {
      user: currentUser(req),
    });
  }

  async products(req, res) {
    try {
      const search = clean(queryParam(req, 'search', '') || '');
      const includeOutOfStock = ['1', 'true', 'yes'].includes(
        String(queryParam(req, 'include_out_of_stock', '') || '').toLowerCase()
      );

      const products = await this.orderPlacement.loadProducts({
        search,
        includeOutOfStock,
        limit: 500,
      });

      return res.json({
        ok: true,
        data: products,
      });
    } catch (err) {
      return res.status(statusCode(err)).json({
        ok: false,
        message: err?.message || 'Could not load sale products.',
      });
    }
  }

  async show(req, res) {
    try {
      const id = paramValue(req, 'id');
      const order = await Order.find(id);

      if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

      return res.json({ ok: true, order: order.toJSON() });
    } catch (err) {
      return res.status(statusCode(err)).json({
        ok: false,
        message: err?.message || 'Could not load order.',
      });
    }
  }

  async store(req, res) {
    try {
      const result = await this.orderPlacement.placeOrder({
        payload: req.body || Object.create(null),
        req,
        actor: currentUser(req),
      });

      return res.status(201).json({
        ok: true,
        message: result.message,
        order: result.order.toJSON(),
        redirect: result.redirect,
      });
    } catch (err) {
      return res.status(statusCode(err)).json({
        ok: false,
        code: err?.code || undefined,
        message: err?.message || 'Could not record order.',
        errors: err?.errors || undefined,
        product_id: err?.product_id || undefined,
        available: err?.available ?? undefined,
        requested: err?.requested ?? undefined,
      });
    }
  }
}

export default SalesController;