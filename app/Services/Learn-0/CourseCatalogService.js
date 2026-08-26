'use strict';

// app/Services/Learn/CourseCatalogService.js

import { performance } from 'node:perf_hooks';

import LearnCourse from '#models/LearnCourse.js';
import LearnEnrollment from '#models/LearnEnrollment.js';

const LEVELS = new Set([
  'beginner',
  'intermediate',
  'advanced',
  'all-levels',
]);

const FORMATS = new Set([
  'article',
  'video',
  'hybrid',
  'project',
  'workshop',
]);

const MODES = new Set([
  'all',
  'enrolled',
  'saved',
  'completed',
]);

const SORTS = new Set([
  'featured',
  'newest',
  'popular',
  'rating',
  'duration-asc',
  'duration-desc',
]);

const DEFAULT_ACCENT = '#69b957';
const DEFAULT_ICON = 'tabler-school';

function clean(value, max = 500) {
  return String(value ?? '')
    .replace(/\0/g, '')
    .trim()
    .slice(0, max);
}

function clamp(value, min, max, fallback = min) {
  const number = Number(value);

  if (!Number.isFinite(number)) return fallback;

  return Math.max(min, Math.min(max, Math.trunc(number)));
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'boolean') return value;

  return ['1', 'true', 'yes', 'on'].includes(
    String(value).trim().toLowerCase(),
  );
}

function value(model, key, fallback = null) {
  try {
    const result = model?.get?.(key);

    return result === undefined ? fallback : result;
  } catch {
    const result = model?.[key];

    return result === undefined ? fallback : result;
  }
}

function idOf(input) {
  if (input === undefined || input === null) return '';

  if (
    typeof input === 'string' ||
    typeof input === 'number' ||
    typeof input === 'bigint'
  ) {
    return String(input);
  }

  try {
    if (typeof input?.toHexString === 'function') {
      return input.toHexString();
    }
  } catch {}

  if (typeof input?.get === 'function') {
    const id = input.get('_id') ?? input.get('id');

    if (id !== undefined && id !== null) return idOf(id);
  }

  if (input._id !== undefined && input._id !== null) {
    return idOf(input._id);
  }

  if (input.id !== undefined && input.id !== null) {
    return idOf(input.id);
  }

  try {
    return String(input);
  } catch {
    return '';
  }
}

function userId(actor) {
  return idOf(
    actor?._id ??
    actor?.id ??
    actor?.user_id ??
    actor?.userId ??
    actor,
  );
}

