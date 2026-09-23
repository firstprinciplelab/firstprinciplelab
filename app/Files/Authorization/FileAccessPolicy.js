'use strict';

import { FileAuthenticationError, FileAuthorizationError, FileNotFoundError } from '../Errors/FileErrors.js';

export class FileAccessPolicy {
  assertAuthenticated(actor) {
    if (!actor?.authenticated || !actor?.id) throw new FileAuthenticationError();
    return actor;
  }

  assertInternal(actor, asset, permission = null) {
    this.assertAuthenticated(actor);
    if (String(actor.organizationId) !== String(asset.organizationId)) throw new FileNotFoundError();
    if (permission && !can(actor, permission)) throw new FileAuthorizationError();
    return true;
  }

  async assertClient(actor, asset, version, repository, permission = 'client.artifacts.read') {
    this.assertAuthenticated(actor);
    if (String(actor.organizationId) !== String(asset.clientOrganizationId || '')) throw new FileNotFoundError();
    if (!can(actor, permission) && !can(actor, 'client.files.read')) throw new FileNotFoundError();
    if (!['CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED'].includes(version.state)) throw new FileNotFoundError();
    const grant = await repository.findActiveGrant({
      versionId: version.id,
      subjectType: 'ORGANIZATION',
      subjectId: String(actor.organizationId),
    });
    if (!grant) throw new FileNotFoundError();
    return grant;
  }
}

function can(actor, permission) {
  if (actor.roles?.includes('institution.owner')) return true;
  if (typeof actor.can === 'function') return actor.can(permission);
  const permissions = actor.permissions || [];
  if (permissions.includes(permission) || permissions.includes('*') || permissions.includes('system.**')) return true;
  return permissions.some((pattern) => wildcard(pattern, permission));
}

function wildcard(pattern, value) {
  const expression = String(pattern || '').split('.').map((segment) => {
    if (segment === '**') return '.*';
    if (segment === '*') return '[^.]+';
    return segment.replace(/[\\^$+?.()|[\]{}]/g, '\\$&');
  }).join('\\.');
  return new RegExp(`^${expression}$`).test(String(value || ''));
}

export default FileAccessPolicy;
