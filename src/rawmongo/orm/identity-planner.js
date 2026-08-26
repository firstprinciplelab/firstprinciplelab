'use strict';

import { getMongoContext } from '../context.js';
import {
  RawMongoConfigurationError,
  RawMongoIdentityConflictError,
} from '../errors.js';
import { getPath, setPath } from '../utils/document.js';

function same(left, right) { return left == null || right == null ? left === right : String(left) === String(right); }

/** Canonical identity policy for every model-instance persistence operation. */
export class ModelIdentityPlanner {
  constructor(model, options = {}) {
    if (!model || !model.constructor) throw new TypeError('ModelIdentityPlanner requires a model instance.');
    this.model = model;
    this.ModelClass = model.constructor;
    this.document = model._doc || {};
    this.original = model._original || {};
    this.options = options;
  }

  tenantField() { return this.ModelClass.tenantKey || this.ModelClass.tenancy?.key || null; }
  versionField() { return this.ModelClass.versionKey || null; }
  deletedField() { return this.ModelClass.deletedAt || 'deletedAt'; }
  tenantRequired() { return this.ModelClass.tenancy?.required === true; }

  prepareNewDocument(options = {}) {
    const field = this.tenantField();
    if (!field) return this.document;
    const ambient = options.tenantId ?? getMongoContext()?.tenantId;
    const current = getPath(this.document, field);
    if (ambient != null && current != null && !same(ambient, current)) {
      throw new RawMongoConfigurationError(`Tenant scope violation for '${field}'.`, {
        code: 'RAWMONGO_TENANT_MISMATCH',
        tenantId: ambient,
        details: { field, documentTenant: current, ambientTenant: ambient },
      });
    }
    const resolved = ambient ?? current;
    if (resolved == null && this.tenantRequired() && options.capability !== this.ModelClass.TENANT_BYPASS_CAPABILITY) {
      throw new RawMongoConfigurationError(`Model ${this.ModelClass.name} requires an active tenant for '${field}'.`, {
        code: 'RAWMONGO_TENANT_REQUIRED',
        details: { field, model: this.ModelClass.name },
      });
    }
    if (resolved != null) setPath(this.document, field, resolved);
    return this.document;
  }

  build(options = {}) {
    const primaryKey = this.ModelClass.primaryKey || '_id';
    const id = getPath(this.document, primaryKey);
    if (options.requireIdentity !== false && id == null) {
      throw new RawMongoIdentityConflictError(`Cannot persist ${this.ModelClass.name} without '${primaryKey}'.`, {
        reason: 'missing-primary-identity',
        collectionName: this.ModelClass.collectionName,
        dbName: this.ModelClass._resolveDbName?.(),
        details: { model: this.ModelClass.name, primaryKey },
      });
    }

    const filter = Object.create(null);
    if (id != null) filter[primaryKey] = id;
    const identityFields = Array.isArray(this.ModelClass.identityFields) ? this.ModelClass.identityFields : [];
    for (const field of identityFields) {
      const value = getPath(this.original, field, getPath(this.document, field));
      if (value !== undefined) filter[field] = value;
    }

    let tenantId = null;
    const tenantField = this.tenantField();
    if (options.includeTenant !== false && tenantField) {
      const ambient = options.tenantId ?? getMongoContext()?.tenantId;
      const documentTenant = getPath(this.document, tenantField, getPath(this.original, tenantField));
      if (ambient != null && documentTenant != null && !same(ambient, documentTenant)) {
        throw new RawMongoIdentityConflictError(`Tenant identity changed for ${this.ModelClass.name}(${String(id)}).`, {
          reason: 'tenant-mismatch',
          collectionName: this.ModelClass.collectionName,
          dbName: this.ModelClass._resolveDbName?.(),
          tenantId: ambient,
          details: { id, tenantField, ambientTenant: ambient, documentTenant },
        });
      }
      tenantId = ambient ?? documentTenant;
      if (tenantId == null && this.tenantRequired() && options.capability !== this.ModelClass.TENANT_BYPASS_CAPABILITY) {
        throw new RawMongoIdentityConflictError(`Tenant identity is required for ${this.ModelClass.name}(${String(id)}).`, {
          reason: 'tenant-required',
          details: { id, tenantField },
        });
      }
      if (tenantId != null) filter[tenantField] = tenantId;
    }

    let expectedVersion = null;
    const versionField = this.versionField();
    if (options.includeVersion !== false && versionField) {
      expectedVersion = Number(getPath(this.original, versionField, getPath(this.document, versionField, 0)));
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
        throw new RawMongoIdentityConflictError(`Invalid optimistic version on ${this.ModelClass.name}(${String(id)}).`, {
          reason: 'invalid-version',
          details: { id, versionField, expectedVersion },
        });
      }
      filter[versionField] = expectedVersion;
    }

    const deletedState = options.deletedState || 'any';
    const deletedField = this.deletedField();
    if (this.ModelClass.softDeletes && deletedState === 'active') filter[deletedField] = null;
    else if (this.ModelClass.softDeletes && deletedState === 'deleted') filter[deletedField] = { $ne: null };

    return Object.freeze({
      filter: Object.freeze(filter),
      primaryKey,
      id,
      tenantField,
      tenantId,
      versionField,
      expectedVersion,
      deletedField,
      deletedState,
      operation: options.operation || 'persist',
    });
  }

  assertResult(result, plan, options = {}) {
    const count = Number(
      options.count
      ?? result?.matchedCount
      ?? result?.deletedCount
      ?? result?.modifiedCount
      ?? 0,
    );
    if (count > 0 || options.allowZero === true) return result;
    throw new RawMongoIdentityConflictError(
      `${this.ModelClass.name}(${String(plan.id)}) could not be ${options.verb || plan.operation || 'persisted'} because its identity, tenant, version, or deletion state changed.`,
      {
        reason: options.reason || 'identity-version-or-state-mismatch',
        collectionName: this.ModelClass.collectionName,
        dbName: this.ModelClass._resolveDbName?.(),
        tenantId: plan.tenantId,
        details: {
          id: plan.id,
          operation: plan.operation,
          tenantField: plan.tenantField,
          versionField: plan.versionField,
          expectedVersion: plan.expectedVersion,
          deletedState: plan.deletedState,
        },
      },
    );
  }
}

export function buildModelIdentityFilter(model, options = {}) {
  return new ModelIdentityPlanner(model).build(options);
}

export default ModelIdentityPlanner;
