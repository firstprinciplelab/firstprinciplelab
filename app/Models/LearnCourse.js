'use strict';

// app/Models/LearnCourse.js

import { Model } from '#rawmongo';

const COURSE_LEVELS = Object.freeze([
  'beginner',
  'intermediate',
  'advanced',
  'all-levels',
]);

const COURSE_FORMATS = Object.freeze([
  'article',
  'video',
  'hybrid',
  'mixed', // compatibility alias; normalized to hybrid on write
  'workshop',
  'project',
]);

const COURSE_STATUSES = Object.freeze([
  'draft',
  'published',
  'archived',
  'retired', // compatibility alias
]);

const COURSE_TONES = Object.freeze([
  'primary',
  'success',
  'info',
  'warning',
  'danger',
  'secondary',
]);

const LearnCourseSchema = Object.freeze({
  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 180,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 180,
  },

  short_title: {
    type: String,
    trim: true,
    maxlength: 90,
    default: '',
  },

  summary: {
    type: String,
    required: true,
    trim: true,
    minlength: 20,
    maxlength: 420,
  },

  description: {
    type: String,
    trim: true,
    maxlength: 20000,
    default: '',
  },

  category: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 80,
  },

  category_label: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },

  level: {
    type: String,
    enum: COURSE_LEVELS,
    default: 'beginner',
  },

  format: {
    type: String,
    enum: COURSE_FORMATS,
    default: 'mixed',
  },

  status: {
    type: String,
    enum: COURSE_STATUSES,
    default: 'draft',
  },

  visibility: {
    type: String,
    enum: ['public', 'unlisted', 'private'],
    default: 'public',
  },

  rawnode_version: {
    type: String,
    trim: true,
    default: '1.x',
    maxlength: 32,
  },

  icon: {
    type: String,
    trim: true,
    default: 'tabler-school',
    maxlength: 80,
  },

  tone: {
    type: String,
    enum: COURSE_TONES,
    default: 'primary',
  },

  thumbnail_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1200,
  },

  // Compatibility with the original Learn catalogue model.
  cover_image: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1200,
  },

  cover_alt: {
    type: String,
    trim: true,
    default: '',
    maxlength: 255,
  },

  accent: {
    type: String,
    trim: true,
    default: '#69b957',
    maxlength: 32,
  },

  preview_video_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  preview_poster_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  language: {
    type: String,
    trim: true,
    default: 'English',
    maxlength: 80,
  },

  captions: {
    type: Boolean,
    default: false,
  },

  duration_minutes: {
    type: Number,
    min: 0,
    default: 0,
  },

  lesson_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  module_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  project_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  free: {
    type: Boolean,
    default: true,
  },

  featured: {
    type: Boolean,
    default: false,
  },

  certificate: {
    type: Boolean,
    default: false,
  },

  rating_average: {
    type: Number,
    min: 0,
    max: 5,
    default: 0,
  },

  rating_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  enrollment_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  instructor: {
    type: Object,
    default: () => ({
      name: 'RawNode Core Team',
      title: 'Framework Maintainers',
      avatar_url: '',
    }),
  },

  tags: {
    type: Array,
    default: () => [],
  },

  prerequisites: {
    type: Array,
    default: () => [],
  },

  outcomes: {
    type: Array,
    default: () => [],
  },

  audience: {
    type: Array,
    default: () => [],
  },

  learning_paths: {
    type: Array,
    default: () => [],
  },

  learning_path: {
    type: String,
    trim: true,
    lowercase: true,
    default: '',
    maxlength: 120,
  },

  // Retained so existing catalogue records remain readable while structured
  // curriculum is migrated into learn_course_sections / learn_lessons.
  curriculum: {
    type: Array,
    default: () => [],
  },

  repository_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  support_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  curriculum_version: {
    type: Number,
    min: 1,
    default: 1,
  },

  active: {
    type: Boolean,
    default: true,
  },

  published_at: {
    type: Date,
    default: null,
  },

  created_by: {
    type: String,
    trim: true,
    default: '',
  },

  updated_by: {
    type: String,
    trim: true,
    default: '',
  },

  archived_at: {
    type: Date,
    default: null,
  },

  archived_by: {
    type: String,
    trim: true,
    default: '',
  },

  deletedAt: {
    type: Date,
    default: null,
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
}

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
      .where('active', true)
      .where('status', 'published')
      .where('archived_at', null);
  }

  static bySlug(slug) {
    return this.published()
      .where('slug', slugify(slug))
      .first();
  }

  static normalizeSlug(value) {
    return slugify(value);
  }
}

LearnCourse.pre('validate', function normalizeCourse() {
  const title = String(this.get('title') || '').trim();
  this.set('title', title);

  const slug = slugify(this.get('slug') || title);
  this.set('slug', slug);

  const category = slugify(this.get('category') || 'general');
  this.set('category', category || 'general');

  const categoryLabel = String(
    this.get('category_label') ||
    category.replace(/-/g, ' '),
  ).trim();

  this.set('category_label', categoryLabel || 'General');


  if (this.get('format') === 'mixed') {
    this.set('format', 'hybrid');
  }

  const thumbnail = String(
    this.get('thumbnail_url') ||
    this.get('cover_image') ||
    '',
  ).trim();

  this.set('thumbnail_url', thumbnail);
  this.set('cover_image', String(this.get('cover_image') || thumbnail).trim());

  const declaredPaths = Array.isArray(this.get('learning_paths'))
    ? this.get('learning_paths')
    : [];

  const legacyPath = String(this.get('learning_path') || '')
    .trim()
    .toLowerCase();

  const normalizedPaths = [...new Set(
    [...declaredPaths, legacyPath]
      .map((entry) => String(entry || '').trim().toLowerCase())
      .filter(Boolean),
  )].slice(0, 24);

  this.set('learning_paths', normalizedPaths);
  this.set('learning_path', legacyPath || normalizedPaths[0] || '');

  if (this.get('status') === 'published' && !this.get('published_at')) {
    this.set('published_at', new Date());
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

  for (const field of ['prerequisites', 'outcomes', 'audience']) {
    const values = Array.isArray(this.get(field)) ? this.get(field) : [];
    this.set(
      field,
      [...new Set(values.map((entry) => String(entry || '').trim()).filter(Boolean))]
        .slice(0, 80),
    );
  }
});

Model.register(LearnCourse);

export {
  COURSE_FORMATS,
  COURSE_LEVELS,
  COURSE_STATUSES,
  COURSE_TONES,
};

export default LearnCourse;
