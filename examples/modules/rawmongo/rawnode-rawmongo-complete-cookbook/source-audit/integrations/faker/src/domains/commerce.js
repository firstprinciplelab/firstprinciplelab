'use strict';

import { pick, syntheticId } from './helpers.js';
import { slugify } from '../core/utils.js';

export function createCommerceDomain(faker) {
  const api = {
    productName() { return `${pick(faker, 'productAdjectives', 'Premium')} ${pick(faker, 'productNouns', 'Product')}`; },
    sku(options = {}) {
      const prefix = String(options.prefix || 'RN').toUpperCase();
      return `${prefix}-${faker.random.string(options.length ?? 8, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;
    },
    price(options = {}) { return faker.finance.amount({ min: options.min ?? 5, max: options.max ?? 2_000, decimals: 2 }); },
    product(options = {}) {
      const name = options.name || api.productName();
      const price = options.price ?? api.price(options);
      return {
        id: options.id || syntheticId('prod_test', faker.uuid()),
        sku: options.sku || api.sku(options),
        name,
        slug: options.slug || slugify(name),
        description: options.description || faker.lorem.paragraph(2),
        price,
        currency: options.currency || faker.finance.currencyCode(),
        color: options.color || pick(faker, 'colors', 'black'),
        inventory: options.inventory ?? faker.random.int(0, 1_000),
        active: options.active ?? faker.random.boolean(0.9),
        synthetic: true,
      };
    },
    lineItem(options = {}) {
      const product = options.product || api.product();
      const quantity = options.quantity ?? faker.random.int(1, 6);
      const unitPrice = options.unitPrice ?? product.price;
      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantity,
        unitPrice,
        total: Math.round(quantity * unitPrice * 100) / 100,
      };
    },
    cart(options = {}) {
      const count = options.itemCount ?? faker.random.int(1, 6);
      const items = options.items || Array.from({ length: count }, () => api.lineItem());
      const subtotal = Math.round(items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
      return {
        id: options.id || syntheticId('cart_test', faker.uuid()),
        items,
        subtotal,
        currency: options.currency || faker.finance.currencyCode(),
        itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
        synthetic: true,
      };
    },
    order(options = {}) {
      const cart = options.cart || api.cart(options);
      const shipping = options.shipping ?? faker.finance.amount({ min: 0, max: 30 });
      const tax = options.tax ?? Math.round(cart.subtotal * faker.random.float(0, 0.15, 4) * 100) / 100;
      return {
        id: options.id || syntheticId('ord_test', faker.uuid()),
        customer: options.customer || faker.profile.customer(),
        items: cart.items,
        subtotal: cart.subtotal,
        shipping,
        tax,
        total: Math.round((cart.subtotal + shipping + tax) * 100) / 100,
        currency: cart.currency,
        status: options.status || faker.random.choice(['pending', 'paid', 'fulfilled', 'cancelled']),
        createdAt: options.createdAt || faker.date.recent(60),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createCommerceDomain;
