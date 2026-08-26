'use strict';

// app/Policies/PatrollerPolicy.js

export default class PatrollerPolicy {
  constructor(app) {
    this.app = app;
  }

  view() { return true; }
  create() { return true; }
  update() { return true; }
  delete() { return true; }
}
