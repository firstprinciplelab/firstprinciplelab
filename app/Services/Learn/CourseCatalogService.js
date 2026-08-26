'use strict';

// app/Services/Learn/CourseCatalogService.js

import LearnCourse, {
  COURSE_FORMATS,
  COURSE_LEVELS,
} from '#models/LearnCourse.js';
import LearnEnrollment from '#models/LearnEnrollment.js';

const DEFAULT_PER_PAGE = Math.max(
  6,
  Math.min(48, Number(process.env.LEARN_COURSES_PER_PAGE || 9)),
);

const MAX_PER_PAGE = Math.max(
  DEFAULT_PER_PAGE,
  Math.min(96, Number(process.env.LEARN_COURSES_MAX_PER_PAGE || 48)),
);

const ALLOWED_SORTS = new Set([
  'featured',
  'popular',
  'newest',
  'rating',
  'duration',
  'title',
]);

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function lower(value, max = 500) {
  return clean(value, max).toLowerCase();
}

function number(value, fallback = 0) {
  const output = Number(value);
  return Number.isFinite(output) ? output : fallback;
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(lower(value));
}

function idOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;

  try {
    if (typeof value.toHexString === 'function') {
      return value.toHexString();
    }
  } catch {}

  if (typeof value.get === 'function') {
    return idOf(value.get('_id') ?? value.get('id'));
  }

  return idOf(value._id ?? value.id ?? String(value));
}

function plain(value) {
  if (!value) return {};
  if (typeof value.toJSON === 'function') return value.toJSON();
  if (typeof value.toObject === 'function') return value.toObject();
  return { ...value };
}

