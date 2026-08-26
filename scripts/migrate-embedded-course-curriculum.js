'use strict';

// scripts/migrate-embedded-course-curriculum.js
// Migrates the first Learn catalogue's embedded course.curriculum arrays into
// the normalized learn_course_sections and learn_lessons collections.

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const { Mongo } = await import('#rawmongo');
const { default: LearnCourse } = await import('../app/Models/LearnCourse.js');
const { default: LearnCourseSection } = await import('../app/Models/LearnCourseSection.js');
const { default: LearnLesson } = await import('../app/Models/LearnLesson.js');

function mongoUri() {
  if (process.env.MONGO_URI || process.env.MONGODB_URI) {
    return process.env.MONGO_URI || process.env.MONGODB_URI;
  }

  const host = process.env.DB_HOST || '127.0.0.1';
  const port = process.env.DB_PORT || '27017';
  const database = process.env.DB_NAME || 'rawnode';
  const user = process.env.DB_USER || '';
  const password = process.env.DB_PASSWORD || '';
  const credentials = user
    ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
    : '';

  return `mongodb://${credentials}${host}:${port}/${database}`;
}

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

function minutes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }

  const input = String(value || '').trim().toLowerCase();
  if (!input) return 0;

  const hours = Number(input.match(/([\d.]+)\s*(?:h|hr|hrs|hour|hours)\b/)?.[1] || 0);
  const mins = Number(input.match(/([\d.]+)\s*(?:m|min|mins|minute|minutes)\b/)?.[1] || 0);

  if (hours || mins) return Math.max(0, Math.round((hours * 60) + mins));

  const numeric = Number(input.replace(/[^\d.]/g, ''));
  return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0;
}

function lessonType(value) {
  const type = String(value || 'article').trim().toLowerCase();
  return ['article', 'video', 'hybrid', 'quiz', 'project', 'workshop'].includes(type)
    ? type
    : 'article';
}

const dryRun = process.argv.includes('--dry-run');
const overwrite = process.argv.includes('--overwrite');
const courseFilter = String(
  process.argv.find((entry) => entry.startsWith('--course='))?.slice('--course='.length) || '',
).trim();

const stats = {
  courses_scanned: 0,
  courses_migrated: 0,
  courses_without_curriculum: 0,
  sections_created: 0,
  sections_updated: 0,
  lessons_created: 0,
  lessons_updated: 0,
};