function escapeRegex(valueToEscape) {
  return String(valueToEscape || '')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeAccent(input) {
  const accent = clean(input, 16);

  return /^#[0-9a-f]{6}$/i.test(accent)
    ? accent.toLowerCase()
    : DEFAULT_ACCENT;
}

function safeIcon(input) {
  const icon = clean(input, 80);

  return /^tabler-[a-z0-9-]+$/i.test(icon)
    ? icon.toLowerCase()
    : DEFAULT_ICON;
}

function toPlain(model) {
  if (!model) return null;

  try {
    if (typeof model.toJSON === 'function') return model.toJSON();
  } catch {}

  try {
    if (typeof model.toObject === 'function') return model.toObject();
  } catch {}

  return model?._doc || model;
}

function durationDisplay(minutes) {
  const total = Math.max(0, Number(minutes || 0));

  if (total < 60) {
    return `${Math.max(1, Math.round(total))} min`;
  }

  const hours = Math.floor(total / 60);
  const remaining = Math.round(total % 60);

  if (!remaining) return `${hours} hr${hours === 1 ? '' : 's'}`;

  return `${hours} hr ${remaining} min`;
}

function titleCase(input) {
  return clean(input, 120)
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function httpError(status, message, code, details = null) {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  error.code = code;
  error.details = details;
  return error;
}

function normalizeOptions(input = {}) {
  const q = clean(input.q || input.search, 160);
  const category = clean(input.category, 80).toLowerCase();
  const levelRaw = clean(input.level, 32).toLowerCase();
  const formatRaw = clean(input.format, 32).toLowerCase();
  const modeRaw = clean(input.mode, 32).toLowerCase();
  const sortRaw = clean(input.sort, 32).toLowerCase();
  const learningPath = clean(
    input.learning_path ?? input.learningPath,
    120,
  ).toLowerCase();

  return {
    q,
    category,
    learningPath,
    level: LEVELS.has(levelRaw) ? levelRaw : '',
    format: FORMATS.has(formatRaw) ? formatRaw : '',
    mode: MODES.has(modeRaw) ? modeRaw : 'all',
    sort: SORTS.has(sortRaw) ? sortRaw : 'featured',
    featured: bool(input.featured, false),
    hideCompleted: bool(
      input.hide_completed ?? input.hideCompleted,
      false,
    ),
    page: clamp(input.page, 1, 100000, 1),
    perPage: clamp(
      input.per_page ?? input.perPage,
      6,
      24,
      9,
    ),
  };
}

const LEARNING_PATHS = Object.freeze([
  Object.freeze({
    id: 'backend-developer',
    title: 'Backend Developer',
    summary:
      'Master RawNode HTTP, controllers, validation, RawMongo, authentication, testing, and production deployment.',
    icon: 'tabler-server-2',
    accent: '#69b957',
    course_count: 8,
    url: '/learn/courses?learning_path=backend-developer',
  }),
  Object.freeze({
    id: 'full-stack-developer',
    title: 'Full-Stack Developer',
    summary:
      'Build with server MVC, browser-native Reactive MVC, RNV views, Live components, and shared application conventions.',
    icon: 'tabler-stack-2',
    accent: '#78d1bd',
    course_count: 10,
    url: '/learn/courses?learning_path=full-stack-developer',
  }),
  Object.freeze({
    id: 'realtime-engineer',
    title: 'Realtime Engineer',
    summary:
      'Design resilient WebSocket, events, Redis, TCP, UDP, presence, and multi-worker realtime systems.',
    icon: 'tabler-broadcast',
    accent: '#9bcfff',
    course_count: 7,
    url: '/learn/courses?learning_path=realtime-engineer',
  }),
  Object.freeze({
    id: 'platform-engineer',
    title: 'Platform Engineer',
    summary:
      'Operate RawNode with security boundaries, diagnostics, metrics, process management, runbooks, and production hardening.',
    icon: 'tabler-topology-star-3',
    accent: '#d7bd73',
    course_count: 9,
    url: '/learn/courses?learning_path=platform-engineer',
  }),
]);

export default class CourseCatalogService {
  constructor(options = {}) {
    this.logger = options.logger || console;
    this.events = options.events || null;
    this.slowMs = Math.max(
      10,
      Number(
        options.slowMs ||
        process.env.LEARN_CATALOG_SLOW_MS ||
        120,
      ),
    );
  }

  publishedQuery() {
    return LearnCourse
      .published()
      .whereGroup((query) => {
        query
          .where('published_at', '<=', new Date())
          .orWhere('published_at', null);
      });
  }

  applySort(query, sort) {
    switch (sort) {
      case 'newest':
        return query.orderBy('published_at', 'desc');

      case 'popular':
        return query
          .orderBy('enrollment_count', 'desc')
          .orderBy('rating_average', 'desc');

      case 'rating':
        return query
          .orderBy('rating_average', 'desc')
          .orderBy('rating_count', 'desc');

      case 'duration-asc':
        return query.orderBy('duration_minutes', 'asc');

      case 'duration-desc':
        return query.orderBy('duration_minutes', 'desc');

      case 'featured':
      default:
        return query
          .orderBy('featured', 'desc')
          .orderBy('published_at', 'desc');
    }
  }

  async courseScopeForMode(uid, mode, hideCompleted = false) {
    if (!uid) return null;

    /*
     * The public catalogue contains courses the learner has never enrolled in.
     * Therefore, "hide completed" in all-courses mode must exclude only the
     * learner's completed course IDs instead of converting the whole catalogue
     * into an enrollment-only result set.
     */
    if (mode === 'all') {
      if (!hideCompleted) return null;

      const completed = await LearnEnrollment
        .forUser(uid)
        .where('status', 'completed')
        .get();

      return {
        include: null,
        exclude: [
          ...new Set(
            completed
              .map((enrollment) => idOf(value(enrollment, 'course_id')))
              .filter(Boolean),
          ),
        ],
      };
    }

    let query = LearnEnrollment.forUser(uid);

    if (mode === 'saved') {
      query = query.where('bookmarked', true);
    } else if (mode === 'completed') {
      query = query.where('status', 'completed');
    } else if (mode === 'enrolled') {
      query = query.whereIn('status', [
        'active',
        'paused',
        'completed',
      ]);
    }

    if (hideCompleted && mode !== 'completed') {
      query = query.where('status', '!=', 'completed');
    }

    const enrollments = await query.get();

    return {
      include: [
        ...new Set(
          enrollments
            .map((enrollment) => idOf(value(enrollment, 'course_id')))
            .filter(Boolean),
        ),
      ],
      exclude: null,
    };
  }

  async enrollmentMap(uid, courseIds) {
    if (!uid || !courseIds.length) return new Map();

    const enrollments = await LearnEnrollment
      .forUser(uid)
      .whereIn('course_id', courseIds)
      .get();

    return new Map(
      enrollments.map((enrollment) => [
        idOf(value(enrollment, 'course_id')),
        enrollment,
      ]),
    );
  }

  courseDto(course, enrollment = null) {
    const raw = toPlain(course) || {};
    const courseId = idOf(raw._id ?? raw.id ?? course);
    const enrollmentRaw = toPlain(enrollment);
    const progress = Math.max(
      0,
      Math.min(
        100,
        Number(enrollmentRaw?.progress_percent || 0),
      ),
    );

    const status = clean(enrollmentRaw?.status, 32) || null;
    const hasStarted = ['active', 'paused', 'completed'].includes(status);

    return {
      id: courseId,
      title: clean(raw.title, 180),
      slug: clean(raw.slug, 200),
      summary: clean(raw.summary, 500),
      description: clean(raw.description, 20000),
      category: clean(raw.category, 80) || 'fundamentals',
      category_label: titleCase(raw.category || 'fundamentals'),
      level: clean(raw.level, 32) || 'beginner',
      level_label: titleCase(raw.level || 'beginner'),
      format: clean(raw.format, 32) || 'hybrid',
      format_label: titleCase(raw.format || 'hybrid'),
      language: clean(raw.language, 16) || 'en',
      rawnode_version: clean(raw.rawnode_version, 40) || '1.x',
      tags: Array.isArray(raw.tags)
        ? raw.tags.map((tag) => clean(tag, 80)).filter(Boolean)
        : [],
      instructor: {
        name: clean(raw.instructor?.name, 160) || 'RawNode Team',
        title: clean(raw.instructor?.title, 160) || 'Framework maintainers',
        avatar: clean(raw.instructor?.avatar, 1000),
      },
      icon: safeIcon(raw.icon),
      accent: safeAccent(raw.accent),
      cover_image: clean(raw.cover_image, 1000),
      cover_alt:
        clean(raw.cover_alt, 255) || clean(raw.title, 180),
      duration_minutes: Math.max(0, Number(raw.duration_minutes || 0)),
      duration_display: durationDisplay(raw.duration_minutes),
      lesson_count: Math.max(0, Number(raw.lesson_count || 0)),
      project_count: Math.max(0, Number(raw.project_count || 0)),
      rating_average: Math.max(
        0,
        Math.min(5, Number(raw.rating_average || 0)),
      ),
      rating_count: Math.max(0, Number(raw.rating_count || 0)),
      enrollment_count: Math.max(0, Number(raw.enrollment_count || 0)),
      featured: raw.featured === true,
      free: raw.free !== false,
      certificate: raw.certificate === true,
      learning_path: clean(raw.learning_path, 120),
      outcomes: Array.isArray(raw.outcomes)
        ? raw.outcomes.map((item) => clean(item, 500)).filter(Boolean)
        : [],
      prerequisites: Array.isArray(raw.prerequisites)
        ? raw.prerequisites.map((item) => clean(item, 500)).filter(Boolean)
        : [],
      curriculum: Array.isArray(raw.curriculum)
        ? raw.curriculum
        : [],
      published_at: raw.published_at || null,
      enrollment: enrollmentRaw
        ? {
            status,
            progress_percent: progress,
            completed_lessons: Math.max(
              0,
              Number(enrollmentRaw.completed_lessons || 0),
            ),
            total_lessons: Math.max(
              0,
              Number(
                enrollmentRaw.total_lessons ||
                raw.lesson_count ||
                0,
              ),
            ),
            current_lesson: clean(
              enrollmentRaw.current_lesson,
              240,
            ),
            bookmarked: enrollmentRaw.bookmarked === true,
            last_activity_at:
              enrollmentRaw.last_activity_at || null,
            completed_at: enrollmentRaw.completed_at || null,
          }
        : null,
      is_bookmarked: enrollmentRaw?.bookmarked === true,
      is_enrolled: hasStarted,
      is_completed: status === 'completed',
      progress_percent: progress,
      cta_label:
        status === 'completed'
          ? 'Review course'
          : hasStarted
            ? 'Continue learning'
            : 'Start course',
      details_url: `/learn/courses/${encodeURIComponent(raw.slug || '')}`,
    };
  }

  emptyList(options, extra = {}) {
    return {
      data: [],
      meta: {
        total: 0,
        per_page: options.perPage,
        current_page: options.page,
        last_page: 0,
        from: 0,
        to: 0,
      },
      filters: options,
      ...extra,
    };
  }

  async list(actor = null, input = {}) {
    const started = performance.now();
    const options = normalizeOptions(input);
    const uid = userId(actor);

    if (
      options.mode !== 'all' &&
      !uid
    ) {
      return this.emptyList(options, {
        auth_required: true,
      });
    }

    let query = this.publishedQuery();

    if (options.q) {
      const expression = new RegExp(
        escapeRegex(options.q),
        'i',
      );

      query = query.where({
        $or: [
          { title: expression },
          { summary: expression },
          { description: expression },
          { category: expression },
          { tags: expression },
        ],
      });
    }

    if (options.category) {
      query = query.where('category', options.category);
    }

    if (options.learningPath) {
      query = query.where('learning_path', options.learningPath);
    }

    if (options.level) {
      query = query.where('level', options.level);
    }

    if (options.format) {
      query = query.where('format', options.format);
    }

    if (options.featured) {
      query = query.where('featured', true);
    }

    const modeScope = await this.courseScopeForMode(
      uid,
      options.mode,
      options.hideCompleted,
    );

    if (modeScope?.include && !modeScope.include.length) {
      return this.emptyList(options);
    }

    if (modeScope?.include) {
      query = query.whereIn('_id', modeScope.include);
    }

    if (modeScope?.exclude?.length) {
      query = query.whereNotIn('_id', modeScope.exclude);
    }

    query = this.applySort(query, options.sort);

    const result = await query.paginate(
      options.perPage,
      options.page,
    );

    const ids = result.data
      .map((course) => idOf(course))
      .filter(Boolean);

    const enrollmentMap = await this.enrollmentMap(uid, ids);

    const data = result.data.map((course) => {
      const courseId = idOf(course);

      return this.courseDto(
        course,
        enrollmentMap.get(courseId) || null,
      );
    });

    const durationMs = performance.now() - started;

    if (durationMs >= this.slowMs) {
      this.logger?.warn?.(
        '[Learn Courses] Slow catalog query.',
        {
          duration_ms: Number(durationMs.toFixed(2)),
          filters: options,
          result_count: data.length,
        },
      );
    }

    return {
      data,
      meta: result.meta,
      filters: options,
      duration_ms: Number(durationMs.toFixed(2)),
    };
  }

  async categories() {
    const categories = await LearnCourse
      .native()
      .distinct('category', {
        status: 'published',
        visibility: 'public',
        deletedAt: null,
      });

    return categories
      .map((category) => clean(category, 80).toLowerCase())
      .filter(Boolean)
      .sort()
      .map((category) => ({
        value: category,
        label: titleCase(category),
      }));
  }

  async summary(actor = null) {
    const uid = userId(actor);
    const total = await this.publishedQuery().count();

    if (!uid) {
      return {
        total_courses: total,
        enrolled: 0,
        in_progress: 0,
        completed: 0,
        saved: 0,
      };
    }

    const [enrolled, inProgress, completed, saved] = await Promise.all([
      LearnEnrollment
        .forUser(uid)
        .whereIn('status', ['active', 'paused', 'completed'])
        .count(),
      LearnEnrollment
        .forUser(uid)
        .whereIn('status', ['active', 'paused'])
        .count(),
      LearnEnrollment
        .forUser(uid)
        .where('status', 'completed')
        .count(),
      LearnEnrollment
        .forUser(uid)
        .where('bookmarked', true)
        .count(),
    ]);

    return {
      total_courses: total,
      enrolled,
      in_progress: inProgress,
      completed,
      saved,
    };
  }

  async continueLearning(actor = null, limit = 3) {
    const uid = userId(actor);

    if (!uid) return [];

    const enrollments = await LearnEnrollment
      .forUser(uid)
      .whereIn('status', ['active', 'paused'])
      .orderBy('last_activity_at', 'desc')
      .limit(clamp(limit, 1, 12, 3))
      .get();

    const courseIds = enrollments
      .map((enrollment) => idOf(value(enrollment, 'course_id')))
      .filter(Boolean);

    if (!courseIds.length) return [];

    const courses = await this
      .publishedQuery()
      .whereIn('_id', courseIds)
      .get();

    const courseMap = new Map(
      courses.map((course) => [idOf(course), course]),
    );

    return enrollments
      .map((enrollment) => {
        const course = courseMap.get(
          idOf(value(enrollment, 'course_id')),
        );

        return course
          ? this.courseDto(course, enrollment)
          : null;
      })
      .filter(Boolean);
  }

  async bootstrap(actor = null, input = {}) {
    const [catalog, categories, summary, continueLearning] =
      await Promise.all([
        this.list(actor, input),
        this.categories(),
        this.summary(actor),
        this.continueLearning(actor, 3),
      ]);

    return {
      catalog,
      categories,
      summary,
      continue_learning: continueLearning,
      learning_paths: LEARNING_PATHS,
      viewer: {
        authenticated: Boolean(userId(actor)),
        id: userId(actor) || null,
        name:
          clean(actor?.name, 160) ||
          clean(actor?.email, 200) ||
          null,
      },
      config: {
        catalog_url: '/learn/api/courses',
        enroll_url: '/learn/api/courses/:id/enroll',
        bookmark_url: '/learn/api/courses/:id/bookmark',
        restart_url: '/learn/api/courses/:id/restart',
        login_url: '/auth-login-cover',
        per_page: catalog.meta?.per_page || 9,
      },
    };
  }

  async findPublished(identifier) {
    const raw = clean(identifier, 200);

    if (!raw) {
      throw httpError(
        404,
        'Course not found.',
        'LEARN_COURSE_NOT_FOUND',
      );
    }

    const query = this.publishedQuery();

    const course = /^[a-f0-9]{24}$/i.test(raw)
      ? await query.find(raw)
      : await query.where('slug', raw.toLowerCase()).first();

    if (!course) {
      throw httpError(
        404,
        'Course not found.',
        'LEARN_COURSE_NOT_FOUND',
      );
    }

    return course;
  }

  async show(actor, slug) {
    const course = await this.findPublished(slug);
    const uid = userId(actor);
    let enrollment = null;

    if (uid) {
      enrollment = await LearnEnrollment
        .forUser(uid)
        .where('course_id', value(course, '_id'))
        .first();
    }

    return this.courseDto(course, enrollment);
  }

  requireUser(actor) {
    const uid = userId(actor);

    if (!uid) {
      throw httpError(
        401,
        'Sign in to continue.',
        'AUTH_UNAUTHENTICATED',
      );
    }

    return uid;
  }

  async findEnrollment(uid, course) {
    return LearnEnrollment
      .forUser(uid)
      .where('course_id', value(course, '_id'))
      .first();
  }

  async enroll(actor, identifier) {
    const uid = this.requireUser(actor);
    const course = await this.findPublished(identifier);
    let enrollment = await this.findEnrollment(uid, course);
    const now = new Date();
    let created = false;

    let counted = false;

    if (!enrollment) {
      enrollment = await LearnEnrollment.create({
        user_id: uid,
        course_id: value(course, '_id'),
        status: 'active',
        progress_percent: 0,
        completed_lessons: 0,
        total_lessons: Number(value(course, 'lesson_count', 0) || 0),
        started_at: now,
        last_activity_at: now,
      });

      created = true;
      counted = true;
    } else {
      const previousStatus = clean(value(enrollment, 'status'), 32);

      enrollment.set('status', 'active');
      enrollment.set('last_activity_at', now);

      if (!value(enrollment, 'started_at')) {
        enrollment.set('started_at', now);
      }

      await enrollment.save();

      // A bookmark-only record has not yet been counted as an enrollment.
      counted = previousStatus === 'saved';
    }

    if (counted) {
      await LearnCourse
        .query()
        .where('_id', value(course, '_id'))
        .increment('enrollment_count', 1);
    }

    await this.dispatch('learn:course:enrolled', {
      user_id: uid,
      course_id: idOf(course),
      created,
      counted,
    });

    return this.courseDto(course, enrollment);
  }

  async toggleBookmark(actor, identifier) {
    const uid = this.requireUser(actor);
    const course = await this.findPublished(identifier);
    let enrollment = await this.findEnrollment(uid, course);
    const now = new Date();

    if (!enrollment) {
      enrollment = await LearnEnrollment.create({
        user_id: uid,
        course_id: value(course, '_id'),
        status: 'saved',
        bookmarked: true,
        progress_percent: 0,
        completed_lessons: 0,
        total_lessons: Number(value(course, 'lesson_count', 0) || 0),
        last_activity_at: now,
      });
    } else {
      enrollment.set(
        'bookmarked',
        !bool(value(enrollment, 'bookmarked'), false),
      );
      enrollment.set('last_activity_at', now);
      await enrollment.save();
    }

    await this.dispatch('learn:course:bookmark-changed', {
      user_id: uid,
      course_id: idOf(course),
      bookmarked: value(enrollment, 'bookmarked') === true,
    });

    return this.courseDto(course, enrollment);
  }

  async restart(actor, identifier) {
    const uid = this.requireUser(actor);
    const course = await this.findPublished(identifier);
    let enrollment = await this.findEnrollment(uid, course);
    const now = new Date();

    if (!enrollment) {
      return this.enroll(actor, identifier);
    }

    enrollment.set('status', 'active');
    enrollment.set('progress_percent', 0);
    enrollment.set('completed_lessons', 0);
    enrollment.set('current_lesson', '');
    enrollment.set('completed_at', null);
    enrollment.set('started_at', now);
    enrollment.set('last_activity_at', now);

    await enrollment.save();

    await this.dispatch('learn:course:restarted', {
      user_id: uid,
      course_id: idOf(course),
    });

    return this.courseDto(course, enrollment);
  }

  async dispatch(name, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') {
        await this.events.dispatch(name, payload);
      } else if (typeof this.events?.emit === 'function') {
        await this.events.emit(name, payload);
      }
    } catch (error) {
      this.logger?.warn?.(
        `[Learn Courses] Could not dispatch ${name}.`,
        {
          message: error?.message || String(error),
        },
      );
    }
  }
}

export {
  FORMATS,
  LEARNING_PATHS,
  LEVELS,
  MODES,
  SORTS,
  httpError,
  idOf,
  normalizeOptions,
  userId,
};
