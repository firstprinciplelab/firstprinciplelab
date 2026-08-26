'use strict';

// app/Services/Learn/CourseDetailService.js

import { ObjectId } from '#rawmongo';
import LearnCourse from '#models/LearnCourse.js';
import LearnEnrollment from '#models/LearnEnrollment.js';
import LearnCourseSection from '#models/LearnCourseSection.js';
import LearnLesson from '#models/LearnLesson.js';
import LearnLessonProgress from '#models/LearnLessonProgress.js';
import CourseCatalogService, {
  courseDto,
  enrollmentStatus,
  formatDuration,
  idOf,
} from '#app/Services/Learn/CourseCatalogService.js';

const LESSON_ICON = Object.freeze({
  article: 'tabler-file-text',
  video: 'tabler-player-play',
  hybrid: 'tabler-layout-dashboard',
  quiz: 'tabler-list-check',
  project: 'tabler-code',
  workshop: 'tabler-tool',
});

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function number(value, fallback = 0) {
  const output = Number(value);
  return Number.isFinite(output) ? output : fallback;
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(clean(value, 16).toLowerCase());
}

function plain(value) {
  if (!value) return {};
  if (typeof value.toJSON === 'function') return value.toJSON();
  if (typeof value.toObject === 'function') return value.toObject();
  return { ...value };
}

function objectId(value) {
  const id = idOf(value);
  return ObjectId?.isValid?.(id) ? new ObjectId(id) : value;
}

