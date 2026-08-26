'use strict';
import { HttpSseDefinition } from '#http/studio/index.js';
export default class StudioJobProgressStream extends HttpSseDefinition {
  static id = 'studio.jobs.progress';
  static name = 'api.studio.jobs.progress';
  static path = '/api/studio/jobs/:jobId/progress';
  static auth = Object.freeze({ required: true, guard: 'api', ability: 'jobs.view', resource: 'job' });
  static middleware = Object.freeze(['api', 'auth:api']);
  static timeoutMs = 15 * 60_000;
  static heartbeatMs = 15_000;
  static retryMs = 3_000;
}
