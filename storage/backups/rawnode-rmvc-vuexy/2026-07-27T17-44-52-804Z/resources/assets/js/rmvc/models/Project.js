'use strict';

import { Model } from '#mvc';
import { appStore } from '#rmvc/store/appStore.js';

export class Project extends Model {
  static type = 'project';
  static endpoint = '/api/rmvc/projects';
  static primaryKey = 'id';
  static routeKeyName = 'slug';
  static cachePrefix = 'rmvc';
  static cacheTtlMs = 10 * 60 * 1000;

  static fillable = [
    'name',
    'slug',
    'description',
    'status',
    'progress',
    'budget',
    'currency',
    'owner',
    'due_at',
    'active',
  ];

  static guarded = ['id', 'created_at', 'updated_at'];
  static hidden = ['internal_notes'];
  static defaults = {
    status: 'planning',
    progress: 0,
    budget: 0,
    currency: 'USD',
    active: true,
  };

  static casts = {
    id: 'string',
    progress: 'integer',
    budget: 'number',
    active: 'boolean',
    due_at: 'date',
    created_at: 'date',
    updated_at: 'date',
  };

  static async validator(data) {
    const errors = Object.create(null);
    if (!String(data.name || '').trim()) errors.name = ['A project name is required.'];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(String(data.slug || ''))) {
      errors.slug = ['Use letters, numbers, and single hyphens only.'];
    }
    const progress = Number(data.progress);
    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      errors.progress = ['Progress must be between 0 and 100.'];
    }
    return Object.keys(errors).length ? errors : true;
  }
}

Project
  .useStore(appStore)
  .identity({ enabled: true, maxItems: 10_000 })
  .bindParam('project', {
    routeParam: 'project',
    where: /^[a-z0-9]+(?:-[a-z0-9]+)*$/i,
    ttlMs: 10 * 60 * 1000,
  });

export default Project;
