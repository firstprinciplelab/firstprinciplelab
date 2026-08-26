'use strict';

// app/Repositories/PatrollerRepository.js

export default class PatrollerRepository {
  constructor(app) {
    this.app = app;
  }

  async findAll() { return []; }
  async findById(id) { return null; }
  async create(data) { return data; }
  async update(id, data) { return data; }
  async delete(id) { return true; }
}
