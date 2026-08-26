// app/Models/Product.js

import { Model, ObjectId } from '#rawmongo';
import { Category } from './Category.js';

const CURENCIES = [
  'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'CHF', 'CNY', 'HKD', 'NZD',
  'SEK', 'NOK', 'DKK', 'SGD', 'KRW', 'INR', 'BRL', 'MXN', 'ZAR', 'TRY',
  'AED', 'AFN', 'ALL', 'AMD', 'AOA', 'ARS', 'AWG', 'AZN', 'BAM', 'BBD',
  'BDT', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BSD', 'BTN', 'BWP', 'BYN',
  'BZD', 'CDF', 'CLP', 'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DOP',
  'DZD', 'EGP', 'ERN', 'ETB', 'FJD', 'FKP', 'GEL', 'GHS', 'GIP', 'GMD',
  'GNF', 'GTQ', 'GYD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'IQD', 'IRR',
  'ISK', 'JMD', 'JOD', 'KES', 'KGS', 'KHR', 'KMF', 'KPW', 'KWD', 'KYD',
  'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL', 'LYD', 'MAD', 'MDL', 'MGA',
  'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR', 'MVR', 'MWK', 'MYR', 'MZN',
  'NAD', 'NGN', 'NIO', 'NPR', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR',
  'PLN', 'PYG', 'QAR', 'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR',
  'SDG', 'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SVC', 'SYP', 'SZL',
  'THB', 'TJS', 'TMT', 'TND', 'TOP', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX',
  'UYU', 'UZS', 'VED', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XCG',
  'XOF', 'XPF', 'YER', 'ZAR', 'ZMW', 'ZWG',

  'BTC', 'ETH', 'USDT', 'USDC', 'BNB', 'XRP', 'SOL', 'TRX', 'DOGE', 'ADA',
  'LTC', 'BCH', 'XLM', 'LINK', 'DOT', 'AVAX', 'TON', 'SHIB', 'MATIC', 'POL',
  'UNI', 'AAVE', 'DAI', 'WBTC'
]

const ProductSchema = Object.freeze({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 160,
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  sku: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 3,
    maxlength: 64,
  },

  description: {
    type: String,
    trim: true,
    default: '',
  },

  price: {
    type: Number,
    required: true,
    min: 0,
  },

  compareAtPrice: {
    type: Number,
    min: 0,
    default: null,
  },

  // currency: {
  //   type: String,
  //   enum: CURENCIES, //|| ['USD', 'EUR', 'GBP' ],
  //   default: 'USD',
  //   uppercase: true,
  // },

    currency: {
    type: String,
    enum: CURENCIES, //|| ['USD', 'EUR', 'GBP' ]
    // enum: ['RWF', 'USD', 'EUR', 'GBP'],
    default: 'RWF',
    uppercase: true,
  },

  stock: {
    type: Number,
    default: 0,
    min: 0,
  },

  status: {
    type: String,
    enum: ['draft', 'active', 'archived'],
    default: 'draft',
  },

  featured: {
    type: Boolean,
    default: false,
  },

  tags: {
    type: Array,
    of: String,
    default: () => [],
  },

  images: {
    type: Array,
    of: {
      url: {
        type: String,
        required: true,
        trim: true,
      },
      alt: {
        type: String,
        trim: true,
        default: '',
      },
      filename: {
        type: String,
        trim: true,
        default: '',
      },
      path: {
        type: String,
        trim: true,
        default: '',
      },
      disk: {
        type: String,
        trim: true,
        default: '',
      },
      contentType: {
        type: String,
        trim: true,
        default: '',
      },
      size: {
        type: Number,
        default: 0,
      },
    },
    default: () => [],
  },

  category_id: {
    type: ObjectId,
    ref: Category,
    default: null,
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },

  deletedAt: {
    type: Date,
    default: null,
  },
});

export class Product extends Model {
  static schema = ProductSchema;

  static timestamps = true;
  static softDeletes = true;
  static strict = true;

  static createdAt = 'createdAt';
  static updatedAt = 'updatedAt';
  static deletedAt = 'deletedAt';

  static serializeVirtuals = true;

  static hidden = ['internalCost'];
  static appends = ['isInStock', 'isOnSale'];

  static get collectionName() {
    return 'products';
  }

