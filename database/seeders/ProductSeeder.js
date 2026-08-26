// database/seeders/ProductSeeder.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();
import { createFaker } from '#faker';
import { Product } from '#models/Product.js';
import { Category } from '#models/Category.js';
import { ecommerceProductPayload } from '../factories/EcommerceProductFactory.js';

const DEFAULT_CATEGORIES = Object.freeze([
  ['Electronics', 'Phones, laptops, tablets, headphones, and smart devices.'],
  ['Smart Home', 'Connected devices and home automation products.'],
  ['Fashion', 'Clothing, accessories, and everyday style essentials.'],
  ['Shoes', 'Running shoes, sneakers, sandals, and formal footwear.'],
  ['Watches', 'Smart watches, luxury watches, and accessories.'],
  ['Home Decor', 'Wall clocks, lamps, bedding, kitchen, and living-room goods.'],
  ['Beauty', 'Skincare, grooming, fragrance, and wellness products.'],
  ['Sports', 'Fitness gear, activewear, and outdoor equipment.'],
  ['Grocery', 'Pantry, beverages, snacks, and household staples.'],
  ['Books', 'Books, journals, learning materials, and stationery.'],
]);

const TRUE = new Set(['1', 'true', 'yes', 'on']);

function env(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim();
}

function int(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;
  return TRUE.has(String(value).trim().toLowerCase());
}

function sleepImmediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

function categoryDocToSeedCategory(category) {
  return {
    id: category.get?.('_id') ?? category._id ?? category.id,
    _id: category.get?.('_id') ?? category._id ?? category.id,
    name: category.get?.('name') ?? category.name,
    slug: category.get?.('slug') ?? category.slug,
  };
}

async function ensureCategory(name, description = '') {
  const slug = Category.slugify(name);
  let category = await Category.bySlug(slug);

  if (category) return { category, created: false };

  category = await Category.create({
    name,
    slug,
    description,
    active: true,
  });

  return { category, created: true };
}

export async function seedProducts(options = {}) {
  const count = int(options.count ?? env('PRODUCT_SEED_COUNT'), 50, 1, 100_000);
  const chunkSize = int(options.chunkSize ?? env('PRODUCT_SEED_CHUNK'), 25, 1, 5_000);
  const seed = String(options.seed ?? env('PRODUCT_SEED') ?? env('FAKER_SEED') ?? 'mama-africa-products');
  const locale = String(options.locale ?? env('FAKER_LOCALE') ?? 'en');
  const updateExisting = bool(options.updateExisting ?? env('PRODUCT_SEED_UPDATE'), false);
  const dryRun = bool(options.dryRun ?? options.dry ?? env('PRODUCT_SEED_DRY_RUN'), false);
  const imagePrefix = String(options.imagePrefix ?? env('PRODUCT_SEED_IMAGE_PREFIX') ?? '/assets/img/ecommerce-images');
  const skuPrefix = String(options.skuPrefix ?? env('PRODUCT_SEED_SKU_PREFIX') ?? 'MAV');

  const faker = createFaker({
    seed,
    locale,
    mode: env('FAKER_MODE') || (seed ? 'deterministic' : 'secure'),
  });

  const stats = {
    ok: true,
    seed,
    locale,
    dryRun,
    countRequested: count,
    categoryCreated: 0,
    categoryExisting: 0,
    productCreated: 0,
    productUpdated: 0,
    productSkipped: 0,
    chunks: 0,
    startedAt: new Date().toISOString(),
    elapsedMs: 0,
  };

  const started = Date.now();

  try {
    const categories = [];

    for (const [name, description] of DEFAULT_CATEGORIES) {
      const result = await ensureCategory(name, description);
      if (result.created) stats.categoryCreated++;
      else stats.categoryExisting++;
      categories.push(categoryDocToSeedCategory(result.category));
    }

    for (let start = 0; start < count; start += chunkSize) {
      const end = Math.min(count, start + chunkSize);
      stats.chunks++;

      for (let index = start; index < end; index++) {
        const payload = ecommerceProductPayload(faker, index, {
          categories,
          imagePrefix,
          skuPrefix,
          seed,
        });

        const existing = await Product.bySku(payload.sku);

        if (dryRun) {
          if (existing) stats.productSkipped++;
          else stats.productCreated++;
          continue;
        }

        if (existing) {
          if (!updateExisting) {
            stats.productSkipped++;
            continue;
          }

          existing.fill(payload);
          await existing.save();
          stats.productUpdated++;
          continue;
        }

        await Product.create(payload);
        stats.productCreated++;
      }

      if (end < count) await sleepImmediate();
    }

    stats.elapsedMs = Date.now() - started;
    return stats;
  } finally {
    faker.close?.();
  }
}

export default seedProducts;