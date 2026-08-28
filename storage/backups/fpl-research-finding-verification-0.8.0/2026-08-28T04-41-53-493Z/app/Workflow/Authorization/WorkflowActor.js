'use strict';

import { deepFreeze, uniqueStrings } from '../Support/canonical.js';
import { WorkflowAuthenticationError } from '../Errors/WorkflowErrors.js';

export class WorkflowActor {
  constructor(input = {}) {
    this.id = String(input.id || input._id || input.sub || '').trim();
    this.name = String(
      input.name || input.displayName || input.email || this.id || 'Unknown actor',
    );
    this.email = input.email == null ? null : String(input.email);
    this.organizationId =
      input.organizationId ?? input.tenantId ?? input.tenant_id ?? null;
    this.roles = uniqueStrings(input.roles);
    this.permissions = uniqueStrings(input.permissions);
    this.authenticated = input.authenticated !== false && Boolean(this.id);
    this.developmentFallback = input.developmentFallback === true;
    deepFreeze(this);
  }

  hasRole(role) {
    return this.roles.includes(String(role))
      || this.roles.includes('workflow.administrator');
  }

  can(permission) {
    const requested = String(permission || '');
    if (!requested) return true;

    if (
      this.permissions.includes(requested)
      || this.permissions.includes('*')
      || this.permissions.includes('system.**')
    ) return true;

    return this.permissions.some((value) => wildcardMatch(value, requested));
  }

  assertAuthenticated() {
    if (!this.authenticated) throw new WorkflowAuthenticationError();
    return this;
  }

  toJSON() {
    return { ...this };
  }
}

export async function resolveWorkflowActor(req, config = {}) {
  let user = req?.user || null;

  if (!user && typeof req?.authUser === 'function') {
    try {
      user = await req.authUser();
    } catch {}
  }

  if (!user && req?.authContext?.user) {
    try {
      user = await req.authContext.user();
    } catch {}
  }

  if (user) {
    const roles = await resolveList(
      user,
      ['roles', 'roleNames', 'getRoles'],
    );
    const permissions = await resolveList(
      user,
      ['permissions', 'permissionNames', 'getPermissions', 'abilities'],
    );

    return new WorkflowActor({
      id: user.id ?? user._id ?? user.sub ?? user.email,
      name:
        user.name
        ?? user.display_name
        ?? user.displayName
        ?? user.email,
      email: user.email,
      organizationId:
        user.organization_id
        ?? user.organizationId
        ?? user.tenant_id
        ?? user.tenantId,
      roles,
      permissions,
      authenticated: true,
    });
  }

  if (
    config.developmentOwnerFallback === true
    && config.production !== true
  ) {
    return new WorkflowActor({
      id: config.developmentOwnerId || 'ericson-weah',
      name: config.developmentOwnerName || 'Ericson Weah',
      organizationId: config.organizationId || 'first-principle-lab',
      roles: [
        'workflow.administrator',
        'publication.author',
        'publication.initial_reviewer',
        'publication.technical_reviewer',
        'publication.evidence_reviewer',
        'publication.confidentiality_reviewer',
        'publication.editor',
        'publication.approver',
        'publication.publisher',
      ],
      permissions: ['workflow.**', 'publication.**'],
      authenticated: true,
      developmentFallback: true,
    });
  }

  return new WorkflowActor({ authenticated: false });
}

async function resolveList(target, names) {
  for (const name of names) {
    const value = target?.[name];

    try {
      const result = typeof value === 'function'
        ? await value.call(target)
        : value;

      if (Array.isArray(result)) {
        return result
          .map((item) => (
            typeof item === 'string'
              ? item
              : item?.name || item?.id
          ))
          .filter(Boolean);
      }
    } catch {}
  }

  return [];
}

function wildcardMatch(pattern, value) {
  const source = String(pattern || '');
  const expression = source
    .split('.')
    .map((segment) => {
      if (segment === '**') return '.*';
      if (segment === '*') return '[^.]+';
      return segment.replace(/[\\^$+?.()|[\]{}]/g, '\\$&');
    })
    .join('\\.');

  return new RegExp(`^${expression}$`).test(String(value || ''));
}

export default WorkflowActor;
