'use strict';

// database/migrations/20260722000200_create_learn_course_curriculum.js

import { Schema } from '#rawmongo';

async function ensureCollection(name) {
  if (typeof Schema.ensureCollection === 'function') {
    return Schema.ensureCollection(name);
  }

  try {
    return await Schema.create(name, () => {});
  } catch (error) {
    if (/already exists|NamespaceExists/i.test(String(error?.message || error))) {
      return false;
    }
    throw error;
  }
}

export default class CreateLearnCourseCurriculum {
  async up() {
    await ensureCollection('learn_course_sections');
    await ensureCollection('learn_lessons');
    await ensureCollection('learn_lesson_progress');

    await Schema.table('learn_course_sections', (collection) => {
      collection.index(
        { course_id: 1, slug: 1 },
        {
          name: 'learn_course_sections_course_slug_unique',
          unique: true,
        },
      );

      collection.index(
        { course_id: 1, active: 1, published: 1, position: 1 },
        { name: 'learn_course_sections_curriculum' },
      );
    }, { failFast: true });

    await Schema.table('learn_lessons', (collection) => {
      collection.index(
        { course_id: 1, slug: 1 },
        {
          name: 'learn_lessons_course_slug_unique',
          unique: true,
        },
      );

      collection.index(
        { course_id: 1, section_id: 1, position: 1 },
        { name: 'learn_lessons_section_order' },
      );

      collection.index(
        { course_id: 1, active: 1, status: 1, preview: 1 },
        { name: 'learn_lessons_public_curriculum' },
      );

      collection.index(
        { section_id: 1, active: 1, status: 1, position: 1 },
        { name: 'learn_lessons_section_public' },
      );
    }, { failFast: true });

    await Schema.table('learn_lesson_progress', (collection) => {
      collection.index(
        { user_id: 1, lesson_id: 1 },
        {
          name: 'learn_lesson_progress_user_lesson_unique',
          unique: true,
        },
      );

      collection.index(
        { user_id: 1, course_id: 1, active: 1, status: 1 },
        { name: 'learn_lesson_progress_user_course' },
      );

      collection.index(
        { course_id: 1, lesson_id: 1, status: 1 },
        { name: 'learn_lesson_progress_course_lesson' },
      );

      collection.index(
        { user_id: 1, updatedAt: -1 },
        { name: 'learn_lesson_progress_recent_activity' },
      );
    }, { failFast: true });

    await Schema.table('learn_courses', (collection) => {
      collection.index(
        { active: 1, status: 1, visibility: 1, published_at: -1 },
        { name: 'learn_courses_public_visibility' },
      );

      collection.index(
        { learning_paths: 1, active: 1, status: 1 },
        { name: 'learn_courses_learning_paths' },
      );

      collection.index(
        { category: 1, featured: -1, enrollment_count: -1 },
        { name: 'learn_courses_related' },
      );
    }, { failFast: true });

    await Schema.table('learn_course_enrollments', (collection) => {
      collection.index(
        { user_id: 1, bookmarked: 1, bookmarked_at: -1 },
        { name: 'learn_enrollments_saved_recent' },
      );
    }, { failFast: true });
  }

  async down() {
    if (typeof Schema.dropIfExists === 'function') {
      await Schema.dropIfExists('learn_lesson_progress');
      await Schema.dropIfExists('learn_lessons');
      await Schema.dropIfExists('learn_course_sections');
      return;
    }

    await Schema.drop('learn_lesson_progress').catch(() => {});
    await Schema.drop('learn_lessons').catch(() => {});
    await Schema.drop('learn_course_sections').catch(() => {});
  }
}
