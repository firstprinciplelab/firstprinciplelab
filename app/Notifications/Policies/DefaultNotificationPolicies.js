'use strict';

import NotificationPolicyRegistry from './NotificationPolicyRegistry.js';
import { deepFreeze } from '../Support/canonical.js';

export function createDefaultNotificationPolicies() {
  const registry = new NotificationPolicyRegistry();

  registry.register('workflow:task-created', (message) => {
    const task = message.payload || {};
    const selectors = task.assigneeId
      ? [{ accountId: task.assigneeId }]
      : [{ role: task.role, organizationId: task.organizationId || message.organizationId }];
    return plan({
      category: 'workflow-task',
      urgency: 'normal',
      title: task.label || 'Workflow review required',
      body: 'A governed First Principle Lab workflow task requires your attention.',
      actionUrl: workflowUrl(message),
      selectors,
      requiredChannels: ['in-app'],
      optionalChannels: ['mail', 'events'],
      metadata: {
        role: task.role || null,
        instanceId: message.instanceId,
        subjectType: task.subjectType || message.instance?.subjectType || null,
        subjectId: task.subjectId || message.instance?.subjectId || null,
      },
      email: {
        subject: 'First Principle Lab review required',
        text: 'A governed workflow task requires your review. Sign in to the First Principle Lab workspace to continue.',
      },
    });
  });

  registry.register('workflow:approval-recorded', (message) => {
    const role = releaseRole(message.instance?.definitionId);
    if (!role) return null;
    return plan({
      category: 'workflow-approval',
      urgency: 'high',
      title: 'A governed approval has been recorded',
      body: 'The next authorized workflow action is now available.',
      actionUrl: workflowUrl(message),
      selectors: [{ role, organizationId: message.organizationId }],
      requiredChannels: ['in-app'],
      optionalChannels: ['mail', 'events'],
      metadata: { instanceId: message.instanceId, approvalKind: message.payload?.kind || null },
      email: {
        subject: 'First Principle Lab approval recorded',
        text: 'A governed approval has been recorded. Sign in to the workspace to review the next authorized action.',
      },
    });
  });

  registry.register('workflow:public-projection-compiled', (message) => plan({
    category: 'public-projection',
    urgency: 'normal',
    title: 'An approved public projection was compiled',
    body: 'A revision-bound public projection is available for operational verification.',
    actionUrl: workflowUrl(message),
    selectors: [
      { role: 'workflow.administrator', organizationId: message.organizationId },
      { role: 'institution.owner', organizationId: message.organizationId },
    ],
    requiredChannels: ['in-app'],
    optionalChannels: ['events'],
    metadata: { instanceId: message.instanceId, projectionId: message.payload?.id || null },
  }));

  registry.register('InstitutionOwnerCreated', (message) => plan({
    category: 'identity',
    urgency: 'normal',
    title: 'Your institutional workspace is ready',
    body: 'The First Principle Lab owner identity and organization boundary have been created.',
    actionUrl: '/workspace',
    selectors: [{ accountId: message.payload?.accountId }],
    requiredChannels: ['in-app'],
    optionalChannels: ['mail', 'events'],
    email: {
      subject: 'First Principle Lab workspace ready',
      text: 'Your First Principle Lab institutional workspace is ready. Sign in through the official workspace address.',
    },
  }));

  registry.register('PublicationProjectionCompiled', (message) => plan({
    category: 'public-projection',
    urgency: 'normal',
    title: 'Publication projection persisted',
    body: 'A publication projection was persisted and is ready for deployment verification.',
    actionUrl: '/workspace/publications/fpl-tr-2026-001/workflow',
    selectors: [
      { role: 'publication.publisher', organizationId: message.payload?.organizationId || message.organizationId },
      { role: 'institution.owner', organizationId: message.payload?.organizationId || message.organizationId },
    ],
    requiredChannels: ['in-app'],
    optionalChannels: ['events'],
    metadata: { projectionId: message.payload?.projectionId || null },
  }));

  return registry;
}

function plan(input) {
  return deepFreeze({
    category: String(input.category || 'institutional'),
    urgency: String(input.urgency || 'normal'),
    title: String(input.title || 'First Principle Lab notification'),
    body: String(input.body || 'An institutional item requires attention.'),
    actionUrl: String(input.actionUrl || '/workspace/work-queue'),
    selectors: Object.freeze([...(input.selectors || [])]),
    requiredChannels: Object.freeze([...(input.requiredChannels || ['in-app'])]),
    optionalChannels: Object.freeze([...(input.optionalChannels || [])]),
    metadata: deepFreeze({ ...(input.metadata || {}) }),
    expiresAt: input.expiresAt || null,
    email: input.email ? deepFreeze({ ...input.email }) : null,
  });
}

function workflowUrl(message) {
  const instance = message.instance || {};
  if (instance.definitionId === 'publication-approval') {
    return `/workspace/publications/${encodeURIComponent(instance.subjectId || 'fpl-tr-2026-001')}/workflow`;
  }
  if (instance.definitionId === 'research-finding-verification') {
    const projectId = instance.metadata?.projectId || 'fpl-rp-2026-001';
    return `/workspace/research/projects/${encodeURIComponent(projectId)}/workflow`;
  }
  if (instance.definitionId === 'rawnode-release-evidence-approval') {
    return `/workspace/rawnode/releases/${encodeURIComponent(instance.subjectId || '1.0.0')}/workflow`;
  }
  return '/workspace/work-queue';
}

function releaseRole(definitionId) {
  if (definitionId === 'publication-approval') return 'publication.publisher';
  if (definitionId === 'rawnode-release-evidence-approval') return 'technology.releaser';
  if (definitionId === 'research-finding-verification') return 'research.governance';
  return null;
}

export default createDefaultNotificationPolicies;
