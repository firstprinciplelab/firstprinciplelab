'use strict';

// app/Models/LearnEnrollment.js

import { Model, ObjectId } from '#rawmongo';

const LearnEnrollmentSchema = Object.freeze({
  user_id: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },

  course_id: {
    type: ObjectId,
    required: true,
  },

  status: {
    type: String,
    enum: ['saved', 'active', 'paused', 'completed'],
    default: 'active',
  },

  progress_percent: {
    type: Number,
    default: 0,
    min: 0,
    max: 100,
  },

  completed_lessons: {
    type: Number,
    default: 0,
    min: 0,
  },

  total_lessons: {
    type: Number,
    default: 0,
    min: 0,
  },

  current_lesson: {
    type: String,
    trim: true,
    default: '',
    maxlength: 240,
  },

  bookmarked: {
    type: Boolean,
    default: false,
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

  certificate_id: {
    type: String,
    trim: true,
    default: '',
    maxlength: 160,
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

export class LearnEnrollment extends Model {
  static schema = LearnEnrollmentSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() {
    return 'learn_course_enrollments';
  }

  static forUser(userId) {
    return this.query().where('user_id', String(userId || ''));
  }

  static forCourse(courseId) {
    return this.query().where('course_id', courseId);
  }
}

LearnEnrollment.pre('validate', function normalizeEnrollment() {
  const progress = Math.max(
    0,
    Math.min(100, Number(this.get('progress_percent') || 0)),
  );

  this.set('progress_percent', progress);

  if (progress >= 100) {
    this.set('status', 'completed');

    if (!this.get('completed_at')) {
      this.set('completed_at', new Date());
    }
  }

  if (
    this.get('status') === 'active' &&
    !this.get('started_at')
  ) {
    this.set('started_at', new Date());
  }
});

Model.register(LearnEnrollment);

export default LearnEnrollment;
