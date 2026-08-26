// app/Models/Faq.js

import { Model } from '#rawmongo';

const FaqSchema = Object.freeze({
  category_key: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  category_label: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },

  category_description: {
    type: String,
    trim: true,
    default: '',
    maxlength: 240,
  },

  category_icon: {
    type: String,
    trim: true,
    default: 'tabler-help-circle',
    maxlength: 80,
  },

  category_sort: {
    type: Number,
    default: 100,
    min: 0,
  },

  question: {
    type: String,
    required: true,
    trim: true,
    minlength: 4,
    maxlength: 240,
  },

  answer: {
    type: String,
    required: true,
    trim: true,
    minlength: 4,
    maxlength: 4000,
  },

  tags: {
    type: Array,
    of: String,
    default: () => [],
  },

  audience: {
    type: String,
    enum: ['employee', 'admin', 'customer', 'all'],
    default: 'employee',
  },

  sort_order: {
    type: Number,
    default: 100,
    min: 0,
  },

  active: {
    type: Boolean,
    default: true,
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class Faq extends Model {
  static schema = FaqSchema;

  static timestamps = true;
  static strict = true;
  static serializeVirtuals = true;

  static get collectionName() {
    return 'faqs';
  }

  static active() {
    return this.query().where('active', true);
  }

  static inactive() {
    return this.query().where('active', false);
  }

  static forCategory(categoryKey) {
    return this
      .active()
      .where('category_key', this.slugify(categoryKey))
      .orderBy('sort_order', 'asc');
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  static normalizeTag(value) {
    return String(value || '').trim().toLowerCase();
  }

  publish() {
    return this.set('active', true);
  }

  disable() {
    return this.set('active', false);
  }
}

Faq.pre('validate', function () {
  if (!this.get('category_key') && this.get('category_label')) {
    this.set('category_key', Faq.slugify(this.get('category_label')));
  }

  if (this.get('category_key')) {
    this.set('category_key', Faq.slugify(this.get('category_key')));
  }

  const tags = this.get('tags');

  if (Array.isArray(tags)) {
    const normalized = [];
    const seen = new Set();

    for (const tag of tags) {
      const value = Faq.normalizeTag(tag);
      if (!value || seen.has(value)) continue;
      seen.add(value);
      normalized.push(value);
    }

    this.set('tags', normalized);
  }
});

Model.register(Faq);