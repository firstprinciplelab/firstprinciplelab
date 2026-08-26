'use strict';


import { Controller } from '#mvc';

export default class ProjectController extends Controller {
  async index(context = {}) {
    const { signal } = context;
    if (signal?.aborted) throw signal.reason;
    return this.view('project-controller.index', {
      title: 'ProjectController',
      generatedAt: new Date().toISOString(),
    });
  }
}
