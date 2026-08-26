// database/factories/EcommerceProductFactory.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const IMAGE_COUNT = 46;
const DEFAULT_IMAGE_PREFIX = '/assets/img/ecommerce-images';
const CURRENCIES = Object.freeze(['USD', 'EUR', 'GBP']);
const STATUSES = Object.freeze(['active', 'active', 'active', 'active', 'draft', 'archived']);
const TAG_POOL = Object.freeze([
  'premium',
  'new-arrival',
  'bestseller',
  'limited',
  'gift',
  'eco-friendly',
  'family',
  'travel',
  'office',
  'home',
  'fitness',
  'style',
]);
const VENDORS = Object.freeze([
  'Mama Africa VIP',
  'RawNode Market',
  'Afro Luxe Co.',
  'Kora Living',
  'Savanna Select',
  'Baobab Goods',
]);

function roundMoney(value) {
  const n = Number(value);
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function pick(faker, list) {
  return faker.random.choice(list);
}

function randomTags(faker, category, count = 4) {
  const base = [
    category?.slug || category?.name,
    ...Array.from({ length: count }, () => pick(faker, TAG_POOL)),
  ];

  return Array.from(new Set(base
    .map((tag) => String(tag || '').trim().toLowerCase())
    .filter(Boolean)));
}

function productImageUrl(index, prefix = DEFAULT_IMAGE_PREFIX) {
  const n = (index % IMAGE_COUNT) + 1;
  return `${String(prefix || DEFAULT_IMAGE_PREFIX).replace(/\/+$/, '')}/product-${n}.png`;
}

export function ecommerceProductPayload(faker, index, options = {}) {
  const categories = Array.isArray(options.categories) ? options.categories : [];
  const category = options.category || (categories.length ? pick(faker, categories) : null);
  const fake = faker.commerce.product({ prefix: options.skuPrefix || 'MAV' });

  const productNumber = Number(index || 0) + 1;
  const name = options.name || `${fake.name} ${String(productNumber).padStart(3, '0')}`;
  const sku = options.sku || `${String(options.skuPrefix || 'MAV').toUpperCase()}-${String(productNumber).padStart(5, '0')}-${faker.random.string(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;
  const price = roundMoney(options.price ?? fake.price ?? faker.commerce.price({ min: 8, max: 1200 }));
  const onSale = options.onSale ?? faker.random.boolean(0.42);
  const compareAtPrice = onSale ? roundMoney(price * faker.random.float(1.08, 1.55, 2)) : null;
  const status = options.status || pick(faker, STATUSES);
  const stock = options.stock ?? (status === 'archived' ? 0 : faker.random.int(0, 250));
  const imageUrl = options.imageUrl || productImageUrl(index, options.imagePrefix);

  return {
    name,
    sku,
    description: options.description || `<p>${fake.description || faker.lorem.paragraph(2)}</p>`,
    price,
    compareAtPrice,
    currency: options.currency || pick(faker, CURRENCIES),
    stock,
    status,
    featured: options.featured ?? faker.random.boolean(0.18),
    category_id: category?.id || category?._id || category?.get?.('_id') || null,
    tags: options.tags || randomTags(faker, category),
    images: [{ url: imageUrl, alt: name }],
    metadata: {
      vendor: options.vendor || pick(faker, VENDORS),
      collection: category?.name || 'General',
      color: fake.color || null,
      synthetic: true,
      syntheticSource: 'rawnode:faker:ecommerce',
      fakerSeed: options.seed || null,
      productIndex: index,
    },
  };
}

export function defineEcommerceProductFactory(faker, options = {}) {
  return faker.factory.define(
    options.name || 'EcommerceProduct',
    ({ faker: instance, index }) => ecommerceProductPayload(instance, index, options),
    { override: true }
  );
}