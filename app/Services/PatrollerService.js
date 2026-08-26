'use strict';

// app/Services/PatrollerService.js

import PatrollerRepository from '#app/Repositories/PatrollerRepository.js';

export default class PatrollerService {
  constructor(app) {
    this.app = app;
    this.repo = new PatrollerRepository(app);
  }

  async list() { return this.repo.findAll(); }
  async get(id) { return this.repo.findById(id); }
  async create(data) { return this.repo.create(data); }
  async update(id, data) { return this.repo.update(id, data); }
  async delete(id) { return this.repo.delete(id); }
}
