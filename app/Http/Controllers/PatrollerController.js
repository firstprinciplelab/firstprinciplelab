'use strict';

// app/Http/Controllers/PatrollerController.js

import PatrollerService from '#app/Services/PatrollerService.js';
import PatrollerValidator from '#app/Validators/PatrollerValidator.js';

export default class PatrollerController {
  constructor(app) {
    this.app = app;
    this.service = new PatrollerService(app);
    this.validator = new PatrollerValidator();
  }

  async index(req, res) {
    return res.json(await this.service.list());
  }

  async show(req, res) {
    return res.json(await this.service.get(req.params.id));
  }

  async store(req, res) {
    const result = this.validator.validate(req.body);
    if (!result.isValid) {
      return res.status(422).json(result.errors);
    }
    return res.json(await this.service.create(result.sanitizedData || req.body));
  }

  async update(req, res) {
    return res.json(await this.service.update(req.params.id, req.body));
  }

  async destroy(req, res) {
    await this.service.delete(req.params.id);
    return res.json({ success: true });
  }
}
