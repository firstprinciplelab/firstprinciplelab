'use strict';

// app/Services/ForumService.js

import ForumRepository from '#app/Repositories/ForumRepository.js';

export default class ForumService {
  constructor(app) {
    this.app = app;
    this.repo = new ForumRepository(app);
  }

  async list() { return this.repo.findAll(); }
  async get(id) { return this.repo.findById(id); }
  async create(data) { return this.repo.create(data); }
  async update(id, data) { return this.repo.update(id, data); }
  async delete(id) { return this.repo.delete(id); }
}
