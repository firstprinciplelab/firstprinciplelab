'use strict';

// resources/assets/js/app/services/PostService.js
export default class PostService {
  constructor(dependencies = {}) { this.dependencies = Object.freeze({ ...dependencies }); }
  async execute(input, { signal } = {}) {
    if (signal?.aborted) throw signal.reason;
    return Object.freeze({ ok: true, input });
  }
}
