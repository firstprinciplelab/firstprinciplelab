'use strict';

// routes/learn.js

import { Router } from '#Router';
import CourseController from '#controllers/Learn/CourseController.js';

// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';


/* -------------------------------------------------------------------------- */
/* Public course catalogue and detail                                          */
/* -------------------------------------------------------------------------- */

Router.get('/learn', (req, res) => res.redirect('/learn/courses'))
  .name('learn.index');

Router.get('/learn/courses', [CourseController, 'index'])
  .name('learn.courses.index');

Router.get('/learn/api/courses', [CourseController, 'catalog'])
  .name('learn.courses.catalog');

Router.get('/learn/api/courses/:slug', [CourseController, 'detail'])
  .name('learn.courses.detail');

/* Keep this dynamic page route after all static /learn/courses routes. */
Router.get('/learn/courses/:slug', [CourseController, 'show'])
  .name('learn.courses.show');

/* -------------------------------------------------------------------------- */
/* Authenticated learner actions                                               */
/* -------------------------------------------------------------------------- */

Router.post('/learn/api/courses/:id/enroll', [CourseController, 'enroll'])
  .middleware('auth')
  .name('learn.courses.enroll');

Router.post('/learn/api/courses/:id/bookmark', [CourseController, 'bookmark'])
  .middleware('auth')
  .name('learn.courses.bookmark');

Router.post('/learn/api/courses/:id/restart', [CourseController, 'restart'])
  .middleware('auth')
  .name('learn.courses.restart');

Router.patch(
  '/learn/api/courses/:id/lessons/:lessonId/progress',
  [CourseController, 'lessonProgress'],
)
  .middleware('auth')
  .name('learn.courses.lessons.progress');

export default Router;