// app/Models/Category.js

import { Model, ObjectId } from '#rawmongo';

const CategorySchema = Object.freeze({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 120,
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  description: {
    type: String,
    trim: true,
    default: '',
  },

  active: {
    type: Boolean,
    default: true,
  },

  parent_category_id: {
    type: ObjectId,
    default: null,
  },

  image: {
    type: String,
    trim: true,
    default: '',
  },

  sort_order: {
    type: Number,
    default: 0,
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class Category extends Model {
  static schema = CategorySchema;

  static timestamps = true;
  static strict = true;
  static serializeVirtuals = true;

  static get collectionName() {
    return 'categories';
  }

  static active() {
    return this.query().where('active', true);
  }

  static inactive() {
    return this.query().where('active', false);
  }

  static bySlug(slug) {
    return this.query().where('slug', this.slugify(slug)).first();
  }

  static productModel() {
    const Product = Model.resolve('Product');

    if (!Product) {
      throw new Error(
        'Category.products(): Product model is not registered. Import Product before calling Category relationship methods.'
      );
    }

    return Product;
  }

  products() {
    return this.hasMany(Category.productModel(), 'category_id');
  }

  activeProducts() {
    return this.products().where('status', 'active');
  }

  parent() {
    return this.belongsTo(Category, 'parent_category_id');
  }

  children() {
    return this.hasMany(Category, 'parent_category_id');
  }

  publish() {
    return this.set('active', true).set('metadata', {
      ...(this.get('metadata') || {}),
      status: 'active',
    });
  }

  disable() {
    return this.set('active', false).set('metadata', {
      ...(this.get('metadata') || {}),
      status: 'inactive',
    });
  }

  setSlugAttribute(value) {
    this._doc.slug = Category.slugify(value);
  }

  setImageAttribute(value) {
    this._doc.image = String(value || '').trim();
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}

Category.pre('validate', function () {
  if (!this.get('slug') && this.get('name')) {
    this.set('slug', Category.slugify(this.get('name')));
  }

  if (this.get('slug')) {
    this.set('slug', Category.slugify(this.get('slug')));
  }

  if (this.get('image')) {
    this.set('image', this.get('image'));
  }

  if (!this.get('metadata')) {
    this.set('metadata', {});
  }
});

Category.virtual('urlPath').get(function () {
  return `/categories/${this.get('slug')}`;
});

Model.register(Category);