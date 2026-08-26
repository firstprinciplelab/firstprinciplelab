'use strict';

// app/Models/LearnLesson.js

import { Model, ObjectId } from '#rawmongo';

const LESSON_TYPES = Object.freeze([
  'article',
  'video',
  'hybrid',
  'quiz',
  'project',
  'workshop',
]);

const LESSON_STATUSES = Object.freeze([
  'draft',
  'published',
  'retired',
]);

const LearnLessonSchema = Object.freeze({
  course_id: {
    type: ObjectId,
    required: true,
  },

  section_id: {
    type: ObjectId,
    required: true,
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 2,
    maxlength: 180,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 220,
  },

  summary: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  type: {
    type: String,
    enum: LESSON_TYPES,
    default: 'article',
  },

  status: {
    type: String,
    enum: LESSON_STATUSES,
    default: 'draft',
  },

  position: {
    type: Number,
    min: 0,
    default: 0,
  },

  duration_minutes: {
    type: Number,
    min: 0,
    default: 0,
  },

  preview: {
    type: Boolean,
    default: false,
  },

  free: {
    type: Boolean,
    default: true,
  },

  icon: {
    type: String,
    trim: true,
    default: '',
    maxlength: 80,
  },

  video_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  poster_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  article_view: {
    type: String,
    trim: true,
    default: '',
    maxlength: 400,
  },

  transcript: {
    type: String,
    trim: true,
    default: '',
    maxlength: 80000,
  },

  resources: {
    type: Array,
    default: () => [],
  },

  repository_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1600,
  },

  published_at: {
    type: Date,
    default: null,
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

export class LearnLesson extends Model {
  static schema = LearnLessonSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'learn_lessons';
  }

  static publishedForCourse(courseOrId) {
    const id = courseOrId?.get?.('_id') ?? courseOrId?._id ?? courseOrId;

    return this.query()
      .where('course_id', id)
      .where('active', true)
      .where('status', 'published')
      .orderBy('position', 'asc');
  }
}

LearnLesson.pre('validate', function normalizeLesson() {
  const title = String(this.get('title') || '').trim();
  this.set('title', title);
  this.set('slug', slugify(this.get('slug') || title));
  this.set('position', Math.max(0, Number(this.get('position') || 0)));
  this.set('duration_minutes', Math.max(0, Number(this.get('duration_minutes') || 0)));

  const resources = Array.isArray(this.get('resources'))
    ? this.get('resources')
    : [];

  this.set('resources', resources.slice(0, 50));
});

Model.register(LearnLesson);

export { LESSON_STATUSES, LESSON_TYPES };
export default LearnLesson;
