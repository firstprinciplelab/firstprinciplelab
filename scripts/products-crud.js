// scripts/products-crud.js

import { Product } from '../app/Models/Product.js';
import { Category } from '../app/Models/Category.js';

const DB_NAME =
  process.env.DB_NAME ||
  process.env.MONGO_DATABASE ||
  process.env.MONGO_DB_NAME ||
  'mama_africa_vip';

const MONGO_URL =
  process.env.MONGO_URL ||
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27017';

function plain(value) {
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value.toJSON === 'function') return value.toJSON();
  return value;
}

function log(label, value) {
  console.log(`\n${label}`);
  console.dir(plain(value), { depth: 12, colors: true });
}

async function ensureCategory() {
  const existing = await Category.bySlug('laptops');

  if (existing) return existing;

  return Category.create({
    name: 'Laptops',
    description: 'Portable computers and accessories',
  });
}

async function main() {
  await Product.use(DB_NAME, MONGO_URL, {
    minPoolSize: 1,
    maxPoolSize: 10,
  }).ready();

  // Product.use() owns the client and sets the global ORM DB. This line makes
  // the category model's DB intent explicit without opening a second client.
  Category.useDatabase(DB_NAME);

  console.log(`[RawMongo] Connected to ${DB_NAME}`);

  const category = await ensureCategory();
  log('Category', category);

  const token = Date.now().toString(36).toUpperCase();
  const sku = `RAWBOOK-${token}`;

  const product = await Product.create({
    name: `RawBook Pro 14 ${token}`,
    sku,
    description: 'A fast developer laptop.',
    price: '1499.99',
    compareAtPrice: '1699.99',
    currency: 'usd',
    stock: '25',
    status: 'active',
    featured: true,
    category_id: category.get('_id'),
    tags: ['Laptop', 'developer', 'rawnode', 'developer'],
    images: [
      {
        url: 'https://example.test/products/rawbook-pro-14.png',
        alt: 'RawBook Pro 14',
      },
    ],
    metadata: {
      cpu: 'RawChip X1',
      ram: '32GB',
    },
  });

  log('Created product', product);

  const found = await Product.find(product.id);
  if (!found) throw new Error(`Product ${product.id} was not found after create().`);
  log('Found by ID', found);

  const bySku = await Product.bySku(sku);
  log('Found by SKU', bySku);

  const activeProducts = await Product
    .active()
    .where('price', '<=', 2000)
    .whereIn('tags', ['developer', 'laptop'])
    .latest('createdAt')
    .take(10)
    .get();

  log('Active products <= $2,000', activeProducts);

  const productCategory = await found.category().first();
  log('Product category via belongsTo()', productCategory);

  const categoryProducts = await category.products().where('sku', sku).get();
  log('Category products via hasMany()', categoryProducts);

  const populated = await Product
    .query()
    .where('_id', found.id)
    .populate({
      path: 'category',
      model: Category,
      localField: 'category_id',
      foreignField: '_id',
      as: 'category',
      justOne: true,
      select: 'name slug active',
    })
    .first();

  log('Populated product', populated);

  found
    .set('price', 1399.99)
    .set('compareAtPrice', 1599.99)
    .addTag('sale')
    .adjustStock(5)
    .unmarkFeatured();

  await found.save();
  log('Updated product', found);

  await Product
    .query()
    .where('category_id', category.get('_id'))
    .where('status', 'draft')
    .update({ status: 'active' });

  const page = await Product
    .active()
    .select('name slug sku price currency stock status createdAt')
    .latest('createdAt')
    .paginate(15, 1);

  log('Paginated active products', {
    meta: page.meta,
    data: page.data,
  });

  const leanProducts = await Product
    .active()
    .select('name sku price currency')
    .lean()
    .take(5)
    .get();

  log('Lean active products', leanProducts);

  //await found.delete();

  const afterDelete = await Product.find(found.id);
  log('After soft delete, normal find()', afterDelete);

  const trashed = await Product.query().onlyTrashed().find(found.id);
  if (!trashed) throw new Error(`Soft-deleted product ${found.id} was not found.`);
  log('Only trashed product', trashed);

  await trashed.restore();

  const restored = await Product.find(found.id);
  if (!restored) throw new Error(`Restored product ${found.id} was not found.`);
  log('Restored product', restored);

  await restored.forceDelete();

  const gone = await Product.query().withTrashed().find(found.id);
  log('After force delete', gone);
}

try {
  await main();
} catch (err) {
  console.error('\n[products-crud] Failed:', err);
  process.exitCode = 1;
} finally {
  await Product.closeConnection();
}