'use strict';

// app/Models/LearnCourse.js

import { Model } from '#rawmongo';

const LearnCourseSchema = Object.freeze({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 180,
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 200,
  },

  summary: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },

  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: 20000,
  },

  category: {
    type: String,
    trim: true,
    lowercase: true,
    default: 'fundamentals',
    maxlength: 80,
  },

  level: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced', 'all-levels'],
    default: 'beginner',
  },

  format: {
    type: String,
    enum: ['article', 'video', 'hybrid', 'project', 'workshop'],
    default: 'hybrid',
  },

  language: {
    type: String,
    trim: true,
    lowercase: true,
    default: 'en',
    maxlength: 16,
  },

  rawnode_version: {
    type: String,
    trim: true,
    default: '1.x',
    maxlength: 40,
  },

  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
  },

  visibility: {
    type: String,
    enum: ['public', 'unlisted', 'private'],
    default: 'public',
  },

  tags: {
    type: Array,
    default: () => [],
  },

  instructor: {
    type: Object,
    default: () => ({
      name: 'RawNode Team',
      title: 'Framework maintainers',
      avatar: '',
    }),
  },

  icon: {
    type: String,
    trim: true,
    default: 'tabler-school',
    maxlength: 80,
  },

  accent: {
    type: String,
    trim: true,
    default: '#69b957',
    maxlength: 16,
  },

  cover_image: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1000,
  },

  cover_alt: {
    type: String,
    trim: true,
    default: '',
    maxlength: 255,
  },

  duration_minutes: {
    type: Number,
    default: 0,
    min: 0,
  },

  lesson_count: {
    type: Number,
    default: 0,
    min: 0,
  },

  project_count: {
    type: Number,
    default: 0,
    min: 0,
  },

  rating_average: {
    type: Number,
    default: 0,
    min: 0,
    max: 5,
  },

  rating_count: {
    type: Number,
    default: 0,
    min: 0,
  },

  enrollment_count: {
    type: Number,
    default: 0,
    min: 0,
  },

  featured: {
    type: Boolean,
    default: false,
  },

  free: {
    type: Boolean,
    default: true,
  },

  certificate: {
    type: Boolean,
    default: false,
  },

  learning_path: {
    type: String,
    trim: true,
    lowercase: true,
    default: '',
    maxlength: 120,
  },

  outcomes: {
    type: Array,
    default: () => [],
  },

  prerequisites: {
    type: Array,
    default: () => [],
  },

  curriculum: {
    type: Array,
    default: () => [],
  },

  published_at: {
    type: Date,
    default: null,
  },

  created_by: {
    type: String,
    trim: true,
    default: '',
    maxlength: 120,
  },

  updated_by: {
    type: String,
    trim: true,
    default: '',
    maxlength: 120,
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

export class LearnCourse extends Model {
  static schema = LearnCourseSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() {
    return 'learn_courses';
  }

  static published() {
    return this.query()
      .where('status', 'published')
      .where('visibility', 'public');
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 200);
  }
}

LearnCourse.pre('validate', function normalizeLearnCourse() {
  const title = this.get('title');

  if (!this.get('slug') && title) {
    this.set('slug', LearnCourse.slugify(title));
  }

  const tags = Array.isArray(this.get('tags'))
    ? this.get('tags')
    : [];

  this.set(
    'tags',
    [...new Set(
      tags
        .map((tag) => String(tag || '').trim().toLowerCase())
        .filter(Boolean),
    )].slice(0, 40),
  );

  if (
    this.get('status') === 'published' &&
    !this.get('published_at')
  ) {
    this.set('published_at', new Date());
  }
});

Model.register(LearnCourse);

export default LearnCourse;
