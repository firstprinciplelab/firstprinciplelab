'use strict';

// app/Models/LearnLessonProgress.js

import { Model, ObjectId } from '#rawmongo';

const LESSON_PROGRESS_STATUSES = Object.freeze([
  'not_started',
  'in_progress',
  'completed',
]);

const LearnLessonProgressSchema = Object.freeze({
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

  section_id: {
    type: ObjectId,
    required: true,
  },

  lesson_id: {
    type: ObjectId,
    required: true,
  },

  status: {
    type: String,
    enum: LESSON_PROGRESS_STATUSES,
    default: 'not_started',
  },

  progress_percent: {
    type: Number,
    min: 0,
    max: 100,
    default: 0,
  },

  last_position_seconds: {
    type: Number,
    min: 0,
    default: 0,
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

  active: {
    type: Boolean,
    default: true,
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class LearnLessonProgress extends Model {
  static schema = LearnLessonProgressSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'learn_lesson_progress';
  }

  static forUserCourse(userId, courseId) {
    return this.query()
      .where('user_id', String(userId || ''))
      .where('course_id', courseId)
      .where('active', true);
  }
}

LearnLessonProgress.pre('validate', function normalizeProgress() {
  const progress = Math.max(
    0,
    Math.min(100, Number(this.get('progress_percent') || 0)),
  );

  this.set('progress_percent', progress);

  if (progress >= 100 || this.get('status') === 'completed') {
    this.set('status', 'completed');
    this.set('progress_percent', 100);
    this.set('completed_at', this.get('completed_at') || new Date());
  } else if (progress > 0) {
    this.set('status', 'in_progress');
    this.set('started_at', this.get('started_at') || new Date());
    this.set('completed_at', null);
  } else {
    this.set('status', 'not_started');
    this.set('completed_at', null);
  }
});

Model.register(LearnLessonProgress);

export { LESSON_PROGRESS_STATUSES };
export default LearnLessonProgress;
