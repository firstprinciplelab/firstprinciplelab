'use strict';

export const HasPermissions = (Base) => class HasPermissions extends Base {
  givePermissionTo(permission, options = {}) { return this.constructor.access().givePermissionTo(this, permission, options); }
  revokePermissionTo(permission, options = {}) { return this.constructor.access().revokePermissionTo(this, permission, options); }
  syncPermissions(permissions, options = {}) { return this.constructor.access().syncPermissions(this, permissions, options); }
  hasPermissionTo(permission, options = {}) { return this.constructor.access().hasPermissionTo(this, permission, options); }
  getAllPermissions(options = {}) { return this.constructor.access().getAllPermissions(this, options); }

  static access() {
    const access = this._access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    return access;
  }

  static setAccess(access) { this._access = access; return this; }
};

export default HasPermissions;
