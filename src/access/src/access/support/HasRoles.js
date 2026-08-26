'use strict';

export const HasRoles = (Base) => class HasRoles extends Base {
  assignRole(role, options = {}) { return this.constructor.access().assignRole(this, role, options); }
  removeRole(role, options = {}) { return this.constructor.access().removeRole(this, role, options); }
  syncRoles(roles, options = {}) { return this.constructor.access().syncRoles(this, roles, options); }
  hasRole(role, options = {}) { return this.constructor.access().hasRole(this, role, options); }
  hasAnyRole(roles, options = {}) { return this.constructor.access().hasAnyRole(this, roles, options); }
  hasAllRoles(roles, options = {}) { return this.constructor.access().hasAllRoles(this, roles, options); }
  roles(options = {}) { return this.constructor.access().assignments.rolesForModel(this, options); }

  static access() {
    const access = this._access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    return access;
  }

  static setAccess(access) { this._access = access; return this; }
};

export default HasRoles;