function titleCase(value) {
  return clean(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function compactCount(value) {
  const count = Math.max(0, Math.trunc(number(value, 0)));

  try {
    return new Intl.NumberFormat('en', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(count);
  } catch {
    return String(count);
  }
}

function paragraphs(value) {
  return clean(value, 20000)
    .split(/\n{2,}/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 40);
}

function httpError(status, message, code, details = null) {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  error.code = code;
  error.details = details;
  return error;
}

function progressStatus(progress) {
  if (!progress) return 'not_started';
  if (progress.status === 'completed' || number(progress.progress_percent) >= 100) {
    return 'completed';
  }
  if (progress.status === 'in_progress' || number(progress.progress_percent) > 0) {
    return 'in_progress';
  }
  return 'not_started';
}

function lessonDto(lesson, progress, context = {}) {
  const row = plain(lesson);
  const status = progressStatus(progress);
  const completed = status === 'completed';
  const type = clean(row.type || 'article', 40);
  const enrolled = context.enrolled === true;
  const preview = row.preview === true;

  return {
    id: idOf(row._id ?? row.id),
    course_id: idOf(row.course_id),
    section_id: idOf(row.section_id),
    slug: clean(row.slug, 180),
    title: clean(row.title, 220),
    summary: clean(row.summary, 1600),
    type,
    type_label: titleCase(type),
    icon: clean(row.icon || LESSON_ICON[type] || 'tabler-file-text', 80),
    position: Math.max(0, number(row.position, 0)),
    duration_minutes: Math.max(0, number(row.duration_minutes, 0)),
    duration_display: formatDuration(row.duration_minutes),
    preview,
    free: row.free !== false,
    video_url: clean(row.video_url, 1600),
    poster_url: clean(row.poster_url, 1600),
    article_view: clean(row.article_view, 400),
    repository_url: clean(row.repository_url, 1600),
    resources: Array.isArray(row.resources) ? row.resources : [],
    status,
    progress_percent: Math.max(0, Math.min(100, number(progress?.progress_percent, 0))),
    completed,
    locked: !enrolled && !preview,
    can_complete: enrolled,
  };
}

function sectionDto(section, lessons = []) {
  const row = plain(section);
  const completedLessons = lessons.filter((lesson) => lesson.completed).length;
  const duration = lessons.reduce(
    (total, lesson) => total + number(lesson.duration_minutes, 0),
    0,
  );

  return {
    id: idOf(row._id ?? row.id),
    course_id: idOf(row.course_id),
    slug: clean(row.slug, 180),
    title: clean(row.title, 180),
    summary: clean(row.summary, 1200),
    position: Math.max(0, number(row.position, 0)),
    duration_minutes: Math.max(0, duration || number(row.duration_minutes, 0)),
    duration_display: formatDuration(duration || row.duration_minutes),
    lesson_count: lessons.length,
    completed_lessons: completedLessons,
    complete: lessons.length > 0 && completedLessons === lessons.length,
    progress_percent: lessons.length
      ? Math.round((completedLessons / lessons.length) * 100)
      : 0,
    lessons,
  };
}

function relatedCourseDto(course) {
  const row = plain(course);

  return {
    id: idOf(row._id ?? row.id),
    slug: clean(row.slug, 180),
    title: clean(row.title, 180),
    summary: clean(row.summary, 420),
    category_label: clean(row.category_label || titleCase(row.category), 100),
    level_label: titleCase(row.level || 'beginner'),
    format_label: titleCase(row.format || 'mixed'),
    icon: clean(row.icon || 'tabler-school', 80),
    tone: clean(row.tone || 'primary', 32),
    duration_display: formatDuration(row.duration_minutes),
    lesson_count: Math.max(0, Math.trunc(number(row.lesson_count, 0))),
    detail_url: `/learn/courses/${encodeURIComponent(row.slug || idOf(row._id))}`,
  };
}

export default class CourseDetailService {
  constructor({ catalog = null, logger = console, events = null } = {}) {
    this.catalog = catalog || new CourseCatalogService({ logger });
    this.logger = logger;
    this.events = events;
  }

  async publishedCourseBySlug(slug) {
    const now = new Date();

    return LearnCourse.findOne({
      slug: LearnCourse.normalizeSlug(slug),
      active: true,
      status: 'published',
      archived_at: null,
      visibility: { $in: ['public', 'unlisted', null] },
      $or: [
        { published_at: null },
        { published_at: { $lte: now } },
      ],
    });
  }

  async publishedCourseById(id) {
    const now = new Date();

    return LearnCourse.findOne({
      _id: objectId(id),
      active: true,
      status: 'published',
      archived_at: null,
      visibility: { $in: ['public', 'unlisted', null] },
      $or: [
        { published_at: null },
        { published_at: { $lte: now } },
      ],
    });
  }

  async curriculum(course, context = {}) {
    const courseId = course?.get?.('_id') ?? course?._id;
    const uid = clean(context.userId, 100);
    const enrolled = context.enrollment && context.enrollment.status !== 'saved';

    const [sections, lessons] = await Promise.all([
      LearnCourseSection.find({
        course_id: courseId,
        active: true,
        published: true,
      }).sort({ position: 1, createdAt: 1 }).toArray(),

      LearnLesson.find({
        course_id: courseId,
        active: true,
        status: 'published',
      }).sort({ position: 1, createdAt: 1 }).toArray(),
    ]);

    let progressMap = new Map();

    if (uid && lessons.length) {
      const rows = await LearnLessonProgress.find({
        user_id: uid,
        course_id: courseId,
        active: true,
      }).toArray();

      progressMap = new Map(
        rows.map((row) => [idOf(row.lesson_id), row]),
      );
    }

    const lessonsBySection = new Map();

    for (const lesson of lessons) {
      const key = idOf(lesson.section_id);
      if (!lessonsBySection.has(key)) lessonsBySection.set(key, []);
      lessonsBySection.get(key).push(
        lessonDto(lesson, progressMap.get(idOf(lesson._id)), { enrolled }),
      );
    }

    const output = sections.map((section) =>
      sectionDto(section, lessonsBySection.get(idOf(section._id)) || []),
    );

    const sectionIds = new Set(output.map((section) => section.id));
    const orphaned = lessons
      .filter((lesson) => !sectionIds.has(idOf(lesson.section_id)))
      .map((lesson) => lessonDto(
        lesson,
        progressMap.get(idOf(lesson._id)),
        { enrolled },
      ));

    if (orphaned.length) {
      output.push(sectionDto({
        _id: `uncategorized-${idOf(courseId)}`,
        course_id: courseId,
        slug: 'additional-lessons',
        title: 'Additional Lessons',
        summary: '',
        position: Number.MAX_SAFE_INTEGER,
      }, orphaned));
    }

    return output;
  }

  async related(course, limit = 3) {
    const row = plain(course);
    const rows = await LearnCourse.find({
      _id: { $ne: course?.get?.('_id') ?? course?._id },
      category: row.category,
      active: true,
      status: 'published',
      archived_at: null,
      visibility: { $in: ['public', null] },
      $or: [
        { published_at: null },
        { published_at: { $lte: new Date() } },
      ],
    })
      .sort({ featured: -1, enrollment_count: -1, published_at: -1 })
      .limit(Math.max(1, Math.min(6, number(limit, 3))))
      .toArray();

    return rows.map(relatedCourseDto);
  }

  async detail(slug, context = {}) {
    const startedAt = Date.now();
    const course = await this.publishedCourseBySlug(slug);
    if (!course) return null;

    const uid = clean(context.userId, 100);
    const courseId = course?.get?.('_id') ?? course?._id;

    const enrollment = uid
      ? await LearnEnrollment.findOne({
          user_id: uid,
          course_id: courseId,
          active: true,
        })
      : null;

    const [sections, related] = await Promise.all([
      this.curriculum(course, { userId: uid, enrollment }),
      this.related(course, 3),
    ]);

    const row = plain(course);
    const base = courseDto(course, enrollment);
    const enrolled = Boolean(enrollment && enrollment.status !== 'saved');
    const lessons = sections.flatMap((section) => section.lessons);
    const completedLessons = lessons.filter((lesson) => lesson.completed).length;
    const totalLessons = lessons.length || base.lesson_count;
    const computedProgress = totalLessons
      ? Math.round((completedLessons / totalLessons) * 100)
      : base.progress_percent;

    const requestedLastLesson = clean(enrollment?.last_lesson_slug, 180);
    const currentLesson = lessons.find((lesson) => lesson.slug === requestedLastLesson)
      || lessons.find((lesson) => !lesson.completed && !lesson.locked)
      || lessons.find((lesson) => lesson.preview)
      || lessons[0]
      || null;

    const metadata = row.metadata && typeof row.metadata === 'object'
      ? row.metadata
      : {};

    const result = {
      course: {
        ...base,
        description: clean(row.description, 20000),
        description_paragraphs: paragraphs(row.description || row.summary),
        language: clean(row.language || metadata.language || 'English', 80),
        captions: row.captions === true || metadata.captions === true,
        audience: Array.isArray(row.audience) ? row.audience : [],
        learning_paths: Array.isArray(row.learning_paths) && row.learning_paths.length
          ? row.learning_paths
          : (row.learning_path ? [row.learning_path] : []),
        visibility: clean(row.visibility || 'public', 40),
        published_at: row.published_at || null,
        repository_url: clean(row.repository_url || metadata.repository_url, 1600),
        support_url: clean(row.support_url || metadata.support_url, 1600),
        preview_video_url: clean(row.preview_video_url || metadata.preview_video_url, 1600),
        preview_poster_url: clean(
          row.preview_poster_url || row.thumbnail_url || row.cover_image || metadata.preview_poster_url,
          1600,
        ),
        curriculum_version: Math.max(1, Math.trunc(number(row.curriculum_version, 1))),
        instructor: {
          name: clean(row.instructor?.name || 'RawNode Core Team', 120),
          title: clean(row.instructor?.title || 'Framework Maintainers', 160),
          avatar_url: clean(row.instructor?.avatar_url || row.instructor?.avatar, 1200),
          bio: clean(row.instructor?.bio, 1200),
        },
        enrollment_status: enrollmentStatus(enrollment),
        enrolled,
        bookmarked: enrollment?.bookmarked === true,
        progress_percent: Math.max(base.progress_percent, computedProgress),
        completed_lessons: completedLessons,
        total_lessons: totalLessons,
        current_lesson: currentLesson,
      },
      sections,
      related,
      enrollment: enrollment ? {
        id: idOf(enrollment._id),
        status: enrollmentStatus(enrollment),
        bookmarked: enrollment.bookmarked === true,
        progress_percent: Math.max(base.progress_percent, computedProgress),
        completed_lessons: completedLessons,
        total_lessons: totalLessons,
        last_lesson_slug: clean(enrollment.last_lesson_slug, 180),
        started_at: enrollment.started_at || null,
        last_activity_at: enrollment.last_activity_at || null,
        completed_at: enrollment.completed_at || null,
      } : null,
      summary: {
        sections: sections.length,
        lessons: totalLessons,
        completed_lessons: completedLessons,
        duration_minutes: lessons.reduce(
          (total, lesson) => total + number(lesson.duration_minutes, 0),
          0,
        ) || base.duration_minutes,
        duration_display: formatDuration(
          lessons.reduce((total, lesson) => total + number(lesson.duration_minutes, 0), 0)
            || base.duration_minutes,
        ),
      },
      permissions: {
        authenticated: Boolean(uid),
        enrolled,
        can_enroll: Boolean(uid && !enrolled),
        can_bookmark: Boolean(uid),
        can_restart: Boolean(uid && enrolled && enrollmentStatus(enrollment) === 'completed'),
        can_update_progress: Boolean(uid && enrolled),
      },
    };

    const durationMs = Date.now() - startedAt;
    const slowMs = Math.max(
      1,
      Number(process.env.LEARN_COURSE_DETAIL_SLOW_MS || 120),
    );

    if (durationMs >= slowMs) {
      this.logger?.warn?.('[RawNode Learn] Slow course detail query.', {
        slug: clean(slug, 180),
        duration_ms: durationMs,
        sections: result.sections.length,
        lessons: result.summary.lessons,
        authenticated: Boolean(uid),
      });
    }

    return result;
  }

  async enrollmentFor(userId, courseId, { includeInactive = true } = {}) {
    const query = {
      user_id: clean(userId, 100),
      course_id: objectId(courseId),
    };

    if (!includeInactive) query.active = true;
    return LearnEnrollment.findOne(query);
  }

  async enroll(courseId, context = {}) {
    const uid = clean(context.userId, 100);
    if (!uid) throw httpError(401, 'Sign in to start this course.', 'LEARN_AUTH_REQUIRED');

    const course = await this.publishedCourseById(courseId);
    if (!course) throw httpError(404, 'Course not found.', 'LEARN_COURSE_NOT_FOUND');

    const courseObjectId = course?.get?.('_id') ?? course?._id;
    const now = new Date();
    const totalLessons = await LearnLesson.find({
      course_id: courseObjectId,
      active: true,
      status: 'published',
    }).toArray().then((rows) => rows.length);

    const existing = await this.enrollmentFor(uid, courseObjectId, { includeInactive: true });
    const alreadyCounted = Boolean(
      existing && existing.active !== false && existing.status !== 'saved',
    );

    let enrollment;

    if (!existing) {
      enrollment = await LearnEnrollment.create({
        user_id: uid,
        course_id: courseObjectId,
        status: 'enrolled',
        progress_percent: 0,
        completed_lessons: 0,
        total_lessons: totalLessons,
        started_at: now,
        last_activity_at: now,
        bookmarked: false,
        active: true,
      });
    } else {
      await LearnEnrollment.updateOne(
        { _id: existing._id },
        {
          $set: {
            status: number(existing.progress_percent, 0) > 0 ? 'in_progress' : 'enrolled',
            total_lessons: totalLessons,
            started_at: existing.started_at || now,
            last_activity_at: now,
            active: true,
            completed_at: number(existing.progress_percent, 0) >= 100
              ? existing.completed_at || now
              : null,
          },
        },
      );

      enrollment = await LearnEnrollment.findOne({ _id: existing._id });
    }

    if (!alreadyCounted) {
      await LearnCourse.updateOne(
        { _id: courseObjectId },
        { $inc: { enrollment_count: 1 } },
      );
    }

    await this.emit('learn.course.enrolled', {
      user_id: uid,
      course_id: idOf(courseObjectId),
      enrollment_id: idOf(enrollment?._id),
    });

    return {
      ok: true,
      message: 'You are enrolled in this course.',
      course_id: idOf(courseObjectId),
      enrollment: {
        id: idOf(enrollment?._id),
        status: enrollmentStatus(enrollment),
        progress_percent: Math.max(0, number(enrollment?.progress_percent, 0)),
        bookmarked: enrollment?.bookmarked === true,
      },
    };
  }

  async setBookmark(courseId, payload = {}, context = {}) {
    const uid = clean(context.userId, 100);
    if (!uid) throw httpError(401, 'Sign in to save this course.', 'LEARN_AUTH_REQUIRED');

    const course = await this.publishedCourseById(courseId);
    if (!course) throw httpError(404, 'Course not found.', 'LEARN_COURSE_NOT_FOUND');

    const courseObjectId = course?.get?.('_id') ?? course?._id;
    const existing = await this.enrollmentFor(uid, courseObjectId, { includeInactive: true });
    const requested = payload.bookmarked === undefined
      ? !(existing?.bookmarked === true)
      : bool(payload.bookmarked, false);

    let enrollment;

    if (!existing) {
      enrollment = await LearnEnrollment.create({
        user_id: uid,
        course_id: courseObjectId,
        status: 'saved',
        bookmarked: requested,
        bookmarked_at: requested ? new Date() : null,
        active: requested,
        progress_percent: 0,
        completed_lessons: 0,
        total_lessons: 0,
        last_activity_at: new Date(),
      });
    } else {
      const bookmarkOnly = existing.status === 'saved'
        && number(existing.progress_percent, 0) === 0;

      await LearnEnrollment.updateOne(
        { _id: existing._id },
        {
          $set: {
            bookmarked: requested,
            bookmarked_at: requested ? (existing.bookmarked_at || new Date()) : null,
            active: bookmarkOnly ? requested : true,
            last_activity_at: new Date(),
          },
        },
      );

      enrollment = await LearnEnrollment.findOne({ _id: existing._id });
    }

    await this.emit('learn.course.bookmarked', {
      user_id: uid,
      course_id: idOf(courseObjectId),
      bookmarked: requested,
    });

    return {
      ok: true,
      message: requested ? 'Course saved.' : 'Course removed from saved courses.',
      course_id: idOf(courseObjectId),
      bookmarked: requested,
      enrollment_status: enrollmentStatus(enrollment),
    };
  }

  async restart(courseId, context = {}) {
    const uid = clean(context.userId, 100);
    if (!uid) throw httpError(401, 'Sign in to restart this course.', 'LEARN_AUTH_REQUIRED');

    const course = await this.publishedCourseById(courseId);
    if (!course) throw httpError(404, 'Course not found.', 'LEARN_COURSE_NOT_FOUND');

    const courseObjectId = course?.get?.('_id') ?? course?._id;
    const enrollment = await this.enrollmentFor(uid, courseObjectId, { includeInactive: false });

    if (!enrollment || enrollment.status === 'saved') {
      throw httpError(409, 'Enroll in the course before restarting it.', 'LEARN_ENROLLMENT_REQUIRED');
    }

    await LearnLessonProgress.updateMany(
      {
        user_id: uid,
        course_id: courseObjectId,
      },
      {
        $set: {
          status: 'not_started',
          progress_percent: 0,
          last_position_seconds: 0,
          started_at: null,
          completed_at: null,
          last_activity_at: new Date(),
          active: true,
        },
      },
    );

    await LearnEnrollment.updateOne(
      { _id: enrollment._id },
      {
        $set: {
          status: 'enrolled',
          progress_percent: 0,
          completed_lessons: 0,
          current_section_id: null,
          current_lesson_id: null,
          last_lesson_slug: '',
          started_at: new Date(),
          last_activity_at: new Date(),
          completed_at: null,
          active: true,
        },
      },
    );

    await this.emit('learn.course.restarted', {
      user_id: uid,
      course_id: idOf(courseObjectId),
    });

    return {
      ok: true,
      message: 'Course progress was restarted.',
      course_id: idOf(courseObjectId),
      progress_percent: 0,
      completed_lessons: 0,
    };
  }

  async setLessonProgress(courseId, lessonId, payload = {}, context = {}) {
    const uid = clean(context.userId, 100);
    if (!uid) throw httpError(401, 'Sign in to update lesson progress.', 'LEARN_AUTH_REQUIRED');

    const course = await this.publishedCourseById(courseId);
    if (!course) throw httpError(404, 'Course not found.', 'LEARN_COURSE_NOT_FOUND');

    const courseObjectId = course?.get?.('_id') ?? course?._id;
    const lesson = await LearnLesson.findOne({
      _id: objectId(lessonId),
      course_id: courseObjectId,
      active: true,
      status: 'published',
    });

    if (!lesson) {
      throw httpError(404, 'Lesson not found.', 'LEARN_LESSON_NOT_FOUND');
    }

    const enrollment = await this.enrollmentFor(uid, courseObjectId, { includeInactive: false });
    if (!enrollment || enrollment.status === 'saved') {
      throw httpError(409, 'Enroll in this course before tracking progress.', 'LEARN_ENROLLMENT_REQUIRED');
    }

    const completed = bool(payload.completed, false);
    const progressPercent = completed
      ? 100
      : Math.max(0, Math.min(99, number(payload.progress_percent, 0)));
    const now = new Date();

    const existing = await LearnLessonProgress.findOne({
      user_id: uid,
      course_id: courseObjectId,
      lesson_id: lesson._id,
    });

    const progressPayload = {
      user_id: uid,
      course_id: courseObjectId,
      section_id: lesson.section_id,
      lesson_id: lesson._id,
      status: completed ? 'completed' : (progressPercent > 0 ? 'in_progress' : 'not_started'),
      progress_percent: progressPercent,
      started_at: existing?.started_at || (progressPercent > 0 ? now : null),
      last_activity_at: now,
      completed_at: completed ? (existing?.completed_at || now) : null,
      active: true,
    };

    if (!existing) {
      await LearnLessonProgress.create(progressPayload);
    } else {
      await LearnLessonProgress.updateOne(
        { _id: existing._id },
        { $set: progressPayload },
      );
    }

    const [allLessons, completedRows] = await Promise.all([
      LearnLesson.find({
        course_id: courseObjectId,
        active: true,
        status: 'published',
      }).toArray(),

      LearnLessonProgress.find({
        user_id: uid,
        course_id: courseObjectId,
        status: 'completed',
        active: true,
      }).toArray(),
    ]);

    const totalLessons = allLessons.length;
    const completedLessons = Math.min(totalLessons, completedRows.length);
    const courseProgress = totalLessons
      ? Math.round((completedLessons / totalLessons) * 100)
      : 0;
    const courseCompleted = totalLessons > 0 && completedLessons >= totalLessons;

    await LearnEnrollment.updateOne(
      { _id: enrollment._id },
      {
        $set: {
          status: courseCompleted
            ? 'completed'
            : (courseProgress > 0 ? 'in_progress' : 'enrolled'),
          progress_percent: courseProgress,
          completed_lessons: completedLessons,
          total_lessons: totalLessons,
          current_section_id: lesson.section_id,
          current_lesson_id: lesson._id,
          last_lesson_slug: lesson.slug,
          last_activity_at: now,
          completed_at: courseCompleted ? (enrollment.completed_at || now) : null,
          active: true,
        },
      },
    );

    await this.emit('learn.lesson.progressed', {
      user_id: uid,
      course_id: idOf(courseObjectId),
      lesson_id: idOf(lesson._id),
      completed,
      course_progress_percent: courseProgress,
    });

    return {
      ok: true,
      message: completed ? 'Lesson completed.' : 'Lesson marked incomplete.',
      lesson: {
        id: idOf(lesson._id),
        slug: lesson.slug,
        completed,
        progress_percent: progressPercent,
      },
      course: {
        id: idOf(courseObjectId),
        progress_percent: courseProgress,
        completed_lessons: completedLessons,
        total_lessons: totalLessons,
        completed: courseCompleted,
      },
    };
  }

  async emit(event, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') {
        await this.events.dispatch(event, payload);
      } else if (typeof this.events?.emit === 'function') {
        await this.events.emit(event, payload);
      }
    } catch (error) {
      this.logger?.warn?.('[RawNode Learn] Event dispatch failed.', {
        event,
        message: error?.message || String(error),
      });
    }
  }
}
