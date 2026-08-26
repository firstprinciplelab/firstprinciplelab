'use strict';

// app/Http/Controllers/Learn/CourseController.js

import CourseCatalogService from '#app/Services/Learn/CourseCatalogService.js';

function currentUser(req) {
  return (
    req?.user ||
    req?.auth?.user ||
    req?.session?.user ||
    req?.state?.user ||
    null
  );
}

function responseStatus(error, fallback = 500) {
  const value = Number(
    error?.status ||
    error?.statusCode ||
    fallback,
  );

  return Number.isInteger(value) && value >= 400 && value <= 599
    ? value
    : fallback;
}

function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveMaybe(req, key, fallback = null) {
  try {
    return req?.app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export default class CourseController {
  constructor(service = null) {
    this.service = service;
  }

  catalogService(req) {
    if (this.service) return this.service;

    return new CourseCatalogService({
      logger: resolveMaybe(req, 'logger', console),
      events: resolveMaybe(req, 'events', null),
    });
  }

  async index(req, res) {
    try {
      const service = this.catalogService(req);
      const actor = currentUser(req);
      const initial = await service.bootstrap(
        actor,
        req.query || {},
      );

      return res.render('learn.courses', {
        title: 'Courses',
        robots: 'index, follow',
        canonicalUrl: `${process.env.APP_URL || 'http://localhost:3000'}/learn/courses`,
        learnAssetVersion: process.env.LEARN_ASSET_VERSION || '1',
        description:
          'Official RawNode courses, guided learning paths, projects, and video lessons.',
        user: actor,
        viewer: initial.viewer,
        courses: initial.catalog.data,
        catalog: initial.catalog,
        categories: initial.categories,
        summary: initial.summary,
        continueLearning: initial.continue_learning,
        learningPaths: initial.learning_paths,
        learnInitialJson: safeJson(initial),
      });
    } catch (error) {
      return res.status(responseStatus(error)).render('errors.500', {
        title: 'Could Not Load Courses',
        message:
          error?.message ||
          'The RawNode course catalog could not be loaded.',
      });
    }
  }

  async catalog(req, res) {
    try {
      const actor = currentUser(req);
      const result = await this
        .catalogService(req)
        .list(actor, req.query || {});

      if (actor) {
        res.header('Cache-Control', 'private, no-store, max-age=0');
      } else {
        res.header(
          'Cache-Control',
          'public, max-age=30, stale-while-revalidate=120',
        );
      }

      return res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'LEARN_COURSE_CATALOG_FAILED',
        message:
          error?.message ||
          'Could not load the course catalog.',
        details: error?.details || null,
      });
    }
  }

  async show(req, res) {
    try {
      const actor = currentUser(req);
      const course = await this
        .catalogService(req)
        .show(actor, req.params?.slug);

      return res.render('learn.course', {
        title: course.title,
        robots: 'index, follow',
        canonicalUrl: `${process.env.APP_URL || 'http://localhost:3000'}/learn/courses/${encodeURIComponent(course.slug)}`,
        learnAssetVersion: process.env.LEARN_ASSET_VERSION || '1',
        description: course.summary,
        user: actor,
        course,
      });
    } catch (error) {
      const status = responseStatus(error, 404);

      if (status === 404) {
        return res.status(404).render('errors.404', {
          title: 'Course Not Found',
          message:
            error?.message ||
            'The requested RawNode course could not be found.',
          backUrl: '/learn/courses',
          backLabel: 'Back to Courses',
        });
      }

      return res.status(status).render('errors.500', {
        title: 'Could Not Load Course',
        message:
          error?.message ||
          'The course could not be loaded.',
      });
    }
  }

  async enroll(req, res) {
    return this.mutate(req, res, 'enroll', 'Course started.');
  }

  async bookmark(req, res) {
    return this.mutate(
      req,
      res,
      'toggleBookmark',
      'Saved-course status updated.',
    );
  }

  async restart(req, res) {
    return this.mutate(req, res, 'restart', 'Course restarted.');
  }

  async mutate(req, res, method, successMessage) {
    try {
      const actor = currentUser(req);
      const service = this.catalogService(req);
      const course = await service[method](
        actor,
        req.params?.id,
      );

      const summary = await service.summary(actor);

      return res.json({
        ok: true,
        message: successMessage,
        course,
        summary,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'LEARN_COURSE_ACTION_FAILED',
        message:
          error?.message ||
          'The course action could not be completed.',
        details: error?.details || null,
      });
    }
  }
}
