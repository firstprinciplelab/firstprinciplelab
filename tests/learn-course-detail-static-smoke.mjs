'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

async function text(relative) {
  return readFile(path.join(root, relative), 'utf8');
}

const routes = await text('routes/learn.js');
const controller = await text('app/Http/Controllers/Learn/CourseController.js');
const service = await text('app/Services/Learn/CourseDetailService.js');
const view = await text('resources/views/learn/courses/show.rnv');
const browser = await text('public/assets/js/learn-course-details.js');
const migration = await text('database/migrations/20260722000200_create_learn_course_curriculum.js');
const errorView = await text('resources/views/learn/courses/error.rnv');

for (const route of [
  '/learn/courses/:slug',
  '/learn/api/courses/:slug',
  '/learn/api/courses/:id/enroll',
  '/learn/api/courses/:id/bookmark',
  '/learn/api/courses/:id/restart',
  '/learn/api/courses/:id/lessons/:lessonId/progress',
]) {
  assert.ok(routes.includes(route), `Missing route ${route}`);
}

assert.ok(
  controller.includes('applyCourseCachePolicy'),
  'Course responses must use guest/personalized cache policies.',
);

assert.ok(
  controller.includes("res.render('learn.courses.index'"),
  'Course catalogue success and failure paths must use the same view namespace.',
);

assert.ok(
  service.includes("visibility: clean(row.visibility || 'public'"),
  'Course detail DTO must expose publication visibility for SEO/cache policy.',
);

assert.ok(
  errorView.includes('Back to Courses'),
  'Course error boundary must provide a safe recovery link.',
);

for (const action of [
  'async show(',
  'async detail(',
  'async enroll(',
  'async bookmark(',
  'async restart(',
  'async lessonProgress(',
]) {
  assert.ok(controller.includes(action), `Missing controller action ${action}`);
}

for (const method of [
  'async detail(',
  'async curriculum(',
  'async enroll(',
  'async setBookmark(',
  'async restart(',
  'async setLessonProgress(',
]) {
  assert.ok(service.includes(method), `Missing service method ${method}`);
}

for (const selector of [
  'id="learn-course-detail-page"',
  'data-course-action="enroll"',
  'data-course-action="bookmark"',
  'data-lesson-progress',
  'id="course-curriculum"',
]) {
  assert.ok(view.includes(selector), `Missing view contract ${selector}`);
}

for (const behavior of [
  'function initializePlyr()',
  'async function lessonProgress(',
  'async function enroll(',
  'async function bookmark(',
  'async function restart(',
]) {
  assert.ok(browser.includes(behavior), `Missing browser behavior ${behavior}`);
}

assert.ok(
  service.includes("published_at: { $lte: now }"),
  'Course detail must reject future-dated publications.',
);

assert.ok(
  errorView.includes('Back to Courses'),
  'Course error boundary must provide a safe recovery link.',
);

for (const collection of [
  'learn_course_sections',
  'learn_lessons',
  'learn_lesson_progress',
]) {
  assert.ok(migration.includes(collection), `Missing migration collection ${collection}`);
}

const directivePairs = [
  ['@if(', '@endif'],
  ['@foreach(', '@endforeach'],
  ["@section('", '@endsection'],
];

for (const [open, close] of directivePairs) {
  const openCount = view.split(open).length - 1;
  const closeCount = view.split(close).length - 1;
  assert.equal(openCount, closeCount, `Unbalanced RNV directives: ${open} / ${close}`);
}

assert.match(errorView, /Back to Courses/);
assert.match(controller, /wireRuntime\(req\)/);
assert.match(browser, /rawnode:sdspa:page:ready/);

console.log('RawNode Learn course-detail static smoke test passed.', {
  routes: 6,
  controllerActions: 6,
  models: 5,
  curriculumCollections: 3,
});
