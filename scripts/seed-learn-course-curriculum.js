'use strict';

// scripts/seed-learn-course-curriculum.js
// Idempotently creates production-shaped starter curriculum records for the
// canonical RawNode Learn courses created by scripts/seed-learn-courses.js.

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const { Mongo } = await import('#rawmongo');
const { default: LearnCourse } = await import('../app/Models/LearnCourse.js');
const { default: LearnCourseSection } = await import('../app/Models/LearnCourseSection.js');
const { default: LearnLesson } = await import('../app/Models/LearnLesson.js');

const OUTLINES = Object.freeze({
  'rawnode-fundamentals': [
    'Node.js Extended',
    'Application Foundation',
    'Server MVC',
    'Browser MVC and Shared Views',
    'Production Capstone',
  ],

  'enterprise-rawnode-api': [
    'API Architecture',
    'Routing and Controllers',
    'Validation and Security',
    'RawMongo and Transactions',
    'Operations, Tests, and Deployment',
  ],

  'rawmongo-from-zero-to-production': [
    'Choose Your RawMongo Layer',
    'Collections and Cursors',
    'Query Builder and Models',
    'Relationships and Transactions',
    'Schema, Migrations, GridFS, and Operations',
  ],

  'reactive-frontend-architecture': [
    'Signals, Computed State, and Effects',
    'Stores, Persistence, and Caching',
    'Browser Routing and Controllers',
    'Models, Guards, and Shared RNV Views',
    'Frontend MVC Capstone',
  ],

  'live-components-realtime-ux': [
    'Live Component Fundamentals',
    'Actions, Validation, and Signed State',
    'Persistence and Broadcast',
    'Rooms, Realtime, and Transport Failure',
    'Production Live Components',
  ],

  'multi-protocol-systems': [
    'Protocol Selection',
    'HTTP and WebSocket',
    'TCP Services',
    'UDP Services',
    'Unified Lifecycle and Observability',
  ],

  'authentication-access-security': [
    'Authentication Foundations',
    'Sessions, Hashing, and Tokens',
    'Roles, Permissions, and Policies',
    'Object-Level Authorization',
    'Auditing, Testing, and Hardening',
  ],

  'production-deployment-observability': [
    'Production Readiness',
    'Clustering and Graceful Shutdown',
    'Health, Metrics, Logs, and Traces',
    'Caching, Queues, and Scheduling',
    'Incident Response and Runbooks',
  ],
});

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

function lessonsFor(sectionTitle, sectionPosition) {
  return [
    {
      title: `${sectionTitle}: Overview and Mental Model`,
      type: 'article',
      duration_minutes: 12,
      preview: sectionPosition === 1,
      summary: `Understand the purpose, architecture, and core concepts behind ${sectionTitle}.`,
    },
    {
      title: `${sectionTitle}: Guided Implementation`,
      type: 'video',
      duration_minutes: 22,
      preview: false,
      summary: `Build the central workflow for ${sectionTitle} using RawNode primitives.`,
    },
    {
      title: `${sectionTitle}: Production Exercise`,
      type: sectionPosition >= 4 ? 'project' : 'workshop',
      duration_minutes: 32,
      preview: false,
      summary: `Apply ${sectionTitle} in a production-shaped exercise with validation and operational checks.`,
    },
  ];
}

const dryRun = process.argv.includes('--dry-run');
const onlyCourse = String(
  process.argv.find((value) => value.startsWith('--course='))?.slice('--course='.length) || '',
).trim();

let courses = 0;
let sectionsCreated = 0;
let sectionsUpdated = 0;
let lessonsCreated = 0;
let lessonsUpdated = 0;
let missingCourses = 0;

try {
  await Mongo.connect(mongoUri(), {
    dbName: process.env.DB_NAME || 'rawnode',
    database: process.env.DB_NAME || 'rawnode',
  });

  for (const [courseSlug, sectionTitles] of Object.entries(OUTLINES)) {
    if (onlyCourse && courseSlug !== onlyCourse) continue;

    const course = await LearnCourse.findOne({ slug: courseSlug });

    if (!course) {
      missingCourses += 1;
      console.warn(`[RawNode Learn] Course '${courseSlug}' does not exist; curriculum skipped.`);
      continue;
    }

    courses += 1;
    let totalDuration = 0;
    let totalLessons = 0;

    for (let sectionIndex = 0; sectionIndex < sectionTitles.length; sectionIndex += 1) {
      const title = sectionTitles[sectionIndex];
      const position = sectionIndex + 1;
      const slug = slugify(title);
      const lessons = lessonsFor(title, position);
      const duration = lessons.reduce((sum, lesson) => sum + lesson.duration_minutes, 0);

      let section = await LearnCourseSection.findOne({
        course_id: course._id,
        slug,
      });

      const sectionPayload = {
        course_id: course._id,
        slug,
        title,
        summary: `A structured module covering ${title}.`,
        position,
        duration_minutes: duration,
        lesson_count: lessons.length,
        published: true,
        active: true,
        metadata: {
          official: true,
          source: 'rawnode-learn-curriculum-seed',
          starter_outline: true,
        },
      };

      if (!section) {
        if (!dryRun) section = await LearnCourseSection.create(sectionPayload);
        sectionsCreated += 1;
      } else {
        if (!dryRun) {
          await LearnCourseSection.updateOne(
            { _id: section._id },
            { $set: sectionPayload },
          );
          section = await LearnCourseSection.findOne({ _id: section._id });
        }
        sectionsUpdated += 1;
      }

      for (let lessonIndex = 0; lessonIndex < lessons.length; lessonIndex += 1) {
        const source = lessons[lessonIndex];
        const lessonPosition = lessonIndex + 1;
        const lessonSlug = slugify(source.title);

        const existing = await LearnLesson.findOne({
          course_id: course._id,
          slug: lessonSlug,
        });

        const lessonPayload = {
          course_id: course._id,
          section_id: section?._id,
          slug: lessonSlug,
          title: source.title,
          summary: source.summary,
          type: source.type,
          status: 'published',
          position: lessonPosition,
          duration_minutes: source.duration_minutes,
          preview: source.preview,
          free: (course.get?.('free') ?? course.free) !== false,
          published_at: existing?.published_at || new Date(),
          active: true,
          metadata: {
            official: true,
            source: 'rawnode-learn-curriculum-seed',
            starter_outline: true,
          },
        };

        if (!existing) {
          if (!dryRun) await LearnLesson.create(lessonPayload);
          lessonsCreated += 1;
        } else {
          if (!dryRun) {
            await LearnLesson.updateOne(
              { _id: existing._id },
              { $set: lessonPayload },
            );
          }
          lessonsUpdated += 1;
        }
      }

      totalDuration += duration;
      totalLessons += lessons.length;
    }

    if (!dryRun) {
      await LearnCourse.updateOne(
        { _id: course._id },
        {
          $set: {
            module_count: sectionTitles.length,
            lesson_count: totalLessons,
            duration_minutes: totalDuration,
            curriculum_version: Math.max(
              2,
              Number(course.get?.('curriculum_version') ?? course.curriculum_version ?? 1),
            ),
          },
        },
      );
    }
  }

  console.log(JSON.stringify({
    ok: true,
    dry_run: dryRun,
    course_filter: onlyCourse || null,
    courses,
    missing_courses: missingCourses,
    sections_created: sectionsCreated,
    sections_updated: sectionsUpdated,
    lessons_created: lessonsCreated,
    lessons_updated: lessonsUpdated,
  }, null, 2));
} finally {
  await Mongo.close().catch(() => {});
}
