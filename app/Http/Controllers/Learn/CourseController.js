'use strict';

// app/Http/Controllers/Learn/CourseController.js

import CourseCatalogService from '#app/Services/Learn/CourseCatalogService.js';
import CourseDetailService from '#app/Services/Learn/CourseDetailService.js';

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function queryValue(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];

  if (typeof req?.input === 'function') {
    const value = req.input(key, undefined);
    if (value !== undefined) return value;
  }

  return fallback;
}


function optionalResolve(req, key) {
  try {
    return req?.app?.resolve?.(key) || null;
  } catch {
    return null;
  }
}

function currentUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

function userId(req) {
  const user = currentUser(req);
  const id =
    user?.get?.('_id') ??
    user?._id ??
    user?.id ??
    user?.get?.('id') ??
    '';

  try {
    if (typeof id?.toHexString === 'function') return id.toHexString();
  } catch {}

  return clean(id, 100);
}

function filtersFromRequest(req) {
  return {
    page: queryValue(req, 'page', 1),
    per_page: queryValue(req, 'per_page', 9),
    q: queryValue(req, 'q', ''),
    category: queryValue(req, 'category', ''),
    learning_path: queryValue(req, 'learning_path', ''),
    level: queryValue(req, 'level', ''),
    format: queryValue(req, 'format', ''),
    sort: queryValue(req, 'sort', 'featured'),
    featured: queryValue(req, 'featured', ''),
    free: queryValue(req, 'free', ''),
    hide_completed: queryValue(req, 'hide_completed', ''),
  };
}

function responseStatus(error, fallback = 500) {
  const value = Number(
    error?.statusCode ??
    error?.status ??
    error?.httpStatus,
  );

  return Number.isInteger(value) && value >= 400 && value <= 599
    ? value
    : fallback;
}

function errorPayload(error, fallbackCode, fallbackMessage) {
  return {
    ok: false,
    code: error?.code || fallbackCode,
    message: error?.message || fallbackMessage,
    details: error?.details || null,
  };
}

function applyCourseCachePolicy(res, { authenticated = false, visibility = 'public' } = {}) {
  res.header('Vary', 'Cookie');

  if (authenticated || visibility !== 'public') {
    res.header('Cache-Control', 'private, no-store, max-age=0');
    return;
  }

  res.header(
    'Cache-Control',
    'public, max-age=60, stale-while-revalidate=300',
  );
}

export default class CourseController {
  constructor(catalog = null, details = null) {
    this.courses = catalog || new CourseCatalogService();
    this.details = details || new CourseDetailService({ catalog: this.courses });
  }

  wireRuntime(req) {
    const logger = optionalResolve(req, 'logger');
    const events = optionalResolve(req, 'events');

    if (logger) {
      this.courses.logger = logger;
      this.details.logger = logger;
    }

    if (events && !this.details.events) {
      this.details.events = events;
    }
  }

  async index(req, res) {
    this.wireRuntime(req);
    const user = currentUser(req);
    const activeFilters = filtersFromRequest(req);

    try {
      const catalog = await this.courses.bootstrap(
        activeFilters,
        { userId: userId(req) },
      );

      return res.render('learn.courses.index', {
        user,
        robots: 'index, follow',
        canonicalUrl: `${process.env.APP_URL || 'http://localhost:3000'}/learn/courses`,
        brandName: 'RawNode Learn',
        catalog,
        courses: catalog.data,
        meta: catalog.meta,
        summary: catalog.summary,
        categories: catalog.categories,
        courseFilters: catalog.filters,
        continueLearning: catalog.continue_learning,
        activeFilters,
        learnCoursesUrl: '/learn/api/courses',
        learnCourseDetailsUrl: '/learn/courses/:slug',
        learnAssetVersion: process.env.LEARN_ASSET_VERSION || '3',
      });
    } catch (error) {
      return res.status(responseStatus(error)).render('learn.courses', {
        user,
        robots: 'index, follow',
        canonicalUrl: `${process.env.APP_URL || 'http://localhost:3000'}/learn/courses`,
        brandName: 'RawNode Learn',
        catalog: null,
        courses: [],
        meta: {
          total: 0,
          per_page: 9,
          current_page: 1,
          last_page: 0,
          from: 0,
          to: 0,
        },
        summary: {
          courses: 0,
          hours: 0,
          lessons: 0,
          categories: 0,
          free: 0,
          featured: 0,
          learning: {
            enrolled: 0,
            in_progress: 0,
            completed: 0,
          },
        },
        categories: [],
        courseFilters: { levels: [], formats: [], sorts: [] },
        continueLearning: [],
        activeFilters,
        initialError: error?.message || 'The course catalog could not be loaded.',
        learnCoursesUrl: '/learn/api/courses',
        learnCourseDetailsUrl: '/learn/courses/:slug',
        learnAssetVersion: process.env.LEARN_ASSET_VERSION || '3',
      });
    }
  }