function escapeRegex(value) {
  return clean(value, 160).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function titleCase(value) {
  return clean(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.trunc(number(minutes, 0)));
  if (total < 60) return `${total} min`;

  const hours = Math.floor(total / 60);
  const remainder = total % 60;

  return remainder
    ? `${hours} hr ${remainder} min`
    : `${hours} hr`;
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

function courseSort(sort) {
  switch (sort) {
    case 'popular':
      return { enrollment_count: -1, rating_average: -1, published_at: -1 };

    case 'newest':
      return { published_at: -1, createdAt: -1 };

    case 'rating':
      return { rating_average: -1, rating_count: -1, title: 1 };

    case 'duration':
      return { duration_minutes: 1, title: 1 };

    case 'title':
      return { title: 1 };

    case 'featured':
    default:
      return {
        featured: -1,
        enrollment_count: -1,
        rating_average: -1,
        published_at: -1,
      };
  }
}

function listMatch(filters = {}) {
  const match = {
    active: true,
    status: 'published',
    archived_at: null,
  };

  const query = clean(filters.q || filters.search, 160);
  if (query) {
    const regex = new RegExp(escapeRegex(query), 'i');
    match.$or = [
      { title: regex },
      { short_title: regex },
      { summary: regex },
      { category_label: regex },
      { tags: regex },
      { 'instructor.name': regex },
    ];
  }

  const category = lower(filters.category, 80);
  if (category && category !== 'all') {
    match.category = category;
  }

  const level = lower(filters.level, 40);
  if (level && COURSE_LEVELS.includes(level)) {
    match.level = level;
  }

  const format = lower(filters.format, 40);
  if (format && COURSE_FORMATS.includes(format)) {
    match.format = format;
  }

  if (bool(filters.featured, false)) {
    match.featured = true;
  }

  if (bool(filters.free, false)) {
    match.free = true;
  }

  return match;
}

function enrollmentStatus(enrollment) {
  if (!enrollment) return 'not_enrolled';

  const progress = Math.max(
    0,
    Math.min(100, number(enrollment.progress_percent, 0)),
  );

  if (progress >= 100 || enrollment.status === 'completed') {
    return 'completed';
  }

  if (progress > 0 || ['in_progress', 'active'].includes(enrollment.status)) {
    return 'in_progress';
  }

  return 'enrolled';
}

function courseDto(course, enrollment = null) {
  const row = plain(course);
  const id = idOf(row._id ?? row.id);
  const progress = Math.max(
    0,
    Math.min(100, number(enrollment?.progress_percent, 0)),
  );

  const status = enrollmentStatus(enrollment);
  const detailUrl = `/learn/courses/${encodeURIComponent(row.slug || id)}`;
  const continueUrl = enrollment?.last_lesson_slug
    ? `${detailUrl}/lessons/${encodeURIComponent(enrollment.last_lesson_slug)}`
    : detailUrl;

  return {
    id,
    slug: clean(row.slug, 180),
    title: clean(row.title, 180),
    short_title: clean(row.short_title || row.title, 90),
    summary: clean(row.summary, 420),
    category: clean(row.category, 80),
    category_label: clean(row.category_label || titleCase(row.category), 100),
    level: clean(row.level || 'beginner', 40),
    level_label: titleCase(row.level || 'beginner'),
    format: clean(row.format === 'mixed' ? 'hybrid' : (row.format || 'hybrid'), 40),
    format_label: titleCase(row.format === 'mixed' ? 'hybrid' : (row.format || 'hybrid')),
    rawnode_version: clean(row.rawnode_version || '1.x', 32),
    icon: clean(row.icon || 'tabler-school', 80),
    tone: clean(row.tone || 'primary', 32),
    thumbnail_url: clean(row.thumbnail_url || row.cover_image, 1200),
    cover_alt: clean(row.cover_alt || `${row.title || 'Course'} cover`, 255),
    accent: clean(row.accent || '#69b957', 32),
    duration_minutes: Math.max(0, number(row.duration_minutes, 0)),
    duration_display: formatDuration(row.duration_minutes),
    lesson_count: Math.max(0, Math.trunc(number(row.lesson_count, 0))),
    module_count: Math.max(0, Math.trunc(number(row.module_count, 0))),
    free: row.free !== false,
    featured: row.featured === true,
    certificate: row.certificate === true,
    rating_average: Math.max(0, Math.min(5, number(row.rating_average, 0))),
    rating_count: Math.max(0, Math.trunc(number(row.rating_count, 0))),
    rating_count_display: compactCount(row.rating_count),
    enrollment_count: Math.max(0, Math.trunc(number(row.enrollment_count, 0))),
    enrollment_count_display: compactCount(row.enrollment_count),
    instructor: row.instructor || {},
    tags: Array.isArray(row.tags) ? row.tags : [],
    prerequisites: Array.isArray(row.prerequisites) ? row.prerequisites : [],
    outcomes: Array.isArray(row.outcomes) ? row.outcomes : [],
    detail_url: detailUrl,
    continue_url: continueUrl,
    enrolled: Boolean(enrollment && enrollment.status !== 'saved' && enrollment.active !== false),
    enrollment_status: status,
    progress_percent: progress,
    completed_lessons: Math.max(0, Math.trunc(number(enrollment?.completed_lessons, 0))),
    total_lessons: Math.max(
      0,
      Math.trunc(number(enrollment?.total_lessons, row.lesson_count || 0)),
    ),
    bookmarked: enrollment?.bookmarked === true,
    published_at: row.published_at || null,
  };
}

async function enrollmentMap(userId, courseRows) {
  const uid = clean(userId, 100);
  const courseIds = courseRows
    .map((course) => course._id ?? course.id)
    .filter(Boolean);

  if (!uid || courseIds.length === 0) {
    return new Map();
  }

  const enrollments = await LearnEnrollment.find({
    user_id: uid,
    course_id: { $in: courseIds },
    active: true,
  }).toArray();

  return new Map(
    enrollments.map((enrollment) => [
      idOf(enrollment.course_id),
      enrollment,
    ]),
  );
}

export default class CourseCatalogService {
  constructor({ logger = console } = {}) {
    this.logger = logger;
  }

  async list(filters = {}, context = {}) {
    const page = Math.max(1, Math.trunc(number(filters.page, 1)));
    const perPage = Math.max(
      6,
      Math.min(
        MAX_PER_PAGE,
        Math.trunc(number(filters.per_page || filters.perPage, DEFAULT_PER_PAGE)),
      ),
    );

    const sortKey = ALLOWED_SORTS.has(lower(filters.sort, 40))
      ? lower(filters.sort, 40)
      : 'featured';

    const match = listMatch(filters);
    const pipeline = [
      { $match: match },
      {
        $facet: {
          rows: [
            { $sort: courseSort(sortKey) },
            { $skip: (page - 1) * perPage },
            { $limit: perPage },
          ],
          total: [{ $count: 'value' }],
        },
      },
    ];

    const [result = {}] = await LearnCourse.aggregate(pipeline).toArray();
    let rows = Array.isArray(result.rows) ? result.rows : [];
    const total = Math.max(0, number(result.total?.[0]?.value, 0));
    const enrollments = await enrollmentMap(context.userId, rows);

    let data = rows.map((course) =>
      courseDto(course, enrollments.get(idOf(course._id)) || null),
    );

    if (bool(filters.hide_completed, false)) {
      data = data.filter((course) => course.enrollment_status !== 'completed');
    }

    return {
      data,
      meta: {
        total,
        filtered: total,
        per_page: perPage,
        current_page: page,
        last_page: total ? Math.ceil(total / perPage) : 0,
        from: total ? ((page - 1) * perPage) + 1 : 0,
        to: total ? Math.min(page * perPage, total) : 0,
        sort: sortKey,
      },
    };
  }

  async categories() {
    const rows = await LearnCourse.aggregate([
      {
        $match: {
          active: true,
          status: 'published',
          archived_at: null,
        },
      },
      {
        $group: {
          _id: '$category',
          label: { $first: '$category_label' },
          count: { $sum: 1 },
        },
      },
      { $sort: { label: 1 } },
    ]).toArray();

    return rows.map((row) => ({
      value: clean(row._id, 80),
      label: clean(row.label || titleCase(row._id), 100),
      count: Math.max(0, Math.trunc(number(row.count, 0))),
    }));
  }

  async summary(userId = '') {
    const [grouped = {}] = await LearnCourse.aggregate([
      {
        $match: {
          active: true,
          status: 'published',
          archived_at: null,
        },
      },
      {
        $group: {
          _id: null,
          courses: { $sum: 1 },
          minutes: { $sum: '$duration_minutes' },
          lessons: { $sum: '$lesson_count' },
          free: {
            $sum: {
              $cond: ['$free', 1, 0],
            },
          },
          featured: {
            $sum: {
              $cond: ['$featured', 1, 0],
            },
          },
          categories: { $addToSet: '$category' },
        },
      },
    ]).toArray();

    let learning = {
      enrolled: 0,
      in_progress: 0,
      completed: 0,
    };

    const uid = clean(userId, 100);
    if (uid) {
      const enrollments = await LearnEnrollment.find({
        user_id: uid,
        active: true,
      }).toArray();

      learning = enrollments.reduce((summary, enrollment) => {
        const status = enrollmentStatus(enrollment);
        summary.enrolled += 1;
        if (status === 'in_progress') summary.in_progress += 1;
        if (status === 'completed') summary.completed += 1;
        return summary;
      }, learning);
    }

    return {
      courses: Math.max(0, Math.trunc(number(grouped.courses, 0))),
      hours: Math.max(0, Math.round(number(grouped.minutes, 0) / 60)),
      lessons: Math.max(0, Math.trunc(number(grouped.lessons, 0))),
      categories: Array.isArray(grouped.categories)
        ? grouped.categories.filter(Boolean).length
        : 0,
      free: Math.max(0, Math.trunc(number(grouped.free, 0))),
      featured: Math.max(0, Math.trunc(number(grouped.featured, 0))),
      learning,
    };
  }

  async continueLearning(userId, limit = 3) {
    const uid = clean(userId, 100);
    if (!uid) return [];

    const enrollments = await LearnEnrollment.find({
      user_id: uid,
      active: true,
      status: { $in: ['enrolled', 'active', 'in_progress', 'paused'] },
    })
      .sort({ last_activity_at: -1, updatedAt: -1 })
      .limit(Math.max(1, Math.min(12, Number(limit || 3))))
      .toArray();

    if (!enrollments.length) return [];

    const courseIds = enrollments.map((entry) => entry.course_id).filter(Boolean);
    const courses = await LearnCourse.find({
      _id: { $in: courseIds },
      active: true,
      status: 'published',
      archived_at: null,
    }).toArray();

    const courseMap = new Map(
      courses.map((course) => [idOf(course._id), course]),
    );

    return enrollments
      .map((enrollment) => {
        const course = courseMap.get(idOf(enrollment.course_id));
        return course ? courseDto(course, enrollment) : null;
      })
      .filter(Boolean);
  }

  async bootstrap(filters = {}, context = {}) {
    const [catalog, categories, summary, continueLearning] = await Promise.all([
      this.list(filters, context),
      this.categories(),
      this.summary(context.userId),
      this.continueLearning(context.userId, 3),
    ]);

    return {
      ...catalog,
      categories,
      summary,
      continue_learning: continueLearning,
      filters: {
        levels: COURSE_LEVELS.map((value) => ({
          value,
          label: titleCase(value),
        })),
        formats: COURSE_FORMATS.map((value) => ({
          value,
          label: titleCase(value),
        })),
        sorts: [
          { value: 'featured', label: 'Featured' },
          { value: 'popular', label: 'Most Popular' },
          { value: 'newest', label: 'Newest' },
          { value: 'rating', label: 'Highest Rated' },
          { value: 'duration', label: 'Shortest First' },
          { value: 'title', label: 'Title A–Z' },
        ],
      },
    };
  }

  async findBySlug(slug, context = {}) {
    const course = await LearnCourse.findOne({
      slug: LearnCourse.normalizeSlug(slug),
      active: true,
      status: 'published',
      archived_at: null,
    });

    if (!course) return null;

    let enrollment = null;
    const uid = clean(context.userId, 100);

    if (uid) {
      enrollment = await LearnEnrollment.findOne({
        user_id: uid,
        course_id: course._id,
        active: true,
      });
    }

    return courseDto(course, enrollment);
  }
}

export {
  courseDto,
  enrollmentStatus,
  formatDuration,
  idOf,
};
