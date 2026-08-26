'use strict';

// resources/assets/js/app/services/HttpService.js
import { HttpClient } from '#reactive/data';

export function createHttpService(options = {}) {
  return new HttpClient(options.baseUrl || '/api', { timeoutMs: 10000, retries: 2, ...options });
}
