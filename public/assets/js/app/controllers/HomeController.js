'use strict';

// resources/assets/js/app/controllers/HomeController.js
import { Controller } from '#mvc';

export default class HomeController extends Controller {
  async index(context = {}) {
    const { signal } = context;
    if (signal?.aborted) throw signal.reason;
    return this.view('home.index', {
      title: 'HomeController',
      generatedAt: new Date().toISOString(),
    });
  }
}
