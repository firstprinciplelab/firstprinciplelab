'use strict';
export default class StudioUserPolicy {
  async create(user) { return Boolean(user); }
  async view(user, resource) { return Boolean(user && resource); }
  async update(user, resource) { return Boolean(user && resource); }
  async delete(user, resource) { return Boolean(user && resource); }
}
