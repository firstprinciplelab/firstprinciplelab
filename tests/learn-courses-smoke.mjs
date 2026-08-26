'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

async function read(relative) {
  return fs.readFile(path.join(root, relative), 'utf8');
}

const [
  view,
  detailView,
  browser,
  routes,
  migration,
  seed,
  service,
  courseModel,
  enrollmentModel,
  controller,
  css,
] = await Promise.all([
  read('resources/views/learn/courses.rnv'),
  read('resources/views/learn/course.rnv'),
  read('public/assets/js/learn-courses.js'),
  read('routes/learn.js'),
  read('database/migrations/20260722000100_create_learn_courses.js'),
  read('scripts/seed-learn-courses.js'),
  read('app/Services/Learn/CourseCatalogService.js'),
  read('app/Models/LearnCourse.js'),
  read('app/Models/LearnEnrollment.js'),
  read('app/Http/Controllers/Learn/CourseController.js'),
  read('public/assets/css/rawnode-learn.css'),
]);

assert.match(view, /id="learn-course-catalog"/);
assert.match(view, /data-catalog-url="\/learn\/api\/courses"/);
assert.match(view, /Learn RawNode by building real systems/);
assert.match(view, /Choose a learning path/);
assert.doesNotMatch(view, /Basics of Angular|Figma & More|Guitar for Beginners/);

assert.match(detailView, /class="rn-learn-course-detail"/);
assert.match(detailView, /id="learn-course-alert"/);
assert.match(detailView, /Course curriculum/);

assert.match(browser, /rawnode:sdspa:page:ready/);
assert.match(browser, /AbortController/);
assert.match(browser, /data-course-action/);
assert.match(browser, /sessionStorage/);
assert.doesNotMatch(browser, /new Plyr/);

assert.match(routes, /Router\.get\('\/learn'/);
assert.match(routes, /Router\.get\('\/learn\/courses'/);
assert.match(routes, /Router\.get\('\/learn\/api\/courses'/);
assert.match(routes, /Router\.get\('\/learn\/courses\/:slug'/);
assert.match(routes, /Router\.post\('\/learn\/api\/courses\/:id\/enroll'/);
assert.match(routes, /\.middleware\('auth'\)/);

assert.match(migration, /learn_courses_slug_unique/);
assert.match(migration, /learn_enrollment_user_course_unique/);
assert.match(migration, /learn_courses_search/);

const slugs = [...seed.matchAll(/\n\s*slug:\s*'([^']+)'/g)]
  .map((match) => match[1]);

assert.equal(slugs.length, 8, 'Expected eight canonical starter courses.');
assert.equal(new Set(slugs).size, slugs.length, 'Course slugs must be unique.');
assert.match(seed, /rawnode-fundamentals/);
assert.match(seed, /reactive-frontend-architecture/);
assert.match(seed, /rawmongo-from-zero-to-production/);

assert.match(service, /publishedQuery/);
assert.match(service, /courseScopeForMode/);
assert.match(service, /learning_path/);
assert.match(service, /courseDto/);
assert.match(service, /continueLearning/);
assert.match(service, /whereNotIn\('_id'/);
assert.match(service, /learn:course:enrolled/);
assert.match(service, /previousStatus === 'saved'/);

assert.match(courseModel, /static published\(\)/);
assert.match(courseModel, /where\('status', 'published'\)/);
assert.match(courseModel, /where\('visibility', 'public'\)/);
assert.match(courseModel, /static softDeletes = true/);

assert.match(enrollmentModel, /learn_course_enrollments/);
assert.match(enrollmentModel, /progress_percent/);
assert.match(enrollmentModel, /bookmarked/);
assert.match(enrollmentModel, /status', 'completed'|status\) === 'active'/);

assert.match(controller, /Cache-Control/);
assert.match(controller, /private, no-store/);
assert.match(controller, /stale-while-revalidate/);
assert.match(controller, /safeJson/);

assert.match(css, /--rn-course-accent/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /rn-learn-hero/);
assert.match(css, /rn-course-card/);

console.log('RawNode Learn course catalog smoke test passed.', {
  starterCourses: slugs.length,
  routes: 7,
  models: 2,
});