try {
  await Mongo.connect(mongoUri(), {
    dbName: process.env.DB_NAME || 'rawnode',
    database: process.env.DB_NAME || 'rawnode',
  });

  const query = courseFilter
    ? { slug: courseFilter }
    : { active: { $ne: false } };

  const courses = await LearnCourse.find(query).toArray();

  for (const course of courses) {
    stats.courses_scanned += 1;

    const curriculum = Array.isArray(course.curriculum)
      ? course.curriculum
      : [];

    if (!curriculum.length) {
      stats.courses_without_curriculum += 1;
      continue;
    }

    let totalDuration = 0;
    let totalLessons = 0;

    for (let sectionIndex = 0; sectionIndex < curriculum.length; sectionIndex += 1) {
      const sourceSection = curriculum[sectionIndex] || {};
      const title = String(sourceSection.title || `Module ${sectionIndex + 1}`).trim();
      const slug = slugify(sourceSection.slug || title);
      const position = Math.max(
        1,
        Math.trunc(Number(sourceSection.order || sourceSection.position || sectionIndex + 1)),
      );
      const sourceLessons = Array.isArray(sourceSection.lessons)
        ? sourceSection.lessons
        : [];

      const sectionDuration = sourceLessons.reduce(
        (sum, lesson) => sum + minutes(lesson?.duration_minutes ?? lesson?.duration),
        0,
      );

      let section = await LearnCourseSection.findOne({
        course_id: course._id,
        slug,
      });

      const sectionPayload = {
        course_id: course._id,
        slug,
        title,
        summary: String(sourceSection.summary || '').trim(),
        position,
        duration_minutes: sectionDuration,
        lesson_count: sourceLessons.length,
        published: sourceSection.published !== false,
        active: sourceSection.active !== false,
        metadata: {
          ...(sourceSection.metadata || {}),
          migrated_from_embedded_curriculum: true,
          migration_source: 'scripts/migrate-embedded-course-curriculum.js',
        },
      };

      if (!section) {
        if (!dryRun) section = await LearnCourseSection.create(sectionPayload);
        stats.sections_created += 1;
      } else if (overwrite) {
        if (!dryRun) {
          await LearnCourseSection.updateOne(
            { _id: section._id },
            { $set: sectionPayload },
          );
          section = await LearnCourseSection.findOne({ _id: section._id });
        }
        stats.sections_updated += 1;
      }

      for (let lessonIndex = 0; lessonIndex < sourceLessons.length; lessonIndex += 1) {
        const sourceLesson = sourceLessons[lessonIndex] || {};
        const lessonTitle = String(
          sourceLesson.title || `Lesson ${lessonIndex + 1}`,
        ).trim();
        const lessonSlug = slugify(sourceLesson.slug || lessonTitle);
        const duration = minutes(
          sourceLesson.duration_minutes ?? sourceLesson.duration,
        );

        const existing = await LearnLesson.findOne({
          course_id: course._id,
          slug: lessonSlug,
        });

        const lessonPayload = {
          course_id: course._id,
          section_id: section?._id,
          slug: lessonSlug,
          title: lessonTitle,
          summary: String(sourceLesson.summary || '').trim(),
          type: lessonType(sourceLesson.type),
          status: sourceLesson.status || 'published',
          position: Math.max(
            1,
            Math.trunc(Number(sourceLesson.order || sourceLesson.position || lessonIndex + 1)),
          ),
          duration_minutes: duration,
          preview: sourceLesson.preview === true || (sectionIndex === 0 && lessonIndex === 0),
          free: sourceLesson.free !== false && course.free !== false,
          icon: String(sourceLesson.icon || '').trim(),
          video_url: String(sourceLesson.video_url || '').trim(),
          poster_url: String(sourceLesson.poster_url || '').trim(),
          article_view: String(sourceLesson.article_view || '').trim(),
          repository_url: String(sourceLesson.repository_url || '').trim(),
          resources: Array.isArray(sourceLesson.resources)
            ? sourceLesson.resources
            : [],
          published_at: sourceLesson.published_at || new Date(),
          active: sourceLesson.active !== false,
          metadata: {
            ...(sourceLesson.metadata || {}),
            migrated_from_embedded_curriculum: true,
            migration_source: 'scripts/migrate-embedded-course-curriculum.js',
          },
        };

        if (!existing) {
          if (!dryRun) await LearnLesson.create(lessonPayload);
          stats.lessons_created += 1;
        } else if (overwrite) {
          if (!dryRun) {
            await LearnLesson.updateOne(
              { _id: existing._id },
              { $set: lessonPayload },
            );
          }
          stats.lessons_updated += 1;
        }

        totalDuration += duration;
        totalLessons += 1;
      }
    }

    if (!dryRun) {
      await LearnCourse.updateOne(
        { _id: course._id },
        {
          $set: {
            module_count: curriculum.length,
            lesson_count: totalLessons,
            duration_minutes: totalDuration || course.duration_minutes || 0,
            curriculum_version: Math.max(
              2,
              Number(course.curriculum_version || 1),
            ),
          },
        },
      );
    }

    stats.courses_migrated += 1;
  }

  console.log(JSON.stringify({
    ok: true,
    dry_run: dryRun,
    overwrite,
    course_filter: courseFilter || null,
    ...stats,
  }, null, 2));
} finally {
  await Mongo.close().catch(() => {});
}
