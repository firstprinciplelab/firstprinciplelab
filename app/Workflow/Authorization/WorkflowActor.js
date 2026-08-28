'use strict';

import { deepFreeze, uniqueStrings } from '../Support/canonical.js';
import { WorkflowAuthenticationError } from '../Errors/WorkflowErrors.js';

export class WorkflowActor {
  constructor(input = {}) {
    this.id = String(input.id || input._id || input.sub || '').trim();
    this.name = String(input.name || input.displayName || input.email || this.id || 'Unknown actor');
    this.email = input.email == null ? null : String(input.email);
    this.organizationId = input.organizationId ?? input.tenantId ?? input.tenant_id ?? null;
    this.roles = uniqueStrings(input.roles);
    this.permissions = uniqueStrings(input.permissions);
    this.authenticated = input.authenticated !== false && Boolean(this.id);
    this.developmentFallback = input.developmentFallback === true;
    this.governanceException = input.governanceException
      ? deepFreeze({ ...input.governanceException })
      : null;
    this.separationOfDutyOverride = Boolean(
      input.separationOfDutyOverride
      || input.allowSeparationOfDutyOverride
      || this.governanceException,
    );
    deepFreeze(this);
  }

  hasRole(role) {
    const requested = normalizeRole(role);
    return this.roles.some((value) => normalizeRole(value) === requested)
      || this.roles.some((value) => normalizeRole(value) === 'workflow.administrator');
  }

  can(permission) {
    const requested = String(permission || '');
    if (!requested) return true;
    if (this.permissions.includes(requested) || this.permissions.includes('*') || this.permissions.includes('system.**')) return true;
    return this.permissions.some((value) => wildcardMatch(value, requested));
  }

  assertAuthenticated() {
    if (!this.authenticated) throw new WorkflowAuthenticationError();
    return this;
  }

  toJSON() { return { ...this }; }
}

export async function resolveWorkflowActor(req, config = {}) {
  let user = req?.workflowActor || req?.institutionalActor || req?.user || null;
  if (!user && typeof req?.authUser === 'function') { try { user = await req.authUser(); } catch {} }
  if (!user && req?.authContext?.user) { try { user = await req.authContext.user(); } catch {} }

  if (user) {
    const roles = await resolveList(user, ['roles', 'roleNames', 'getRoles']);
    const permissions = await resolveList(user, ['permissions', 'permissionNames', 'getPermissions', 'abilities']);
    return new WorkflowActor({
      id: user.id ?? user._id ?? user.sub ?? user.email,
      name: user.name ?? user.display_name ?? user.displayName ?? user.email,
      email: user.email,
      organizationId: user.organization_id ?? user.organizationId ?? user.tenant_id ?? user.tenantId,
      roles,
      permissions,
      authenticated: true,
      governanceException: user.governanceException || req?.context?.workflow?.governanceException || null,
      separationOfDutyOverride: user.separationOfDutyOverride || user.allowSeparationOfDutyOverride,
    });
  }

  if (config.developmentOwnerFallback === true && config.production !== true) {
    return new WorkflowActor({
      id: config.developmentOwnerId || 'ericson-weah',
      name: config.developmentOwnerName || 'Ericson Weah',
      organizationId: config.organizationId || 'first-principle-lab',
      roles: [
        'workflow.administrator',
        'publication.author', 'publication.initial-reviewer', 'publication.technical-reviewer',
        'publication.evidence-reviewer', 'publication.confidentiality-reviewer',
        'publication.editor', 'publication.approver', 'publication.publisher',
        'research.owner', 'research.researcher', 'research.triage-reviewer',
        'research.methodology-reviewer', 'research.evidence-reviewer',
        'research.technical-reviewer', 'research.confidentiality-reviewer',
        'research.verifier', 'research.governance',
        'technology.maintainer', 'technology.release-manager',
        'technology.scope-reviewer', 'technology.compatibility-reviewer',
        'technology.security-reviewer', 'technology.correctness-reviewer',
        'technology.benchmark-reviewer', 'technology.production-validation-reviewer',
        'technology.rollback-reviewer', 'technology.release-approver',
        'technology.releaser', 'technology.release-observer', 'technology.governance',
        'notifications.operator', 'notifications.administrator',
      ],
      permissions: ['workflow.**', 'publication.**', 'research.**', 'technology.**', 'notifications.**'],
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
      const result = typeof value === 'function' ? await value.call(target) : value;
      if (Array.isArray(result)) {
        return result.map((item) => typeof item === 'string' ? item : item?.name || item?.id).filter(Boolean);
      }
    } catch {}
  }
  return [];
}

function normalizeRole(value) {
  return String(value || '').trim().toLowerCase().replace(/_/g, '-');
}

function wildcardMatch(pattern, value) {
  const expression = String(pattern || '').split('.').map((segment) => {
    if (segment === '**') return '.*';
    if (segment === '*') return '[^.]+';
    return segment.replace(/[\\^$+?.()|[\]{}]/g, '\\$&');
  }).join('\\.');
  return new RegExp(`^${expression}$`).test(String(value || ''));
}

export default WorkflowActor;
