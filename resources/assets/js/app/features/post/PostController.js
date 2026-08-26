'use strict';

// resources/assets/js/app/controllers/PostController.js
import { Controller } from '#mvc';

export default class PostController extends Controller {
  async index(context = {}) {
    const { signal } = context;
    if (signal?.aborted) throw signal.reason;
    return this.view('post.index', {
      title: 'Post',
      generatedAt: new Date().toISOString(),
    });
  }
}
