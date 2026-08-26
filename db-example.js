import {Model} from '#rawmongo';


class Product extends Model {
  static schema = {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    sku: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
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
      default: null,
      min: 0,
    },

    currency: {
      type: String,
      default: 'USD',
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

    category_id: {
      type: String,
      default: null,
    },

    tags: {
      type: Array,
      of: String,
      default: () => [],
    },

    images: {
      type: Array,
      default: () => [],
    },

    metadata: {
      type: Object,
      default: () => ({}),
    },
  };

  static timestamps = true;

  static get collectionName() {
    return 'products';
  }
}

Product.use('mama_africa_vip');

// Optional but excellent for scripts because connection errors happen here
// instead of later during create/find/update.
await Product.ready();

Product.create({
  name: 'RawBook Pro 14',
  sku: 'rawbook-pro-14',
  description: 'A fast developer laptop.',
  price: '1499.99',              // schema casts to Number
  compareAtPrice: '1699.99',     // schema casts to Number
  currency: 'usd',               // schema uppercases to USD
  stock: '25',                   // schema casts to Number
  status: 'active',
  featured: true,
  category_id: '64a7f0c2e1b8c8d1f0a12345',
  tags: ['laptop', 'developer', 'rawnode'],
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
}).then(product => {
  console.log('Created:', product.toJSON());
}).catch(err => {
  console.error('Error creating product:', err);
}).finally(async () => {
  await Product.closeConnection();
  process.exit(0);
});