  category() {
    return this.belongsTo(Category, 'category_id');
  }

  static active() {
    return this.query().where('status', 'active');
  }

  static drafts() {
    return this.query().where('status', 'draft');
  }

  static archived() {
    return this.query().where('status', 'archived');
  }

  static featured() {
    return this.active().where('featured', true);
  }

  static inStock() {
    return this.active().where('stock', '>', 0);
  }

  static forCategory(categoryOrId) {
    const id = categoryOrId?.get?.('_id') ?? categoryOrId?._id ?? categoryOrId;
    return this.query().where('category_id', id);
  }

  static bySku(sku) {
    return this.query().where('sku', this.normalizeSku(sku)).first();
  }

  static search(term) {
    const q = String(term || '').trim();
    const builder = this.active();

    if (!q) return builder;

    return builder.where('name', 'like', `%${q}%`);
  }

  getIsInStockAttribute() {
    return Number(this.get('stock') || 0) > 0;
  }

  getIsOnSaleAttribute() {
    const price = Number(this.get('price') || 0);
    const compareAtPrice = Number(this.get('compareAtPrice') || 0);

    return compareAtPrice > price;
  }

  setSlugAttribute(value) {
    this._doc.slug = Product.slugify(value);
  }

  setSkuAttribute(value) {
    this._doc.sku = Product.normalizeSku(value);
  }

  setCurrencyAttribute(value) {
    this._doc.currency = String(value || 'USD').trim().toUpperCase();
  }

  publish() {
    return this.set('status', 'active');
  }

  archive() {
    return this.set('status', 'archived');
  }

  markFeatured() {
    return this.set('featured', true);
  }

  unmarkFeatured() {
    return this.set('featured', false);
  }

  adjustStock(amount) {
    const delta = Number(amount);

    if (!Number.isFinite(delta)) {
      throw new Error('Product.adjustStock(amount): amount must be numeric.');
    }

    return this.increment('stock', delta);
  }

  addTag(tag) {
    const value = Product.normalizeTag(tag);
    if (!value) return this;
    return this.addToSet('tags', value);
  }

  removeTag(tag) {
    const value = Product.normalizeTag(tag);
    if (!value) return this;
    return this.pull('tags', value);
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  static normalizeSku(value) {
    return String(value || '').trim().toUpperCase();
  }

  static normalizeTag(value) {
    return String(value || '').trim().toLowerCase();
  }
}

Product.pre('validate', function () {
  if (!this.get('slug') && this.get('name')) {
    this.set('slug', Product.slugify(this.get('name')));
  }

  if (this.get('slug')) {
    this.set('slug', Product.slugify(this.get('slug')));
  }

  if (this.get('sku')) {
    this.set('sku', Product.normalizeSku(this.get('sku')));
  }

  if (this.get('currency')) {
    this.set('currency', this.get('currency'));
  }

  const tags = this.get('tags');
  if (Array.isArray(tags)) {
    const normalized = [];
    const seen = new Set();

    for (const tag of tags) {
      const value = Product.normalizeTag(tag);
      if (!value || seen.has(value)) continue;
      seen.add(value);
      normalized.push(value);
    }

    this.set('tags', normalized);
  }

  const images = this.get('images');
  if (Array.isArray(images)) {
    this.set(
      'images',
      images
        .filter((image) => image && image.url)
        .map((image) => ({
          url: String(image.url).trim(),
          alt: String(image.alt || this.get('name') || '').trim(),
          filename: String(image.filename || image.name || '').trim(),
          path: String(image.path || '').trim(),
          disk: String(image.disk || '').trim(),
          contentType: String(image.contentType || image.mime || '').trim(),
          size: Number(image.size || 0) || 0,
        }))
    );
  }
});

Product.virtual('displayPrice').get(function () {
  const currency = this.get('currency') || 'USD';
  const price = Number(this.get('price') || 0);

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(price);
});

Product.virtual('savingsAmount').get(function () {
  const price = Number(this.get('price') || 0);
  const compareAtPrice = Number(this.get('compareAtPrice') || 0);

  return compareAtPrice > price ? compareAtPrice - price : 0;
});

Product.post('save', function () {
  // Lightweight hook placeholder: dispatch domain events/queues here later.
  // Keep heavy work out of synchronous EventEmitter/listener paths.
});

Model.register(Product);