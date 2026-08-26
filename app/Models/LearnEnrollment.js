'use strict';

// app/Models/LearnEnrollment.js

import { Model, ObjectId } from '#rawmongo';

const ENROLLMENT_STATUSES = Object.freeze([
  'saved',
  'enrolled',
  'active',
  'in_progress',
  'completed',
  'paused',
]);

const LearnEnrollmentSchema = Object.freeze({
  user_id: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },

  course_id: {
    type: ObjectId,
    required: true,
  },

  status: {
    type: String,
    enum: ENROLLMENT_STATUSES,
    default: 'enrolled',
  },

  progress_percent: {
    type: Number,
    min: 0,
    max: 100,
    default: 0,
  },

  completed_lessons: {
    type: Number,
    min: 0,
    default: 0,
  },

  total_lessons: {
    type: Number,
    min: 0,
    default: 0,
  },

  current_section_id: {
    type: ObjectId,
    default: null,
  },

  current_lesson_id: {
    type: ObjectId,
    default: null,
  },

  // Compatibility with the first Learn catalogue release.
  current_lesson: {
    type: String,
    trim: true,
    default: '',
    maxlength: 240,
  },

  last_lesson_slug: {
    type: String,
    trim: true,
    default: '',
    maxlength: 180,
  },

  started_at: {
    type: Date,
    default: null,
  },

  last_activity_at: {
    type: Date,
    default: null,
  },

  completed_at: {
    type: Date,
    default: null,
  },

  bookmarked: {
    type: Boolean,
    default: false,
  },

  bookmarked_at: {
    type: Date,
    default: null,
  },

  certificate_url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 1200,
  },

  certificate_id: {
    type: String,
    trim: true,
    default: '',
    maxlength: 160,
  },

  active: {
    type: Boolean,
    default: true,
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

export class LearnEnrollment extends Model {
  static schema = LearnEnrollmentSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() {
    return 'learn_course_enrollments';
  }

  static forUser(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(
          userOrId?.get?.('_id') ??
          userOrId?._id ??
          userOrId?.id ??
          '',
        );

    return this.query()
      .where('user_id', id)
      .where('active', true);
  }
}

LearnEnrollment.pre('validate', function normalizeEnrollment() {
  const progress = Math.max(
    0,
    Math.min(100, Number(this.get('progress_percent') || 0)),
  );

  const bookmarked = this.get('bookmarked') === true;
  const existingStatus = String(this.get('status') || 'enrolled');

  this.set('progress_percent', progress);
  this.set('bookmarked_at', bookmarked
    ? (this.get('bookmarked_at') || new Date())
    : null);
  this.set('completed_lessons', Math.max(0, Math.trunc(Number(this.get('completed_lessons') || 0))));
  this.set('total_lessons', Math.max(0, Math.trunc(Number(this.get('total_lessons') || 0))));

  if (progress >= 100 || existingStatus === 'completed') {
    this.set('status', 'completed');
    this.set('progress_percent', 100);
    this.set('completed_at', this.get('completed_at') || new Date());
    this.set('started_at', this.get('started_at') || new Date());
    return;
  }

  if (progress > 0) {
    this.set('status', 'in_progress');
    this.set('started_at', this.get('started_at') || new Date());
    this.set('completed_at', null);
    return;
  }

  if (existingStatus === 'saved' && bookmarked) {
    this.set('status', 'saved');
    this.set('completed_at', null);
    return;
  }

  if (existingStatus === 'paused') {
    this.set('status', 'paused');
    this.set('completed_at', null);
    return;
  }

  this.set('status', 'enrolled');
  this.set('completed_at', null);
});

Model.register(LearnEnrollment);

export { ENROLLMENT_STATUSES };
export default LearnEnrollment;
