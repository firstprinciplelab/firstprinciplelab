'use strict';

// database/migrations/20260722000100_create_learn_courses.js

import { Schema } from '#rawmongo';

export default class CreateLearnCourses {
  async up() {
    await Schema.create('learn_courses', (collection) => {
      collection.unique('slug', {
        name: 'learn_courses_slug_unique',
      });

      collection.index(
        {
          status: 1,
          visibility: 1,
          published_at: -1,
        },
        {
          name: 'learn_courses_public_catalog',
        },
      );

      collection.index(
        {
          category: 1,
          level: 1,
          format: 1,
          status: 1,
        },
        {
          name: 'learn_courses_filters',
        },
      );

      collection.index(
        {
          featured: -1,
          published_at: -1,
        },
        {
          name: 'learn_courses_featured',
        },
      );

      collection.index(
        {
          enrollment_count: -1,
          rating_average: -1,
        },
        {
          name: 'learn_courses_popular',
        },
      );

      collection.index(
        {
          learning_path: 1,
          status: 1,
        },
        {
          name: 'learn_courses_learning_path',
        },
      );

      collection.text(
        [
          'title',
          'summary',
          'description',
          'category',
          'tags',
        ],
        {
          name: 'learn_courses_search',
          weights: {
            title: 10,
            summary: 6,
            category: 4,
            tags: 4,
            description: 1,
          },
        },
      );
    });

    await Schema.create('learn_course_enrollments', (collection) => {
      collection.unique(
        {
          user_id: 1,
          course_id: 1,
        },
        {
          name: 'learn_enrollment_user_course_unique',
        },
      );

      collection.index(
        {
          user_id: 1,
          status: 1,
          last_activity_at: -1,
        },
        {
          name: 'learn_enrollment_user_activity',
        },
      );

      collection.index(
        {
          user_id: 1,
          bookmarked: 1,
          updatedAt: -1,
        },
        {
          name: 'learn_enrollment_user_bookmarks',
        },
      );

      collection.index(
        {
          course_id: 1,
          status: 1,
        },
        {
          name: 'learn_enrollment_course_status',
        },
      );

      collection.index(
        {
          user_id: 1,
          completed_at: -1,
        },
        {
          name: 'learn_enrollment_completion_history',
        },
      );
    });
  }

  async down() {
    await Schema.dropIfExists('learn_course_enrollments');
    await Schema.dropIfExists('learn_courses');
  }
}
