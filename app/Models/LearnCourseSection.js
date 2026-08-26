'use strict';

// app/Models/LearnCourseSection.js

import { Model, ObjectId } from '#rawmongo';

const LearnCourseSectionSchema = Object.freeze({
  course_id: {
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
    maxlength: 180,
  },

  summary: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1200,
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

  lesson_count: {
    type: Number,
    min: 0,
    default: 0,
  },

  published: {
    type: Boolean,
    default: true,
  },

  active: {
    type: Boolean,
    default: true,
  },

  available_at: {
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

export class LearnCourseSection extends Model {
  static schema = LearnCourseSectionSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'learn_course_sections';
  }

  static forCourse(courseOrId) {
    const id = courseOrId?.get?.('_id') ?? courseOrId?._id ?? courseOrId;

    return this.query()
      .where('course_id', id)
      .where('active', true)
      .where('published', true)
      .orderBy('position', 'asc');
  }
}

LearnCourseSection.pre('validate', function normalizeSection() {
  const title = String(this.get('title') || '').trim();
  this.set('title', title);
  this.set('slug', slugify(this.get('slug') || title));
  this.set('position', Math.max(0, Number(this.get('position') || 0)));
  this.set('duration_minutes', Math.max(0, Number(this.get('duration_minutes') || 0)));
  this.set('lesson_count', Math.max(0, Math.trunc(Number(this.get('lesson_count') || 0))));
});

Model.register(LearnCourseSection);

export default LearnCourseSection;