  async catalog(req, res) {
    this.wireRuntime(req);
    try {
      const catalog = await this.courses.bootstrap(
        filtersFromRequest(req),
        { userId: userId(req) },
      );

      res.header(
        'Cache-Control',
        userId(req)
          ? 'private, no-store, max-age=0'
          : 'public, max-age=30, stale-while-revalidate=120',
      );

      return res.json({ ok: true, ...catalog });
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(
          error,
          'LEARN_COURSES_LOAD_FAILED',
          'The course catalog could not be loaded.',
        ),
      );
    }
  }

  async show(req, res) {
    this.wireRuntime(req);
    const slug = clean(req?.params?.slug, 180);

    try {
      const detail = await this.details.detail(
        slug,
        { userId: userId(req) },
      );

      if (!detail) {
        return res.status(404).render('learn.courses.error', {
          title: 'Course Not Found',
          message: 'The requested RawNode course does not exist or is not published.',
          backUrl: '/learn/courses',
          backLabel: 'Back to Courses',
        });
      }

      const course = detail.course;
      const authenticated = Boolean(userId(req));

      applyCourseCachePolicy(res, {
        authenticated,
        visibility: course.visibility,
      });

      return res.render('learn.courses.show', {
        user: currentUser(req),
        robots: course.visibility === 'public'
          ? 'index, follow'
          : 'noindex, nofollow',
        canonicalUrl: `${process.env.APP_URL || 'http://localhost:3000'}/learn/courses/${encodeURIComponent(course.slug)}`,
        brandName: 'RawNode Learn',
        course,
        sections: detail.sections,
        relatedCourses: detail.related,
        enrollment: detail.enrollment,
        courseSummary: detail.summary,
        permissions: detail.permissions,

        learnCourseApiUrl: '/learn/api/courses/:slug',
        learnEnrollUrl: '/learn/api/courses/:id/enroll',
        learnBookmarkUrl: '/learn/api/courses/:id/bookmark',
        learnRestartUrl: '/learn/api/courses/:id/restart',
        learnLessonProgressUrl: '/learn/api/courses/:id/lessons/:lessonId/progress',
        learnLoginUrl: process.env.LEARN_LOGIN_URL || '/auth-login-cover',
        learnAssetVersion: process.env.LEARN_ASSET_VERSION || '3',
      });
    } catch (error) {
      return res.status(responseStatus(error)).render('learn.courses.error', {
        title: 'Could Not Load Course',
        message: error?.message || 'The course could not be loaded.',
      });
    }
  }

  async detail(req, res) {
    this.wireRuntime(req);
    try {
      const detail = await this.details.detail(
        clean(req?.params?.slug, 180),
        { userId: userId(req) },
      );

      if (!detail) {
        return res.status(404).json({
          ok: false,
          code: 'LEARN_COURSE_NOT_FOUND',
          message: 'Course not found.',
        });
      }

      applyCourseCachePolicy(res, {
        authenticated: Boolean(userId(req)),
        visibility: detail.course?.visibility,
      });

      return res.json({ ok: true, ...detail });
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(error, 'LEARN_COURSE_LOAD_FAILED', 'The course could not be loaded.'),
      );
    }
  }

  async enroll(req, res) {
    this.wireRuntime(req);
    try {
      const result = await this.details.enroll(
        clean(req?.params?.id, 100),
        { userId: userId(req) },
      );

      return res.status(201).json(result);
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(error, 'LEARN_ENROLL_FAILED', 'The course could not be started.'),
      );
    }
  }

  async bookmark(req, res) {
    this.wireRuntime(req);
    try {
      const result = await this.details.setBookmark(
        clean(req?.params?.id, 100),
        req?.body || {},
        { userId: userId(req) },
      );

      return res.json(result);
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(error, 'LEARN_BOOKMARK_FAILED', 'The course could not be saved.'),
      );
    }
  }

  async restart(req, res) {
    this.wireRuntime(req);
    try {
      const result = await this.details.restart(
        clean(req?.params?.id, 100),
        { userId: userId(req) },
      );

      return res.json(result);
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(error, 'LEARN_RESTART_FAILED', 'The course could not be restarted.'),
      );
    }
  }

  async lessonProgress(req, res) {
    this.wireRuntime(req);
    try {
      const result = await this.details.setLessonProgress(
        clean(req?.params?.id, 100),
        clean(req?.params?.lessonId, 100),
        req?.body || {},
        { userId: userId(req) },
      );

      return res.json(result);
    } catch (error) {
      return res.status(responseStatus(error)).json(
        errorPayload(error, 'LEARN_PROGRESS_FAILED', 'Lesson progress could not be updated.'),
      );
    }
  }
}
